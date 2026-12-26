import test from 'node:test'
import assert from 'node:assert/strict'
import { yearUsage } from '../src/year-usage.mjs'
import { sessionUsage } from '../src/check-usage.mjs'

// Synthetic records only. No machine's session folders or files are read.
const jan = '2026-01-01T00:00:00.000Z'
const feb = '2026-02-01T15:30:30Z'
const dec = '2026-12-31T23:59:59.999Z'
const past = '2025-12-31T23:59:59Z'
const future = '2027-01-01T00:00:00Z'
const zero = { input: 0, read: 0, write: 0, output: 0, other: 0, total: 0, count: 0 }
const tokens = (input, cached, output) => ({
  input_tokens: input,
  cached_input_tokens: cached,
  output_tokens: output,
  reasoning_output_tokens: Math.floor(output / 2),
  total_tokens: input + output,
})
const balance = (total_tokens) => ({ total_tokens })
const meta = (id) => ({ type: 'session_meta', payload: { id } })
const call = (timestamp, total_token_usage, last_token_usage = total_token_usage) => ({
  type: 'event_msg',
  timestamp,
  payload: { type: 'token_count', info: { total_token_usage, last_token_usage } },
})
const usage = (output_tokens = 7) => ({
  input_tokens: 5,
  cache_read_input_tokens: 10,
  cache_creation_input_tokens: 20,
  output_tokens,
})
const reply = (timestamp, id, reading = usage(), sessionId) => ({
  type: 'assistant',
  timestamp,
  sessionId,
  message: { id, usage: reading, role: 'assistant' },
})
function feed(reader, records, commit = true) {
  assert.equal(reader.begin(), true)
  for (const row of records) {
    if (!reader.line(typeof row === 'string' ? row : JSON.stringify(row))) break
  }
  return reader.end(commit)
}
function checked(reader) {
  const result = reader.finish()
  assert.equal(reader.finish(), result)
  assert.equal(reader.begin(), false)
  assert.equal(reader.line('{}'), false)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
  const sum = (buckets) => {
    const totals = { ...zero }
    for (const entry of Object.values(buckets)) {
      assert.equal(entry.total, entry.input + entry.read + entry.write + entry.output + entry.other)
      for (const k of Object.keys(zero)) {
        assert.ok(Number.isSafeInteger(entry[k]) && entry[k] >= 0)
        totals[k] += entry[k]
      }
    }
    return totals
  }
  assert.deepEqual(sum(result.days), sum(result.apps))
  return result
}

test('One-file totals agree with the standalone session checker for both apps and incomplete readings', () => {
  for (const records of [
    [meta('a'), call(jan, tokens(80, 30, 20)), call(feb, balance(200), tokens(80, 30, 20))],
    [call(jan, balance(5500), balance(500)), call(feb, balance(5900), balance(400))],
    [call(jan, { input_tokens: 10, output_tokens: 4, total_tokens: 14 })],
    [reply(jan, 'a', usage(2)), reply(jan, 'a', usage(20)), reply(feb, 'b')],
    [reply(jan, 'a', { input_tokens: 10, output_tokens: 3 })],
  ]) {
    const single = sessionUsage()
    for (const row of records) single.line(JSON.stringify(row))
    const { status, source, ...numbers } = single.finish()
    const reader = yearUsage(2026)
    assert.equal(feed(reader, records), status === 'ok' ? 'accepted' : 'partial')
    assert.deepEqual(checked(reader).apps[source], numbers)
  }
})

test('UTC year boundaries use recorded offsets and keep balances across December and January', () => {
  const reader = yearUsage(2026)
  const u = tokens(16, 10, 4)
  assert.equal(
    feed(reader, [
      call(past, u),
      call(jan, u),
      call('2025-12-31T21:00:00-03:00', balance(40), u),
      call('2027-01-01T00:59:59.999999+0100', balance(60), u),
      call(future, balance(80), u),
    ]),
    'accepted',
  )
  assert.equal(
    feed(reader, [reply('2026-01-01T00:00:00+00:01', 'early'), reply('2026-12-31T23:59:59-00:01', 'late')]),
    'skipped',
  )
  assert.equal(feed(reader, [reply(dec, 'in')]), 'accepted')
  const result = checked(reader)
  assert.deepEqual(result.days, {
    '2026-01-01': { input: 6, read: 10, write: 0, output: 4, other: 0, total: 20, count: 1 },
    '2026-12-31': { input: 11, read: 20, write: 20, output: 11, other: 0, total: 62, count: 2 },
  })
  assert.deepEqual(result.files, { accepted: 2, partial: 0, skipped: 1, duplicate: 0 })
  assert.equal(result.year, 2026)
})

test('Codex deduplicates fork history, file copies and refreshed balances without losing equal-sized calls', () => {
  const u = tokens(20, 5, 4)
  const first = call(jan, u)
  const next = call(feb, balance(48), u)
  const parent = [meta('parent'), first, first, next]
  const fork = [meta('fork'), first, next, call(dec, balance(72), u)]
  for (const order of [
    [parent, fork],
    [fork, parent],
  ]) {
    const reader = yearUsage(2026)
    for (const rows of order) feed(reader, rows)
    assert.equal(feed(reader, parent), 'duplicate')
    assert.equal(feed(reader, [meta('parent'), call(dec, u)]), 'duplicate')
    assert.equal(feed(reader, [meta('independent'), call(feb, u)]), 'accepted')
    const result = checked(reader)
    assert.deepEqual(result.apps.codex, {
      input: 60,
      read: 20,
      write: 0,
      output: 16,
      other: 0,
      total: 96,
      count: 4,
    })
    assert.equal(result.days['2026-02-01'].count, 2)
  }
})

test('A Codex refresh with conflicting last-call counts cannot inflate the original balance', () => {
  const early = [meta('same'), call(jan, balance(100), tokens(20, 5, 4))]
  const refresh = [meta('same'), call(feb, balance(100), tokens(30, 5, 4))]
  for (const order of [
    [early, refresh],
    [refresh, early],
  ]) {
    const reader = yearUsage(2026)
    for (const rows of order) feed(reader, rows)
    const result = checked(reader)
    assert.equal(result.apps.codex.total, 24)
    assert.equal(result.apps.codex.count, 1)
    assert.deepEqual(Object.keys(result.days), ['2026-01-01'])
  }
})

test('Gaps, resets, inherited balances and invalid dates never turn into fresh usage', () => {
  const reader = yearUsage(2026)
  const u = tokens(20, 5, 4)
  const rows = [
    call(jan, balance(5000), u),
    { type: 'event_msg', payload: { type: 'token_count', info: null } },
    call(jan, balance(5000), u),
    call(jan, balance(50), u),
    call(jan, balance(5100), null),
    call(feb, balance(5200), u),
    call('2026-02-29T00:00:00Z', balance(5224), u),
    call('2026-03-03T23:59:00', balance(5248), u),
    call(undefined, balance(5272), u),
    call(dec, balance(5296), u),
  ]
  assert.equal(feed(reader, rows), 'partial')
  assert.equal(feed(reader, [reply(undefined, 'no-date')]), 'skipped')
  assert.equal(feed(reader, [reply('2026-06-31T00:00:00Z', 'impossible')]), 'skipped')
  const result = checked(reader)
  assert.equal(result.apps.codex.total, 72)
  assert.equal(result.apps.codex.count, 3)
  assert.deepEqual(result.apps.claude, zero)
})

test('Claude keeps one whole highest reading across files, anchored to the first valid day', () => {
  const first = reply(jan, 'copy', usage(2), 'origin')
  const bigger = reply(feb, 'copy', { ...usage(40), input_tokens: 1, cache_read_input_tokens: 4 }, 'fork')
  for (const order of [
    [first, bigger],
    [bigger, first],
  ]) {
    const reader = yearUsage(2026)
    for (const row of order) feed(reader, [row])
    assert.equal(feed(reader, [bigger]), 'duplicate')
    assert.equal(feed(reader, [reply(dec, 'copy', usage(1))]), 'duplicate')
    assert.equal(feed(reader, [reply(dec, 'another', usage(4))]), 'accepted')
    const result = checked(reader)
    assert.deepEqual(result.days['2026-01-01'], {
      input: 1,
      read: 4,
      write: 20,
      output: 40,
      other: 0,
      total: 65,
      count: 1,
    })
    assert.equal(result.apps.claude.count, 2)
    assert.equal(result.apps.claude.total, 104)
  }
})

test('A repeated stream spanning New Year belongs to just one year in either file order', () => {
  for (const reverse of [false, true]) {
    const reader = yearUsage(2026)
    const files = [
      [reply(past, 'old', usage(1)), reply(dec, 'new', usage(2))],
      [reply(jan, 'old', usage(20)), reply(future, 'new', usage(30))],
    ]
    for (const rows of reverse ? files.reverse() : files) feed(reader, rows)
    const result = checked(reader)
    assert.deepEqual(Object.keys(result.days), ['2026-12-31'])
    assert.equal(result.apps.claude.total, 65)
    assert.equal(result.apps.claude.count, 1)
  }
})

test('Discarded files never consume reply IDs, replace prior totals or poison a retry', () => {
  const reader = yearUsage(2026)
  const valid = reply(jan, 'ok')
  assert.equal(feed(reader, [valid], false), 'skipped')
  assert.equal(feed(reader, [valid, '{"private malformed string']), 'skipped')
  assert.equal(feed(reader, [valid]), 'accepted')
  assert.equal(feed(reader, [reply(jan, 'ok', usage(100)), reply(jan, 'new')], false), 'skipped')
  assert.equal(feed(reader, [reply(jan, 'new')]), 'accepted')
  reader.begin()
  reader.line(JSON.stringify(reply(jan, 'not committed')))
  const result = checked(reader)
  assert.equal(result.apps.claude.total, 84)
  assert.deepEqual(result.files, { accepted: 2, partial: 0, skipped: 4, duplicate: 0 })
})

test('Malformed, mixed and unsafe numbers discard entire files with no sensitive diagnostics', () => {
  const reader = yearUsage(2026)
  const valid = reply(jan, 'private-reply', usage(), 'private-session')
  valid.message.content = [{ type: 'text', text: 'a private prompt' }]
  valid.cwd = '/private/folder'
  for (const bad of [
    'false',
    '[]',
    'null',
    'malformed private data',
    meta('another'),
    reply(jan, 'private-reply', usage(), 'other-session'),
    reply(jan, 7),
    reply(jan, 'x'.repeat(257)),
    reply(jan, 'a', usage(-1)),
    reply(jan, 'a', usage(1.5)),
    reply(jan, 'a', usage('7')),
    reply(jan, 'a', { output_tokens: Number.MAX_SAFE_INTEGER }),
  ])
    assert.equal(feed(reader, [valid, bad]), 'skipped')
  for (const bad of [
    tokens(1, 2, 1),
    { ...tokens(2, 0, 1), reasoning_output_tokens: 2 },
    { ...tokens(2, 1, 1), total_tokens: 6 },
  ])
    assert.equal(feed(reader, [call(jan, bad)]), 'skipped')
  assert.equal(feed(reader, [meta('a'), call(jan, tokens(10, 1, 1)), meta('b')]), 'skipped')
  assert.equal(feed(reader, [valid]), 'accepted')
  assert.equal(
    feed(reader, [reply(jan, 'too-many', { output_tokens: Number.MAX_SAFE_INTEGER })]),
    'skipped',
  )
  const result = checked(reader)
  assert.equal(result.apps.claude.total, 42)
  assert.ok(!JSON.stringify(result).includes('private'))
})

test('Limits are visible and leave a complete earlier file untouched', () => {
  const reader = yearUsage(2026)
  feed(reader, [reply(jan, 'ok')])
  reader.begin()
  assert.equal(reader.line(' '.repeat(8 * 1024 * 1024 + 1)), false)
  assert.equal(reader.end(), 'skipped')
  const result = checked(reader)
  assert.equal(result.limited, true)
  assert.equal(result.apps.claude.count, 1)
  assert.equal(result.files.skipped, 1)
})

test('Empty, unsupported and text-only files give no fabricated dates or calls', () => {
  const reader = yearUsage(2026)
  feed(reader, [])
  feed(reader, [{ type: 'user', timestamp: jan, message: reply(jan, 'fake') }])
  feed(reader, [{ type: 'turn.completed', timestamp: jan, usage: tokens(1, 0, 1) }])
  assert.deepEqual(checked(reader), {
    year: 2026,
    days: {},
    apps: { codex: zero, claude: zero },
    files: { accepted: 0, partial: 0, duplicate: 0, skipped: 3 },
    limited: false,
  })
})

test('An oversized file never occupies IDs from the next file', () => {
  const reader = yearUsage(2026)
  const text = JSON.stringify(reply(jan, 'placeholder'))
  reader.begin()
  for (let i = 0; i < 100000; i++) assert.equal(reader.line(text.replace('placeholder', String(i))), true)
  assert.equal(reader.line(text), false)
  assert.equal(reader.end(), 'skipped')
  assert.equal(feed(reader, [reply(jan, '20')]), 'accepted')
  const result = checked(reader)
  assert.equal(result.limited, true)
  assert.equal(result.apps.claude.count, 1)
})
