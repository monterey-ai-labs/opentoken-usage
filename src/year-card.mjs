// Both the preview and the shared card are drawn from the same short list.
// No timestamps, application names, device details or raw records are accepted.
export function yearCard() {
  const categories = [
    { key: 'read', title: 'Cache reads', color: '#5ddcd3' },
    { key: 'input', title: 'New input', color: '#73acff' },
    { key: 'write', title: 'Cache writes', color: '#c9b1ff' },
    { key: 'output', title: 'Output', color: '#ffbf72' },
    { key: 'other', title: 'Unclassified', color: '#bdc6d0' },
  ]
  const safe = (n) => Number.isSafeInteger(n) && n >= 0
  const sum = (ns) => ns.reduce((a, b) => a + b, 0)
  const nf = (n) => n.toLocaleString('en-US')
  // Use largest remainders so the displayed tenths add up to exactly 100%.
  function mix(ns) {
    const total = sum(ns)
    if (!safe(total) || total === 0 || !ns.every(safe)) throw Error()
    const raw = ns.map((n) => (n / total) * 1000)
    const tenths = raw.map(Math.floor)
    const order = raw.map((n, i) => ({ i, rest: n - tenths[i] })).sort((a, b) => b.rest - a.rest)
    for (let i = 0, left = 1000 - sum(tenths); i < left; i++) tenths[order[i].i]++
    return tenths
  }
  function parse(hash) {
    if (typeof hash !== 'string' || hash.length > 152) return
    const [version, year, mode, ...parts] = hash.split('.')
    if (version !== '#y1' || !/^20(?:2[5-9]|3[0-9])$/.test(year) || !['mix', 'totals'].includes(mode)) return
    const full = mode === 'totals'
    if (parts.length !== (full ? 9 : 6)) return
    if (parts.some((p) => !/^(?:0|[1-9][0-9]{0,15})$/.test(p))) return
    const digits = parts.map(Number)
    if (!digits.every(safe) || digits[0] > 1) return
    const values = digits.slice(1, 6),
      total = sum(values)
    if (!safe(total) || !total || (!full && total !== 1000)) return
    const [days, calls, stated] = digits.slice(6)
    if (
      full &&
      (!days || days > (+year % 4 ? 365 : 366) || days > calls || calls > total || total !== stated)
    )
      return
    const ratio = full ? mix(values) : values
    return {
      hash,
      year: +year,
      partial: !!digits[0],
      full,
      ...(full ? { days, calls, total } : {}),
      parts: categories.map((cat, i) => ({
        ...cat,
        tenths: ratio[i],
        percent: (ratio[i] / 10).toFixed(1) + '%',
        ...(full ? { tokens: values[i] } : {}),
      })),
    }
  }
  function make(s, full) {
    const list = categories.map((c) => sum([s.apps.codex[c.key], s.apps.claude[c.key]]))
    const incomplete = !!(s.files.skipped || s.files.partial || s.limited)
    const nums = full
      ? [...list, Object.keys(s.days).length, s.apps.claude.count + s.apps.codex.count, sum(list)]
      : mix(list)
    const hash = ['#y1', s.year, full ? 'totals' : 'mix', +incomplete, ...nums].join('.')
    const card = parse(hash)
    if (!card) throw Error()
    return card
  }
  function describe(card) {
    const parts = card.parts.map(
      (p) => p.title + ' ' + p.percent + (card.full ? ' (' + nf(p.tokens) + ')' : ''),
    )
    if (card.full)
      parts.unshift(nf(card.total) + ' tokens', nf(card.calls) + ' calls', nf(card.days) + ' days')
    return [card.year + ' · ' + (card.partial ? 'Partial log estimate' : 'Selected logs'), ...parts].join(
      ' · ',
    )
  }
  return { categories, mix, parse, make, describe }
}
