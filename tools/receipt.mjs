// Node 22+. The browser and terminal use the same per-session reader.
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs'
import { isAbsolute, join, parse, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sessionUsage } from '../src/check-usage.mjs'
import { usageLink } from '../src/usage-link.mjs'

const help = [
  'node tools/receipt.mjs [--markdown|--link] [--] A.jsonl [B.jsonl]',
  '',
  'Choose one or two local Codex or Claude Code session files.',
  'Use direct paths without symbolic links. No uploads or saved copies.',
  'The default is a private summary. Differences are B minus A.',
  '',
  '--markdown prints a Markdown table. --link prints a shareable URL.',
  'Both reveal the app, exact counts and whether the result is partial.',
  'Anyone with the result can read or edit it. No filenames, IDs or prompts are included.',
].join('\n')

const problems = {
  mixed: 'contains multiple sessions. Choose one session per file.',
  unsupported: 'has no recognized Codex or Claude Code readings.',
  empty: 'has no usable token counts.',
  invalid: 'contains invalid JSON or inconsistent counts.',
  limit: 'has an oversized line or too many replies.',
  read: 'could not be read. Choose an intact local UTF-8 file without symbolic links.',
}

// Check each path component before resolving "..". Recheck the opened file
// against the original regular file, and never follow a link at the last step.
function read(input) {
  if (/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(input)) throw Error()
  const full = isAbsolute(input) ? input : process.cwd() + sep + input
  let path = parse(full).root
  let stat = lstatSync(path)
  for (const part of full.slice(path.length).split(sep === '/' ? '/' : /[\\/]/)) {
    if (!stat.isDirectory()) throw Error()
    if (!part || part === '.') continue
    path = join(path, part)
    stat = lstatSync(path)
    if (stat.isSymbolicLink()) throw Error()
  }
  if (!stat.isFile() || !Number.isSafeInteger(stat.size)) throw Error()
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const now = fstatSync(fd)
    if (!now.isFile() || now.dev !== stat.dev || now.ino !== stat.ino || now.size !== stat.size)
      throw Error()
    const result = scan(fd, stat.size)
    const end = fstatSync(fd)
    if (end.size !== now.size || end.mtimeMs !== now.mtimeMs) throw Error()
    return result
  } finally {
    closeSync(fd)
  }
}

function scan(fd, remaining) {
  const check = sessionUsage()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const buffer = Buffer.alloc(65536)
  let tail = ''
  while (remaining) {
    const count = readSync(fd, buffer, 0, Math.min(buffer.length, remaining))
    if (!count) throw Error()
    remaining -= count
    const text = decoder.decode(buffer.subarray(0, count), { stream: remaining > 0 })
    let from = 0
    while (from < text.length) {
      const end = text.indexOf('\n', from)
      // The browser limits decoded line length, including an unfinished line.
      if (tail.length + (end < 0 ? text.length : end) - from > 8 * 1024 * 1024) return { status: 'limit' }
      if (end < 0) {
        tail += text.slice(from)
        break
      }
      if (!check.line(tail + text.slice(from, end))) return check.finish()
      tail = ''
      from = end + 1
    }
  }
  if (tail) check.line(tail)
  return check.finish()
}

const number = (n) => (n === null ? 'not reported' : n.toLocaleString('en-US'))
const labels = ['A', 'B']

function summary(runs) {
  const lines = runs.map(({ source, count, status }, i) => {
    const codex = source === 'codex'
    const unit = codex ? (count === 1 ? 'reading' : 'readings') : count === 1 ? 'reply' : 'replies'
    return (
      [labels[i], codex ? 'Codex' : 'Claude Code', number(count) + ' ' + unit].join(' · ') +
      (status === 'partial' ? ' (partial)' : '')
    )
  })
  const row = (label, value) => {
    const [a, b] = runs.map(value)
    if (runs.length === 1) return [label, number(a)]
    const difference = a === null || b === null ? '—' : (b > a ? '+' : '') + number(b - a)
    return [label, number(a), number(b), difference]
  }
  const table = [
    runs.length === 1 ? ['Tokens', 'A'] : ['Tokens', 'A', 'B', 'B minus A'],
    row('Total', (r) => r.total),
    row('Without known cache reads', (r) => r.total - r.read),
    row('New input', (r) => r.input),
    row('Cache reads', (r) => r.read),
    row('Cache writes', (r) => (r.source === 'codex' ? null : r.write)),
    row('Output', (r) => r.output),
    row('Unclassified', (r) => r.other),
  ]
  const widths = table[0].map((_, i) => Math.max(...table.map((r) => r[i].length)))
  lines.push('')
  for (const cells of table)
    lines.push(cells.map((cell, i) => (i ? cell.padStart(widths[i]) : cell.padEnd(widths[i]))).join('  '))
  lines.push('')
  if (runs.some((r) => r.status === 'partial'))
    lines.push('Partial counts can miss readings or details. A zero can mean data was unavailable.')
  if (runs.length === 2 && runs[0].source !== runs[1].source)
    lines.push('Codex and Claude Code count tokens differently.')
  lines.push('Token counts alone cannot measure price or quality.')
  return lines.join('\n')
}

export function receiptCommand(args) {
  if (args.length === 1 && args[0] === '--help') return { output: help }
  const paths = [...args]
  const mode = ['--markdown', '--link'].includes(paths[0]) ? paths.shift() : null
  const literal = paths[0] === '--'
  if (literal) paths.shift()
  if (
    paths.length < 1 ||
    paths.length > 2 ||
    paths.some(
      (path) => typeof path !== 'string' || (!literal && path.startsWith('-')) || !/\.jsonl$/i.test(path),
    )
  )
    return { error: 'Choose one or two .jsonl files and at most one output option. See --help.' }

  const runs = []
  for (const path of paths) {
    // Neither filesystem nor JSON errors are safe to print.
    let run
    try {
      run = read(path)
    } catch {
      run = { status: 'read' }
    }
    if (run.status !== 'ok' && run.status !== 'partial')
      return { error: 'Run ' + labels[runs.length] + ' ' + problems[run.status] }
    runs.push(run)
  }
  if (!mode) return { output: summary(runs) }
  const share = usageLink()
  if (mode === '--markdown') {
    const output = share.markdown(runs)
    if (output) return { output }
  } else {
    const link = share.make(runs)
    if (link) return { output: 'https://opentoken2.vercel.app/check' + link.hash }
  }
  return { error: 'Could not format these counts for sharing.' }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { output, error } = receiptCommand(process.argv.slice(2))
  if (error) {
    console.error(error)
    process.exitCode = 1
  } else console.log(output)
}
