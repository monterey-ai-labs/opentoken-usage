import test from 'node:test'
import assert from 'node:assert/strict'
import { yearSky } from '../src/year-sky.mjs'

const { make, parse, describe, city } = yearSky()
const day = (total, read = 0) => ({ total, read })
const summary = (days) => ({
  year: 2026,
  days,
  files: { accepted: 1, skipped: 0, partial: 0, duplicate: 3 },
  limited: false,
  apps: { codex: { private: 'PRIVATE' } },
})
const monthly = (values) =>
  summary(Object.fromEntries(values.map((v, i) => ['2026-' + String(i + 1).padStart(2, '0') + '-01', v])))

test('Six floors scale to the peak with upper bounds included and gaps kept in order', () => {
  const input = monthly([0, 1, 10, 11, 20, 21, 30, 31, 40, 41, 50, 51].map((n) => day(n)))
  input.days['2026-12-31'] = day(9)
  const sky = make(input)
  assert.deepEqual(
    sky.buildings.map((b) => b?.floors ?? null),
    [null, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6],
  )
  assert.equal(sky.bands[0], null)
  assert.equal(sky.partial, false)
  assert.equal(sky.light, 'night')
  assert.match(describe(sky), /January empty. February 1 floor, under 25%/)
  assert.match(describe(sky), /December 6 floors/)
  // Both totals are safe integers. Rounding before applying the ceiling would lose one floor.
  const close = make(monthly([day(4503599627370488), day(3752999689475407)]))
  assert.equal(close.buildings[1].floors, 6)
})

test('Cache bands use monthly sums, with exact quarter boundaries and a capped 100% band', () => {
  const input = monthly([0, 24, 25, 49, 50, 74, 75, 99, 100].map((read) => day(100, read)))
  input.days['2026-01-02'] = day(1, 1)
  input.days['2026-01-01'] = day(99)
  const sky = make(input)
  assert.deepEqual(sky.bands, [0, 0, 1, 1, 2, 2, 3, 3, 3, null, null, null])
  assert.equal(sky.hash, '#sky1.2026.night.0.llmmnnooo000')
  assert.deepEqual(parse(sky.hash), sky)
  for (const share of ['under 25%', '25% to under 50%', '50% to under 75%', '75% to 100%'])
    assert.ok(describe(sky).includes(share))
})

test('Only the calendar year, light, partial flag and twelve coarse choices survive', () => {
  const first = summary({ '2026-06-17': { ...day(1234567, 750000), detail: 'PRIVATE', count: 998877 } })
  const second = summary({ '2026-06-30': day(1), '2026-06-01': day(1, 1) })
  for (const light of ['night', 'sunset', 'day']) {
    const sky = make(first, light)
    assert.deepEqual(make(second, light), sky)
    assert.deepEqual(parse(sky.hash), sky)
    assert.equal(sky.light, light)
    assert.deepEqual(Object.keys(sky).sort(), ['bands', 'buildings', 'hash', 'light', 'partial', 'year'])
    assert.doesNotMatch(
      JSON.stringify(sky) + describe(sky),
      /PRIVATE|998877|1234567|750000|2026-|codex|count|<|>/,
    )
  }
  for (const flags of [{ files: { partial: 1 } }, { files: { skipped: 1 } }, { limited: true }]) {
    const sky = make({ ...first, ...flags })
    assert.equal(sky.partial, true)
    assert.match(describe(sky), /Partial log estimate/)
    assert.deepEqual(parse(sky.hash), sky)
  }
})

test('Every month supports each floor and color band using only the seven Open City fields', () => {
  for (let i = 0; i < 12; i++) {
    for (let floors = 1; floors <= 6; floors++) {
      for (let band = 0; band < 4; band++) {
        const days = Array(12).fill(day(0))
        days[i] = day(floors * 4, floors * band)
        days[(i + 1) % 12] = day(24)
        const sky = make(monthly(days))
        const b = sky.buildings[i]
        assert.deepEqual(Object.keys(b).sort(), [
          'accent',
          'feature',
          'floors',
          'roof',
          'style',
          'type',
          'wall',
        ])
        assert.equal(b.floors, floors)
        assert.equal(sky.bands[i], band)
        const fields = [
          b.type,
          b.floors,
          b.style,
          b.feature,
          b.wall.slice(1),
          b.roof.slice(1),
          b.accent.slice(1),
        ]
        const link = city(sky, i)
        assert.equal(link, '#design=' + fields.join('.'))
        assert.match(
          link,
          /^#design=(house|shop|tower|temple|park)\.[1-6]\.(gable|hip|flat|dome)\.(garden|sign|solar|balcony|clock|none)(\.[0-9a-f]{6}){3}$/,
        )
        assert.equal(city(sky, (i + 2) % 12), null)
        b.wall = '#PRIVATE'
        assert.equal(city(sky, i), link)
      }
    }
  }
})

test('A share link has one canonical form and at least one full-height building', () => {
  const valid = '#sky1.2026.night.0.00000000000o'
  assert.ok(parse(valid))
  for (const hash of [
    null,
    {},
    [valid],
    '',
    valid.slice(1),
    valid + '0',
    valid.slice(0, -2) + 'o',
    valid.replace('sky1', 'sky2'),
    valid.replace('2026', '2024'),
    valid.replace('2026', '2040'),
    valid.replace('night', 'moon'),
    valid.replace('.0.', '.2.'),
    valid.replace('.0.', '.00.'),
    valid.replace('o', 'O'),
    valid.replace('o', 'p'),
    valid.replace('o', 'k'),
    valid.replace('o', '0'),
    valid.replace('o', '%6f'),
    valid + '\n',
    valid + '?token=PRIVATE',
    valid + '.'.repeat(100),
  ]) {
    assert.equal(parse(hash), null)
    assert.equal(city({ hash }, 11), null)
    assert.equal(describe({ hash }), '')
  }
  for (const index of [-1, 11.1, 12, '11', NaN, undefined]) assert.equal(city(parse(valid), index), null)
})

test('Invalid days, unsafe amounts, unsupported lighting and empty selections have no skyline', () => {
  const leap = { ...summary({ '2028-02-29': day(1) }), year: 2028 }
  assert.equal(make(leap).buildings[1].floors, 6)
  for (const input of [
    null,
    {},
    summary({}),
    monthly([day(0)]),
    monthly([day(2, 3)]),
    monthly([day(-1)]),
    monthly([day(1, -1)]),
    monthly([day(1.1)]),
    monthly([day(1, '0')]),
    monthly([day(1), { total: 3 }]),
    monthly([day(Number.MAX_SAFE_INTEGER), day(1)]),
    summary({ '2026-02-29': day(1) }),
    summary({ '2025-01-01': day(1) }),
    summary({ '2026-13-01': day(1) }),
    summary({ '2026-1-01': day(1) }),
  ])
    assert.equal(make(input), null)
  assert.equal(make(leap, 'twilight'), null)
})
