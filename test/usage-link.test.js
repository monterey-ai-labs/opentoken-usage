import assert from 'node:assert/strict'
import test from 'node:test'
import { usageLink } from '../src/usage-link.mjs'

const { make, parse, markdown } = usageLink()
const codex = Object.freeze({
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
const claude = Object.freeze({
  status: 'partial',
  source: 'claude',
  count: 1,
  input: 3,
  read: 15,
  write: 7,
  output: 4,
  other: 0,
  total: 29,
})
const first = '#usage1.codex.ok.2.60.40.0.20.0.120'
const second = '.claude.partial.1.3.15.7.4.0.29'

test('one or two summaries round-trip as distinct copies in the same order', () => {
  for (const [runs, hash] of [
    [[codex], first],
    [[codex, claude], first + second],
    [[claude, codex], '#usage1' + second + first.slice(7)],
    [[codex, codex], first + first.slice(7)],
  ]) {
    const link = make(Object.freeze(runs))
    assert.deepEqual(link, { hash, runs })
    assert.deepEqual(parse(hash), link)
    assert.deepEqual(make(parse(hash).runs), link)
    link.runs[0].input = 1
    assert.deepEqual(parse(hash).runs, runs)
    if (runs[1]) assert.equal(link.runs[1].input, runs[1].input)
  }
})

test('rejects malformed arrays, extra fields and executable values before formatting', () => {
  const fail = () => assert.fail('unexpected callback')
  const missing = { ...codex }
  delete missing.read
  for (const items of [
    undefined,
    null,
    {},
    codex,
    first,
    [],
    new Array(1),
    [codex, null],
    [codex, claude, codex],
    [Object.create(codex)],
    [missing],
    [{ ...codex, filename: 'private.jsonl' }],
    [Object.defineProperty({ ...codex }, 'toJSON', { value: fail })],
    [{ ...codex, [Symbol('extra')]: 1 }],
    [
      {
        ...codex,
        get input() {
          fail()
        },
      },
    ],
    Object.assign([codex], { extra: 'private' }),
    Object.defineProperty([codex], 0, { get: fail }),
  ]) {
    assert.equal(make(items), null)
    assert.equal(markdown(items), null)
  }
})

test('source, status, readings and cache semantics must match the reader', () => {
  for (const patch of [
    { source: 'Codex' },
    { source: 'private | [link](url)' },
    { status: 'unsupported' },
    { status: 'empty' },
    { status: 'invalid' },
    { status: 'ok\n' },
    { count: 0 },
    { count: 121 },
    { count: false },
    { input: 0.5 },
    { input: '60' },
    { read: -1 },
    { write: -0 },
    { output: NaN },
    { total: Infinity },
    { total: 119 },
    { write: 1, total: 121 },
    { other: 1, total: 121 },
    { ...claude, other: 1, total: 30 },
    { ...claude, count: 100001, input: 100000, total: 100026 },
    { count: 1, input: 0, read: 0, output: 0, total: 0 },
  ]) {
    const items = [claude, { ...codex, ...patch }]
    assert.equal(make(items), null)
    assert.equal(markdown(items), null)
  }
})

test('accepts only exact decimal fragments with the right number of fields', () => {
  for (const hash of [
    null,
    [first],
    new String(first),
    '',
    '#usage1',
    first.slice(1),
    first + '.',
    first + '\n',
    first + second + second,
    first + '.private',
    first + '?file=private',
    first + '/path',
    '0'.repeat(10000),
    first.replace('usage1', 'usage2'),
    first.toUpperCase(),
    first.replace('codex', 'mine'),
    first.replace('120', '121'),
    first.replace('ok', 'empty'),
    first.replace('0.20', '1.19'),
    ...['', ' 2', '2 ', '-2', '+2', '02', '2e0', '0x2', '2.0', '%32', '２', '0', '121'].map((n) =>
      first.replace('.2.', '.' + n + '.'),
    ),
  ])
    assert.equal(parse(hash), null)
})

test('keeps exact safe-integer totals, even when two totals would overflow together', () => {
  const max = Number.MAX_SAFE_INTEGER
  const run = { ...codex, count: 1, input: 1, read: max - 2, output: 1, total: max }
  const both = [run, { ...run, count: max, input: 0, read: max, output: 0 }]
  assert.deepEqual(parse(make(both).hash).runs, both)
  assert.match(markdown(both), /9,007,199,254,740,991/)
  assert.match(markdown(both), /Total minus known cache reads \| 2 \| 0 \|/)
  assert.equal(make([{ ...run, read: max - 1 }]), null)
  assert.equal(make([{ ...run, read: max - 1, total: max + 1 }]), null)
  assert.equal(parse('#usage1.codex.ok.1.9007199254740992.0.0.0.0.9007199254740992'), null)
})

test('review tables label partial and unclassified counts, include cache writes once, and link only the counts', () => {
  const text = markdown([codex, claude])
  assert.match(text, /Session usage \| A · Codex \| B · Claude Code \(partial\) \|/)
  assert.match(text, /Readings \| 2 \| 1 \|/)
  assert.match(text, /Cache writes \| — \| 7 \|/)
  assert.match(text, /Total minus known cache reads \| 80 \| 14 \|/)
  assert.match(text, /Unverified.*Missing readings.*cost.*count tokens differently/)
  assert.ok(text.endsWith('(https://opentoken2.vercel.app/check' + first + second + ')'))
  assert.doesNotMatch(text, /[<>]/)
  const partial = parse('#usage1.codex.partial.1.0.0.0.5.25.30')
  const solo = markdown(partial.runs)
  assert.match(solo, /Session usage \| Codex \(partial\) \|/)
  assert.match(solo, /Unclassified \| 25 \|/)
  assert.match(solo, /Total minus known cache reads \| 30 \|/)
  assert.doesNotMatch(solo, /A ·|Claude|count tokens differently/)
})
