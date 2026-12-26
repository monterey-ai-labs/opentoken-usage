function reviewYear() {
  const $ = (id) => document.getElementById(id)
  const app = 'https://opentoken2.vercel.app/year'
  const cards = yearCard()
  const nf = (n) => n.toLocaleString('en-US')
  const months =
    'January February March April May June July August September October November December'.split(' ')
  const el = (type, txt) => {
    const node = document.createElement(type)
    if (txt !== undefined) node.textContent = txt
    return node
  }
  const geometry = (type, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', type)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
    return node
  }
  const block = (w, h) =>
    geometry('svg', { viewBox: '0 0 ' + w + ' ' + h, preserveAspectRatio: 'none', 'aria-hidden': 'true' })
  const rect = (x, y, width, height, fill) => geometry('rect', { x, y, width, height, fill })
  const city = yearCity($, months, app, returnToStart)
  const year = $('year')
  const current = new Date().getUTCFullYear()
  // Keep the launch year accessible across the new year.
  for (let y = 2027; y <= Math.min(2039, current); y++) year.prepend(new Option(String(y), String(y)))
  year.value = String(Math.min(2039, Math.max(2026, current)))
  const cover = () => {
    const illustration = yearSky().parse('#sky1.' + year.value + '.night.0.146dm79cgoae')
    paintSky($('cover'), illustration, -1, true)
  }
  const supportsFolder = 'webkitdirectory' in $('folder')
  $('chooseFolder').hidden = $('moreFolder').hidden = !supportsFolder
  if (!supportsFolder) $('chooseFiles').className = 'primary'
  $('offline').hidden = location.protocol === 'file:'
  year.onchange = cover
  let chosen = [],
    job,
    last,
    currentCard,
    revision = 0
  const showNotice = (msg) => {
    $('notice').hidden = !msg
    $('notice').textContent = msg
  }
  function showPhase(name) {
    $('report').hidden = name !== 'report'
    $('reading').hidden = name !== 'reading'
    $('picker').hidden = $('find').hidden = name !== 'pick'
    $('received').hidden = name !== 'pick' || !cards.parse(location.hash)
  }
  function resetShare() {
    revision++
    $('copied').textContent = ''
    $('manual').value = ''
    $('manual').hidden = true
    currentCard = undefined
  }
  function reset() {
    if (job) job.abort()
    job = undefined
    last = undefined
    chosen = []
    city.clear()
    resetShare()
    $('include').checked = false
    $('daily').open = false
    for (const id of [
      'fileInfo',
      'apps',
      'description',
      'total',
      'quick',
      'localLabel',
      'readout',
      'progressText',
      'quality',
      'chart',
      'ratios',
    ])
      $(id).replaceChildren()
    for (const id of ['breakdown', 'days']) $(id).tBodies[0].replaceChildren()
    $('poster').width = 0
    $('files').value = $('folder').value = ''
    $('progress').value = 0
    showNotice('')
    showPhase('pick')
  }
  function shared() {
    const card = cards.parse(location.hash)
    const skyline = city.shared(location.hash, !$('picker').hidden)
    $('badHash').hidden = !location.hash || !!card || skyline
    if (skyline && !$('picker').hidden) window.scrollTo(0, 0)
    $('received').hidden = !card || $('picker').hidden
    if (!card) {
      $('receivedText').textContent = ''
      $('theirCard').width = 0
      return
    }
    $('receivedText').textContent = cards.describe(card)
    paintYear($('theirCard'), card.year, card)
    if (!$('received').hidden) window.scrollTo(0, 0)
  }
  function leaveLink() {
    if (location.hash) {
      try {
        history.replaceState(null, '', location.href.split('#')[0])
      } catch {
        location.hash = ''
      }
    }
    shared()
  }
  function returnToStart() {
    reset()
    leaveLink()
    year.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
  $('startMine').onclick = $('reset').onclick = returnToStart
  window.addEventListener('hashchange', shared)
  window.addEventListener('pagehide', reset)
  function reflect() {
    resetShare()
    const full = $('include').checked
    currentCard = cards.make(last, full)
    paintYear($('poster'), last.year, currentCard)
    $('description').textContent = cards.describe(currentCard)
    $('scope').textContent = full
      ? 'The link and image show the year, coverage label, counts and token mix above. Anyone with them can read those figures.'
      : 'The link and image show only the year, coverage label and percentages. No dates, names or counts.'
  }
  $('include').onchange = reflect
  $('copy').onclick = async () => {
    if (!currentCard) return
    const rev = revision
    const url = app + currentCard.hash
    try {
      await navigator.clipboard.writeText(url)
      if (rev === revision) $('copied').textContent = 'Link copied'
    } catch {
      if (rev !== revision) return
      const input = $('manual')
      input.hidden = false
      input.value = url
      input.focus()
      input.select()
      $('copied').textContent = 'Copy this link to share the card.'
    }
  }
  $('save').onclick = () => {
    if (!currentCard) return
    const a = el('a')
    a.download = 'OpenToken-' + currentCard.year + '-' + (currentCard.full ? 'totals' : 'mix') + '.png'
    a.href = $('poster').toDataURL('image/png')
    document.body.append(a)
    a.click()
    a.remove()
  }
  function drawMonths(summary) {
    const list = months.map((label, i) => ({ label, i, total: 0, days: 0 }))
    for (const [date, data] of Object.entries(summary.days)) {
      const current = list[+date.slice(5, 7) - 1]
      current.total += data.total
      current.days++
    }
    const max = Math.max(...list.map((row) => row.total))
    const chart = $('chart')
    function highlight(i) {
      const { label, total, days } = list[i]
      for (const [key, node] of Array.from(chart.children).entries())
        node.setAttribute('aria-pressed', String(i === key))
      $('readout').textContent =
        label +
        ' · ' +
        nf(total) +
        ' tokens · ' +
        days +
        (days === 1 ? ' day' : ' days') +
        (total === max ? ' · Peak' : '')
    }
    chart.replaceChildren(
      ...list.map(({ label, i, total, days }) => {
        const btn = el('button')
        btn.type = 'button'
        btn.setAttribute(
          'aria-label',
          label + ', ' + nf(total) + ' tokens on ' + days + (days === 1 ? ' day' : ' days'),
        )
        btn.title = label + ' · ' + nf(total) + ' tokens'
        const bar = block(32, 164),
          height = total ? Math.max(2, (total / max) * 164) : 0
        bar.append(
          rect(3, 0, 26, 164, '#f4f7fb'),
          rect(3, 164 - height, 26, height, total === max ? '#144de2' : '#65a2f3'),
        )
        btn.append(bar, el('span', label.slice(0, 3)))
        btn.onclick = () => highlight(i)
        return btn
      }),
    )
    highlight(list.findIndex((row) => row.total === max))
  }
  function totals(summary, ignored) {
    const card = cards.make(summary, true),
      { files, apps } = summary
    const count = files.accepted + files.partial
    const status = [
      nf(count) + ' logs counted',
      nf(files.duplicate) + ' repeats',
      nf(files.skipped) + ' skipped',
      nf(files.partial) + ' partial',
      nf(ignored) + ' other files ignored',
    ]
    $('fileInfo').textContent =
      status.join(' · ') +
      '. Skips include logs outside the selected year, empty logs and files that couldn’t be read.'
    $('apps').textContent =
      'Codex · ' + nf(apps.codex.total) + ' tokens. Claude Code · ' + nf(apps.claude.total) + ' tokens.'
    $('localLabel').textContent = summary.year + ' / SELECTED LOGS · UTC'
    $('total').textContent = nf(card.total) + (card.total === 1 ? ' token' : ' tokens')
    const pct = card.parts[0].percent
    $('quick').textContent =
      card.days +
      (card.days === 1 ? ' active day' : ' active days') +
      ' · ' +
      nf(card.calls) +
      (card.calls === 1 ? ' call' : ' calls') +
      ' · ' +
      pct +
      ' from cache reads'
    $('quality').hidden = !card.partial
    $('quality').textContent = summary.limited
      ? 'Partial count. A size or number limit was reached. Choose a smaller set for a more complete count.'
      : 'Some files were skipped or had incomplete counts. See the daily details below.'
    const strip = block(1000, 10)
    let start = 0
    $('breakdown').tBodies[0].replaceChildren(
      ...card.parts.map((p) => {
        const row = el('tr'),
          title = el('td'),
          icon = block(12, 12)
        icon.append(rect(0, 0, 12, 12, p.color))
        title.append(icon, p.title)
        row.append(title, el('td', nf(p.tokens)), el('td', p.percent))
        strip.append(rect(start, 0, p.tenths, 10, p.color))
        start += p.tenths
        return row
      }),
    )
    $('ratios').replaceChildren(strip)
    $('days').tBodies[0].replaceChildren(
      ...Object.entries(summary.days).map(([date, data]) => {
        const row = el('tr')
        row.append(
          el('td', date),
          ...['total', 'read', 'output', 'count'].map((k) => el('td', nf(data[k]))),
        )
        return row
      }),
    )
    drawMonths(summary)
    city.report(summary)
    $('include').checked = false
    reflect()
  }
  function progress({ done, total, bytes }) {
    $('progress').max = total || 1
    $('progress').value = done
    $('progressText').textContent =
      nf(done) + ' of ' + nf(total) + ' logs · ' + nf(Math.ceil(bytes / 1048576)) + ' MiB'
  }
  function cancel() {
    if (job) job.abort()
    job = undefined
    showPhase(last ? 'report' : 'pick')
    window.scrollTo(0, 0)
  }
  $('cancel').onclick = cancel
  async function read(files) {
    if (!files.length) return
    if (job) job.abort()
    const controller = new AbortController()
    job = controller
    const batch = chosen.concat(files)
    leaveLink()
    progress({ done: 0, total: 0, bytes: 0 })
    showNotice('')
    showPhase('reading')
    window.scrollTo(0, 0)
    try {
      if (!files.some((f) => /\.jsonl$/i.test(f.name))) {
        cancel()
        return showNotice('No .jsonl files found. Choose a log folder or specific session files.')
      }
      const response = await readYearFiles(batch, yearUsage(+year.value), {
        signal: controller.signal,
        progress,
      })
      if (controller !== job || response.aborted) return
      const s = response.summary
      s.limited = !!(s.limited || response.limited)
      if (!Object.keys(s.days).length) {
        cancel()
        return showNotice(
          s.limited
            ? 'These logs exceeded a size or number limit. Try fewer, smaller files.'
            : 'No readable Codex or Claude Code usage for ' +
                year.value +
                '. Check the year and the files you selected.',
        )
      }
      last = s
      totals(s, response.ignored)
      // Keep only a bounded list of handles for combining a second explicit selection.
      chosen = batch.filter((f) => /\.jsonl$/i.test(f.name)).slice(0, 20000)
      job = undefined
      showPhase('report')
      $('total').focus({ preventScroll: true })
      window.scrollTo(0, 0)
    } catch {
      if (controller !== job) return
      reset()
      showNotice('Couldn’t read these logs. Try a smaller selection in a recent browser.')
    }
  }
  for (const [picker, what] of [
    ['files', 'Files'],
    ['folder', 'Folder'],
  ]) {
    const control = $(picker)
    $('choose' + what).onclick = $('more' + what).onclick = () => control.click()
    control.onchange = () => {
      const files = Array.from(control.files)
      control.value = ''
      read(files)
    }
  }
  cover()
  shared()
}
reviewYear()
