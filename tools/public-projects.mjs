// Node 22+, no dependencies or network access. From the repository root:
//   node tools/public-projects.mjs verify [saved-anonymous-feed.json]
//   node tools/public-projects.mjs extract saved-anonymous-feed.json
// These are historical project totals. Never add cumulative samples together
// or combine them with individual build receipts.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const date = '2026-12-26'
const origin = 'https://opentoken2.vercel.app/api'
const ids = new Set([
  'a3',
  'audit',
  'carry',
  'cube',
  'detroit',
  'first-chair',
  'headcount',
  'japan',
  'koi',
  'lung',
  'pico',
  'qwen',
  'stride',
  'studio',
  'valley',
  'valley-25',
  'valley-fired',
  'valley-ltx',
  'valley-slow',
  'valley-wedding',
  'zeze',
])
const byUsage = (a, b) => b.tokens - a.tokens || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const count = (n) => Number.isSafeInteger(n) && n >= 0
const fields = (row, names) =>
  row && Object.keys(row).length === names.length && names.every((key) => Object.hasOwn(row, key))

export function extract(feed) {
  if (feed?.me !== null || !Array.isArray(feed.ideas)) throw Error('Expected an anonymous public feed.')
  const projects = []
  for (const idea of feed.ideas) {
    if (!ids.has(idea?.id)) continue
    const { claude, codex, tokens, history } = idea.work || {}
    projects.push({ id: idea.id, claude, codex, tokens, history })
  }
  const snapshot = { date, origin, projects: projects.sort(byUsage) }
  verify(snapshot)
  return snapshot
}

export function verify(snapshot) {
  if (
    !fields(snapshot, ['date', 'origin', 'projects']) ||
    snapshot.date !== date ||
    snapshot.origin !== origin
  )
    throw Error('Unexpected snapshot metadata.')
  const { projects } = snapshot
  if (!Array.isArray(projects) || projects.length !== ids.size) throw Error('Expected 21 public projects.')
  const remaining = new Set(ids)
  const totals = { claude: 0, codex: 0, tokens: 0, readings: 0, gap: 0 }
  const end = Date.parse(date + 'T23:59:59.999Z')
  for (const [i, row] of projects.entries()) {
    if (!fields(row, ['id', 'claude', 'codex', 'tokens', 'history']) || !remaining.delete(row.id))
      throw Error('Unexpected fields, duplicate or unknown project.')
    const { id, claude, codex, tokens, history } = row
    if (![claude, codex, tokens].every(count) || !tokens || claude + codex !== tokens)
      throw Error('Invalid provider totals for ' + id)
    if (i && byUsage(projects[i - 1], row) > 0) throw Error('Projects must be sorted by usage.')
    if (!Array.isArray(history) || !history.length) throw Error('Missing history for ' + id)
    // Samples fall on selected UTC quarter-hour boundaries. Preserve the
    // gaps without inventing intermediate readings.
    let time = 0,
      value = 0
    for (const point of history) {
      if (
        !Array.isArray(point) ||
        point.length !== 2 ||
        !count(point[0]) ||
        !count(point[1]) ||
        point[0] <= time ||
        point[0] > end ||
        point[0] % 900000 ||
        point[1] <= value
      )
        throw Error('Invalid cumulative history for ' + id)
      time = point[0]
      value = point[1]
    }
    const gap = tokens - value
    if (gap !== (id === 'detroit' ? 305588 : 0)) throw Error('Unexpected history gap for ' + id)
    totals.claude += claude
    totals.codex += codex
    totals.tokens += tokens
    totals.readings += history.length
    totals.gap += gap
  }
  if (!count(totals.tokens) || totals.claude + totals.codex !== totals.tokens)
    throw Error('Invalid combined total.')
  return totals
}

export function csv(snapshot) {
  verify(snapshot)
  const rows = snapshot.projects.map(({ id, claude, codex, tokens }) =>
    [id, claude, codex, tokens].join(','),
  )
  return ['id,claude,codex,tokens', ...rows, ''].join('\n')
}

function readJson(file) {
  const source = readFileSync(file, 'utf8')
  try {
    return JSON.parse(source)
  } catch {
    throw Error('Expected valid JSON.')
  }
}

function main([command = 'verify', input, ...extra]) {
  if (extra.length || !['verify', 'extract'].includes(command) || (command === 'extract' && !input))
    throw Error('Usage: node tools/public-projects.mjs verify [feed.json] | extract feed.json')
  const jsonFile = new URL('../public/project-usage.json', import.meta.url)
  const csvFile = new URL('../public/project-usage.csv', import.meta.url)
  const snapshot = input ? extract(readJson(input)) : readJson(jsonFile)
  const totals = verify(snapshot)
  const text = JSON.stringify(snapshot) + '\n'
  const table = csv(snapshot)
  if (command === 'extract') {
    writeFileSync(jsonFile, text)
    writeFileSync(csvFile, table)
  } else if (
    readFileSync(jsonFile, 'utf8').replaceAll('\r\n', '\n') !== text ||
    readFileSync(csvFile, 'utf8').replaceAll('\r\n', '\n') !== table
  ) {
    throw Error('Public files differ from the expected snapshot.')
  }
  console.log(date, '·', snapshot.projects.length, 'projects ·', totals.readings, 'cumulative readings')
  console.log(totals.claude, 'Claude +', totals.codex, 'Codex =', totals.tokens, 'tokens')
  console.log('Detroit’s last reading is', totals.gap, 'tokens below its reported total.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
