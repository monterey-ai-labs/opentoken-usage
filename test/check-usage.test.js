import assert from 'node:assert/strict'
import test from 'node:test'
import { sessionUsage } from '../src/check-usage.mjs'

// All data is synthetic. Use the single-file shapes exercised by agents.test.js
// and the disjoint cache categories used by the site's receipts.
function check(...records) {
  const reader = sessionUsage()
  for (const row of records) if (!reader.line(typeof row === 'string' ? row : JSON.stringify(row))) break
  const result = reader.finish()
  assert.equal(reader.finish(), result)
  assert.equal(reader.line('{}'), false)
  if ('total' in result) {
    const { input, read, write, output, other, total } = result
    assert.equal(input + read + write + output + other, total)
    assert.ok(Number.isSafeInteger(total))
  }
  return result
}

const tokens = (input, read, output) => ({
  input_tokens: input,
  cached_input_tokens: read,
  output_tokens: output,
  reasoning_output_tokens: Math.floor(output / 2),
  total_tokens: input + output,
})
const event = (info) => ({ type: 'event_msg', payload: { type: 'token_count', info } })
const spent = (running, last = running) => event({ total_token_usage: running, last_token_usage: last })
const meta = (id) => ({ type: 'session_meta', payload: { id } })
const reply = (id, usage, sessionId) => ({ type: 'assistant', sessionId, message: { id, usage } })
const usage = (out = 7) => ({
  input_tokens: 5,
  cache_read_input_tokens: 20,
  cache_creation_input_tokens: 4,
  output_tokens: out,
})

test('Codex counts a new call even with identical last usage, never repeated balances or reasoning', () => {
  const first = tokens(50, 20, 10)
  const again = spent(tokens(100, 40, 20), first)
  const result = check(
    '\uFEFF' + JSON.stringify(meta('private-session')) + '\r',
    '',
    event(null),
    { type: 'event_msg', payload: { type: 'task_started' } },
    spent(first),
    spent(first),
    again,
    again,
    { type: 'turn.completed', usage: first },
  )
  assert.deepEqual(result, {
    status: 'ok',
    source: 'codex',
    count: 2,
    input: 60,
    read: 40,
    write: 0,
    output: 20,
    other: 0,
    total: 120,
  })
})

test('Codex inherited balances, repeat reports, missing details and gaps are never charged as new work', () => {
  const total = (total_tokens) => ({ total_tokens })
  const first = spent(total(5500), total(500))
  const next = spent(total(5900), total(400))
  assert.deepEqual(check(first, first, next, first), {
    status: 'partial',
    source: 'codex',
    count: 2,
    input: 0,
    read: 0,
    write: 0,
    output: 0,
    other: 900,
    total: 900,
  })
  const real = tokens(50, 20, 10)
  assert.deepEqual(
    check(
      spent(real),
      event({ total_token_usage: total(160) }),
      event({ last_token_usage: real }),
      spent(total(220), real),
    ),
    {
      status: 'partial',
      source: 'codex',
      count: 2,
      input: 60,
      read: 40,
      write: 0,
      output: 20,
      other: 0,
      total: 120,
    },
  )
  const missingCache = { input_tokens: 25, output_tokens: 5, total_tokens: 30 }
  assert.deepEqual(check(spent(missingCache)), {
    status: 'partial',
    source: 'codex',
    count: 1,
    input: 0,
    read: 0,
    write: 0,
    output: 5,
    other: 25,
    total: 30,
  })
})

test('Claude counts one full reading per reply, including cache writes only once', () => {
  const rich = {
    ...usage(),
    cache_creation: { ephemeral_5m_input_tokens: 3, ephemeral_1h_input_tokens: 1 },
    output_tokens_details: { reasoning_tokens: 3 },
    iterations: [usage()],
  }
  const sum = check(
    reply('private-a', usage(2)),
    reply('private-b', usage(3)),
    reply('private-a', rich),
    reply('private-a', rich),
    reply('private-b', usage(1)),
    { type: 'result', modelUsage: { model: rich }, usage: rich },
  )
  assert.deepEqual(sum, {
    status: 'ok',
    source: 'claude',
    count: 2,
    input: 10,
    read: 40,
    write: 8,
    output: 10,
    other: 0,
    total: 68,
  })
  // Taking maxima for each category independently would incorrectly yield 49.
  const newer = { ...usage(20), input_tokens: 3, cache_read_input_tokens: 12 }
  assert.equal(check(reply('a', usage(2)), reply('a', newer)).total, 39)
})

test('Claude incomplete fields and unusable reply IDs warn without guessing missing tokens', () => {
  const partial = (id, output) =>
    reply(id, { input_tokens: 1, output_tokens: output, cache_read_input_tokens: 100 })
  assert.deepEqual(
    check(
      partial('a0', 9),
      partial('a1', 9),
      partial('a1', 19),
      partial('a1', 19),
      partial('a2', 9),
      reply(undefined, usage()),
      reply('no-usage'),
    ),
    {
      status: 'partial',
      source: 'claude',
      count: 3,
      input: 3,
      read: 300,
      write: 0,
      output: 37,
      other: 0,
      total: 340,
    },
  )
  assert.equal(check(reply('a', { input_tokens: 5 }), reply('a', usage())).status, 'ok')
  assert.equal(check(reply('a', usage()), reply('b')).status, 'partial')
})

test('neither prompt contents nor operation summaries supply sessions or counts', () => {
  const fake = spent(tokens(900, 30, 100))
  const nested = {
    type: 'user',
    sessionId: 'private-name',
    message: { content: [fake, JSON.stringify(fake)] },
  }
  const ignored = [
    nested,
    { type: 'result', usage: usage() },
    { type: 'turn.completed', usage: usage() },
    { type: 'response_item', payload: fake.payload },
  ]
  assert.deepEqual(check(...ignored), { status: 'unsupported' })
  const safe = reply('__proto__', usage(), 'private-id')
  safe.timestamp = '2026-11-05T00:00:00Z'
  safe.message.content = [{ type: 'text', text: JSON.stringify(fake) }]
  safe.cwd = '/private/name/'
  assert.deepEqual(check(...ignored, safe), {
    status: 'ok',
    source: 'claude',
    count: 1,
    input: 5,
    read: 20,
    write: 4,
    output: 7,
    other: 0,
    total: 36,
  })
  for (const rows of [
    [],
    [' ', '\r'],
    [meta('private'), event(null)],
    [reply('a')],
    [spent(tokens(0, 0, 0))],
  ])
    assert.deepEqual(check(...rows), { status: 'empty' })
})

test('mixed tools or distinct explicit sessions never combine', () => {
  const a = reply('m1', usage(), 'a')
  const b = spent(tokens(5, 2, 4))
  for (const rows of [
    [a, b],
    [b, a],
    [meta('b'), a],
    [meta('a'), b, meta('b')],
    [a, reply('m2', usage(), 'b')],
  ])
    assert.deepEqual(check(...rows), { status: 'mixed' })
})

test('bad syntax, inconsistent usage and unsafe sums reject all figures without exposing error text', () => {
  const valid = reply('m1', usage())
  for (const bad of [
    'broken private text',
    '{"private":"truncated',
    'null',
    '[]',
    'false',
    '"private"',
    reply(1, usage()),
    reply(' ', usage()),
    reply('a'.repeat(257), usage()),
    reply('m2', []),
    { type: 'assistant', message: { role: 'user', id: 'm1', usage: usage() } },
    ...[-2, 0.25, '123', {}, [], false, Number.MAX_SAFE_INTEGER + 1].map((n) => reply('m2', usage(n))),
    reply('m2', { input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 2 }),
    reply('m2', { input_tokens: Number.MAX_SAFE_INTEGER }),
  ])
    assert.deepEqual(check(valid, bad), { status: 'invalid' })
  const ok = tokens(10, 5, 2)
  for (const bad of [
    spent(tokens(10, 11, 2)),
    spent({ ...ok, reasoning_output_tokens: 3 }),
    spent({ ...ok, total_tokens: 13 }),
    spent({ ...ok, input_tokens: '10' }),
    spent(ok, tokens(12, 1, 1)),
    spent({ total_tokens: -1 }),
    event({ total_token_usage: [], last_token_usage: ok }),
    event('private'),
  ])
    assert.deepEqual(check(bad), { status: 'invalid' })
  assert.deepEqual(check(spent(ok), spent({ total_tokens: 13 }, ok)), { status: 'invalid' })
  const reader = sessionUsage()
  assert.equal(reader.line({}), false)
  assert.deepEqual(reader.finish(), { status: 'invalid' })
})

test('streaming limits reject the whole session instead of silently forgetting earlier reply IDs', () => {
  assert.deepEqual(check(' '.repeat(8 * 1024 * 1024 + 1)), { status: 'limit' })
  const reader = sessionUsage()
  const row = (i) => JSON.stringify(reply(String(i), usage()))
  for (let i = 0; i < 100000; i++) assert.equal(reader.line(row(i)), true)
  assert.equal(reader.line(row(0)), true)
  assert.equal(reader.line(row(100000)), false)
  assert.deepEqual(reader.finish(), { status: 'limit' })
})
