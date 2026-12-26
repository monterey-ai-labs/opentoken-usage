// Version 1 uses one or two groups of nine dot-separated fields in the
// order below. Keep counts in decimal so a reviewer can check the link.
export function usageLink() {
  const amounts = ['count', 'input', 'read', 'write', 'output', 'other', 'total']
  const keys = ['status', 'source', ...amounts]
  const integer = (n) => Number.isSafeInteger(n) && n >= 0 && !Object.is(n, -0)

  function clean(item) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Reflect.ownKeys(item).length !== keys.length
    )
      return null
    // Copy only plain data fields. Never stringify a caller's object.
    const run = {}
    for (const key of keys) {
      const field = Object.getOwnPropertyDescriptor(item, key)
      if (!field?.enumerable || !Object.hasOwn(field, 'value')) return null
      run[key] = field.value
    }
    const { source, status, count, input, read, write, output, other, total } = run
    if (!['codex', 'claude'].includes(source) || !['ok', 'partial'].includes(status)) return null
    if (!amounts.every((key) => integer(run[key])) || !count || count > total) return null
    if (input + read + write + output + other !== total) return null
    // Only partial Codex readings can include tokens without a breakdown.
    // Claude's reader retains at most 100,000 distinct replies.
    if (source === 'codex' && write) return null
    if (source === 'claude' && (other || count > 100000)) return null
    if (status === 'ok' && other) return null
    return run
  }

  function make(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 2) return null
    if (Reflect.ownKeys(items).length !== items.length + 1) return null
    const runs = []
    const parts = ['#usage1']
    for (let i = 0; i < items.length; i++) {
      const run = clean(Object.getOwnPropertyDescriptor(items, i)?.value)
      if (!run) return null
      runs.push(run)
      parts.push(run.source, run.status, ...amounts.map((key) => run[key]))
    }
    return { hash: parts.join('.'), runs }
  }

  function parse(hash) {
    if (typeof hash !== 'string' || hash.length > 275) return null
    const [version, ...parts] = hash.split('.')
    if (version !== '#usage1' || (parts.length !== 9 && parts.length !== 18)) return null
    const runs = []
    for (let i = 0; i < parts.length; i += 9) {
      const run = { source: parts[i], status: parts[i + 1] }
      for (const [j, key] of amounts.entries()) {
        const raw = parts[i + 2 + j]
        if (!/^(?:0|[1-9][0-9]{0,15})$/.test(raw)) return null
        run[key] = Number(raw)
      }
      runs.push(run)
    }
    return make(runs)
  }

  function markdown(items) {
    const link = make(items)
    if (!link) return null
    const { hash, runs } = link
    const row = (label, get) => '| ' + [label, ...runs.map(get)].join(' | ') + ' |'
    const format = (n) => n.toLocaleString('en-US')
    const table = [
      row(
        'Session usage',
        (r, i) =>
          (runs.length === 2 ? (i ? 'B · ' : 'A · ') : '') +
          (r.source === 'codex' ? 'Codex' : 'Claude Code') +
          (r.status === 'partial' ? ' (partial)' : ''),
      ),
      row('---', () => '---:'),
      row('Readings', (r) => format(r.count)),
      row('New input', (r) => format(r.input)),
      row('Cache reads', (r) => format(r.read)),
      row('Cache writes', (r) => (r.source === 'codex' ? '—' : format(r.write))),
      row('Output', (r) => format(r.output)),
      row('Unclassified', (r) => format(r.other)),
      row('**Total tokens including cache reads**', (r) => '**' + format(r.total) + '**'),
      row('Total minus known cache reads', (r) => format(r.total - r.read)),
    ]
    const notes = [
      'Unverified log counts. Missing readings can lower totals. Token counts alone cannot determine cost.',
    ]
    if (runs.some((r) => r.status === 'partial'))
      notes.push('A zero in a partial reading may mean missing data.')
    if (runs.some((r) => r.source === 'codex')) notes.push('Codex reports no separate cache writes.')
    if (runs.length === 2 && runs[0].source !== runs[1].source)
      notes.push('Tools can count tokens differently.')
    return [
      table.join('\n'),
      notes.join(' '),
      '[Inspect these counts on OpenToken](https://opentoken2.vercel.app/check' + hash + ')',
    ].join('\n\n')
  }
  return { parse, make, markdown }
}
