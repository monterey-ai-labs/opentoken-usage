import test from 'node:test'
import assert from 'node:assert/strict'
import { yearCard } from '../src/year-card.mjs'
const { mix, make, parse, describe } = yearCard()
function data() {
  return {
    year: 2026,
    days: { '2026-06-20': {}, '2026-11-21': {} },
    files: { accepted: 4, partial: 0, skipped: 1 },
    apps: {
      codex: { read: 20, input: 7, output: 11, write: 0, other: 3, count: 3 },
      claude: { read: 5, input: 13, output: 666, write: 7, other: 0, count: 10 },
    },
    secret: 'NEVER_SEND',
  }
}
test('A link carries exactly the displayed numbers and never any activity dates', () => {
  for (const full of [false, true]) {
    const card = make(data(), full)
    assert.deepEqual(parse(card.hash), card)
    assert.equal(
      card.parts.reduce((n, p) => n + p.tenths, 0),
      1000,
    )
    assert.equal(card.partial, true)
    assert.doesNotMatch(JSON.stringify(card), /NEVER|codex|claude|2026-|06-20|11-21/)
    if (!full) {
      assert.match(card.hash, /^#y1\.2026\.mix\.1(?:\.\d+){5}$/)
      assert.doesNotMatch(JSON.stringify(card), /total|tokens|calls|days|732|677/)
      const more = data()
      for (const app of Object.values(more.apps)) for (const k of Object.keys(app)) app[k] *= 7
      assert.deepEqual(make(more, false), card)
    } else {
      assert.equal(card.total, 732)
      assert.equal(card.calls, 13)
      assert.equal(card.days, 2)
      assert.match(describe(card), /732 tokens · 13 calls · 2 days/)
    }
  }
})
test('Calendar bounds, invalid categories and misleading totals are rejected', () => {
  const valid = '#y1.2026.totals.0.100.300.45.29.0.365.390.474'
  assert.ok(parse(valid))
  const leap = valid.replace('2026', '2028').replace('365', '366')
  assert.ok(parse(leap))
  for (const hash of [
    '',
    '#y1.2026.mix.0.99.900.0.0.0',
    '#y1.2026.mix.0.1000.0.0.0.0.3',
    valid.replace('365', '366'),
    valid.replace('474', '200'),
    valid.replace('390', '475'),
    valid.replace('365', '0'),
    valid.replace('390', '1'),
    valid.replace('100', '-100'),
    valid.replace('100', '1e2'),
    valid.replace('100', '9007199254740994'),
    valid + '.34',
    valid + '<script>',
    valid + '.'.repeat(400),
    '#y1.2026.mix.2.0.1000.0.0.0',
    null,
    {},
  ])
    assert.equal(parse(hash), undefined)
})
test('Displayed percentages round consistently for both small and large balances', () => {
  assert.deepEqual(mix([0, 0, 1, 1, 1]), [0, 0, 334, 333, 333])
  for (let i = 1; i <= 512; i++) {
    const values = [i ** 5, 176, i % 30, i ** 3, 0]
    const ratios = mix(values)
    assert.equal(
      ratios.reduce((a, b) => a + b),
      1000,
    )
    assert.ok(ratios.every((n) => Number.isInteger(n) && n >= 0))
  }
  for (const values of [
    [0, 0, 0, 0, 0],
    [-1, 100, 0, 0, 0],
    [Number.MAX_SAFE_INTEGER, 1],
  ])
    assert.throws(() => mix(values))
})
