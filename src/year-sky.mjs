// Only a floor and a cache band survive for each month. Both the private
// preview and shared scene are reconstructed from this same short fragment.
export function yearSky() {
  const months =
    'January February March April May June July August September October November December'.split(' ')
  const shares = ['under 25%', '25% to under 50%', '50% to under 75%', '75% to 100%']
  const low = [
    ['house', 'gable', 'garden'],
    ['shop', 'flat', 'sign'],
    ['house', 'hip', 'balcony'],
    ['shop', 'gable', 'sign'],
    ['house', 'flat', 'solar'],
    ['shop', 'hip', 'clock'],
  ]
  const high = [
    ['tower', 'hip', 'balcony'],
    ['tower', 'dome', 'clock'],
    ['shop', 'flat', 'sign'],
    ['tower', 'gable', 'clock'],
    ['tower', 'flat', 'solar'],
    ['house', 'hip', 'balcony'],
  ]
  // Wall, roof and trim. Keep the lightness of each family distinct
  // even when neighboring buildings have the same share of cache reads.
  const colors = [
    [
      ['#fff0bb', '#c95642', '#227a7d'],
      ['#ffe5a0', '#a64255', '#267583'],
      ['#fff0cf', '#b85a35', '#2f7871'],
    ],
    [
      ['#ffa675', '#8e3e57', '#ffe5a0'],
      ['#ffb469', '#a34440', '#fff2bf'],
      ['#ff9874', '#863d59', '#ffdf91'],
    ],
    [
      ['#40b9ac', '#175878', '#ffe38c'],
      ['#49b3bd', '#234d77', '#ffcd80'],
      ['#58b6a0', '#19636c', '#ffdf97'],
    ],
    [
      ['#7471ca', '#383567', '#ffc964'],
      ['#5e79c8', '#303969', '#ffbb73'],
      ['#796bc2', '#463568', '#ffcf86'],
    ],
  ]
  function building(month, floors, band) {
    const [type, style, feature] = (floors <= 3 ? low : high)[(month + floors) % 6]
    const [wall, roof, accent] = colors[band][(month + Math.floor(month / 6)) % 3]
    return { type, floors, style, feature, wall, roof, accent }
  }

  // One base-25 digit per month. Zero leaves a gap. The other 24
  // combinations are grouped by floor, then by increasing cache share.
  function parse(hash) {
    if (typeof hash !== 'string' || hash.length > 32) return null
    const match = /^#sky1\.(20(?:2[5-9]|3[0-9]))\.(night|sunset|day)\.([01])\.([0-9a-o]{12})$/.exec(hash)
    if (!match || !/[l-o]/.test(match[4])) return null
    const [, year, light, partial, digits] = match
    const bands = []
    const buildings = Array.from(digits, (value, i) => {
      const n = parseInt(value, 25)
      const band = n ? (n - 1) % 4 : null
      bands.push(band)
      return n ? building(i, Math.ceil(n / 4), band) : null
    })
    return { year: +year, light, partial: partial === '1', buildings, hash, bands }
  }

  function make(summary, light = 'night') {
    const { year, days, files, limited } = summary || {}
    if (
      !Number.isInteger(year) ||
      year < 2025 ||
      year > 2039 ||
      !days ||
      typeof days !== 'object' ||
      Array.isArray(days) ||
      !files ||
      !['night', 'sunset', 'day'].includes(light)
    )
      return null
    const totals = months.map(() => 0)
    const reads = months.map(() => 0)
    let sum = 0
    for (const [key, day] of Object.entries(days)) {
      if (!/^\d{4}-\d\d-\d\d$/.test(key)) return null
      const date = new Date(key)
      if (date.getUTCFullYear() !== year || date.toISOString().slice(0, 10) !== key) return null
      const { read, total } = day || {}
      if (!Number.isSafeInteger(read) || !Number.isSafeInteger(total) || read < 0 || read > total)
        return null
      sum += total
      if (!Number.isSafeInteger(sum)) return null
      totals[date.getUTCMonth()] += total
      reads[date.getUTCMonth()] += read
    }
    if (!sum) return null
    const peak = BigInt(Math.max(...totals))
    const digits = totals.map((total, i) => {
      if (!total) return '0'
      // Integer arithmetic keeps boundary buckets exact even near MAX_SAFE_INTEGER.
      const n = BigInt(total)
      const floors = Number((6n * n + peak - 1n) / peak)
      const band = Math.min(3, Number((4n * BigInt(reads[i])) / n))
      return (1 + 4 * (floors - 1) + band).toString(25)
    })
    const partial = files.skipped || files.partial || limited ? 1 : 0
    return parse(['#sky1', year, light, partial, digits.join('')].join('.'))
  }

  // Rebuild from the validated fragment instead of copying caller-supplied text.
  function city(scene, index) {
    if (!Number.isInteger(index) || index < 0 || index >= 12) return null
    const b = parse(scene?.hash)?.buildings[index]
    if (!b) return null
    return (
      '#design=' +
      [b.type, b.floors, b.style, b.feature, b.wall.slice(1), b.roof.slice(1), b.accent.slice(1)].join('.')
    )
  }

  function describe(scene) {
    const sky = parse(scene?.hash)
    if (!sky) return ''
    const lighting = { day: 'by day', sunset: 'at sunset', night: 'at night' }
    const coverage = sky.partial ? 'Partial log estimate' : 'Selected logs'
    const details = sky.buildings.map(
      (b, i) =>
        months[i] +
        (b
          ? ' ' + b.floors + (b.floors === 1 ? ' floor, ' : ' floors, ') + shares[sky.bands[i]]
          : ' empty'),
    )
    return (
      sky.year +
      ' skyline ' +
      lighting[sky.light] +
      '. ' +
      coverage +
      '. The busiest month sets the six-floor token scale. Deeper colors show a higher share of cache reads. ' +
      details.join('. ') +
      '.'
    )
  }
  return { make, parse, describe, city }
}
