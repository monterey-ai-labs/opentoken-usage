// Render only a whitelisted usage breakdown. Keep the file picker, clipboard
// and report independent from the link, even when replacing one shared run.
function compareSessions(byId, labels, keys, format) {
  const links = usageLink()
  const home = 'https://opentoken2.vercel.app/check'
  // One final token receipt per public run. Covered against the posted JSON.
  const example = [
    {
      source: 'codex',
      status: 'ok',
      count: 1,
      input: 2737,
      read: 6784,
      write: 0,
      output: 12129,
      other: 0,
      total: 21650,
    },
    {
      source: 'codex',
      status: 'ok',
      count: 1,
      input: 9785,
      read: 82124,
      write: 0,
      output: 6246,
      other: 0,
      total: 98155,
    },
  ]
  const elements = [
    'difference',
    'pairContext',
    'pairNote',
    'pairRows',
    'bars',
    'scope',
    'addError',
    'sendNotice',
  ]
  let runs = [],
    origin = [],
    generation = 0
  const app = (r) => (r.source === 'codex' ? 'Codex' : 'Claude Code')
  const el = (tag, s) => {
    const node = document.createElement(tag)
    if (s != null) node.textContent = s
    return node
  }
  function clearText() {
    generation++
    byId('shareText').value = ''
    byId('shareText').hidden = true
    byId('previewMd').setAttribute('aria-expanded', 'false')
    byId('previewMd').textContent = 'Preview table'
    byId('sendNotice').textContent = ''
  }
  function clear() {
    clearText()
    runs = []
    origin = []
    for (const id of elements) byId(id).replaceChildren()
    for (const id of ['pair', 'send', 'received', 'addError']) byId(id).hidden = true
    byId('withReads').checked = true
  }
  function counts(row, include) {
    return include ? row.total : row.total - row.read
  }
  function difference(values) {
    const [a, b] = values
    if (a === b) return 'Both used ' + format(a) + ' tokens'
    const name = a > b ? 'A' : 'B'
    const ratio = Math.max(a, b) / Math.min(a, b)
    if (ratio < 1.01 || ratio >= 1000 || !Number.isFinite(ratio)) {
      const delta = Math.abs(a - b)
      return name + ' used ' + format(delta) + (delta === 1 ? ' more token' : ' more tokens')
    }
    return name + ' used ' + Number(ratio.toFixed(2)) + '× as many tokens'
  }
  function redraw() {
    if (runs.length !== 2) return
    const include = byId('withReads').checked
    const values = runs.map((row) => counts(row, include))
    const max = Math.max(...runs.map((r) => r.total))
    byId('difference').textContent = difference(values)
    const alternative = difference(runs.map((r) => counts(r, !include)))
    byId('pairContext').textContent =
      alternative + (include ? ' after subtracting known cache reads.' : ' including cache reads.')
    const bars = runs.map((row, i) => {
      const bar = el('div')
      const head = el('div')
      const name = (i ? 'B' : 'A') + ' · ' + app(row) + (row.status === 'partial' ? ' · Partial' : '')
      head.append(el('span', name), el('b', format(values[i])))
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('viewBox', '0 0 1000 20')
      svg.setAttribute('preserveAspectRatio', 'none')
      svg.setAttribute('aria-hidden', 'true')
      const main = (1000 * (row.total - row.read)) / max
      const cached = (1000 * row.read) / max
      for (const [x, w, fill] of [
        [0, main, '#1848dc'],
        [main, include ? cached : 0, '#b5c8ff'],
      ]) {
        if (!w) continue
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        for (const [k, v] of Object.entries({ x, width: w, y: 0, height: 20, fill }))
          rect.setAttribute(k, String(v))
        svg.append(rect)
      }
      const meta =
        origin[i] === 'example'
          ? i
            ? 'With edits'
            : 'One answer'
          : origin[i] === 'shared'
            ? 'From link'
            : 'Local file'
      const detail = meta + ' · ' + format(row.read) + ' cache reads'
      bar.append(head, svg, el('p', detail))
      return bar
    })
    byId('bars').replaceChildren(...bars)
  }
  function table() {
    const body = byId('pairRows')
    const rows = [
      ...keys
        .filter(
          (k) =>
            (k !== 'write' && k !== 'other') ||
            runs.some((r) => r[k] || (k === 'write' && r.source === 'claude')),
        )
        .map((k) => [labels[k], (r) => (k === 'write' && r.source === 'codex' ? '—' : format(r[k]))]),
      ['Total', (r) => format(r.total)],
      ['Excluding reads', (r) => format(r.total - r.read)],
      ['Readings', (r) => format(r.count)],
    ]
    body.replaceChildren(
      ...rows.map(([name, show]) => {
        const row = el('tr')
        const header = el('th', name)
        header.scope = 'row'
        row.append(header, ...runs.map((r) => el('td', show(r))))
        return row
      }),
    )
  }
  function display(values, sources) {
    clear()
    const data = links.make(values)
    if (!data) return false
    runs = data.runs
    origin = sources.slice()
    if (runs.length === 2) {
      byId('start').hidden = byId('report').hidden = byId('busy').hidden = true
      byId('pair').hidden = false
      const note = []
      if (origin.includes('shared')) note.push('Anyone can edit the shared numbers.')
      if (origin.includes('example')) note.push('Each Tiny Golf example uses one final Codex reading.')
      if (runs.some((r) => r.status === 'partial')) note.push('At least one count is incomplete.')
      if (runs.some((r) => r.other)) note.push('Unclassified tokens stay in both totals.')
      if (runs[0].source !== runs[1].source)
        note.push('The two apps count tokens differently. A dash means unreported.')
      note.push('Token counts alone don’t give a price.')
      byId('pairNote').textContent = note.join(' ')
      redraw()
      table()
      window.scrollTo(0, 0)
      byId('difference').focus({ preventScroll: true })
    } else {
      byId('received').hidden = !origin.includes('shared')
    }
    byId('scope').textContent =
      (runs.length === 2
        ? 'Both runs include exact counts, even when cache reads are hidden.'
        : 'This shares the exact counts above.') +
      ' Anyone with the link or Markdown can read and change the counts, app and coverage. It leaves out file names, dates and prompts.'
    byId('send').hidden = false
    return true
  }
  const selected = () => runs.map((data, i) => ({ data, origin: origin[i] }))
  function readLink(hash) {
    if (hash === '#golf') return example.map((data) => ({ data, origin: 'example' }))
    const data = links.parse(hash)
    return data ? data.runs.map((data) => ({ data, origin: 'shared' })) : []
  }
  const reveal = (text, select) => {
    const box = byId('shareText')
    box.value = text
    box.hidden = false
    if (select) {
      box.focus()
      box.select()
    }
  }
  async function copy(mode) {
    clearText()
    if (!runs.length) return
    const current = generation
    const markdown = mode === 'md'
    const text = markdown ? links.markdown(runs) : home + links.make(runs).hash
    try {
      await navigator.clipboard.writeText(text)
      if (current === generation)
        byId('sendNotice').textContent = markdown ? 'Markdown copied' : 'Link copied'
    } catch {
      if (current !== generation) return
      byId('sendNotice').textContent = 'Select and copy the text below.'
      reveal(text, true)
    }
  }
  byId('link').onclick = () => copy('link')
  byId('md').onclick = () => copy('md')
  byId('previewMd').onclick = () => {
    const open = byId('previewMd').getAttribute('aria-expanded') === 'true'
    clearText()
    if (!open && runs.length) {
      byId('previewMd').setAttribute('aria-expanded', 'true')
      byId('previewMd').textContent = 'Hide table'
      reveal(links.markdown(runs), false)
    }
  }
  byId('withReads').onchange = redraw
  return { readLink, display, clear, selected }
}
