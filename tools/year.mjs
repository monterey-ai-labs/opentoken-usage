// Node 22+. The browser and terminal use the same transactional JSONL reader.
import {
  closeSync,
  constants,
  createReadStream,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
} from 'node:fs'
import { isAbsolute, join, parse, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { yearUsage } from '../src/year-usage.mjs'
import { readYearFiles } from '../src/year-files.mjs'
import { yearCard } from '../src/year-card.mjs'

const help = [
  'node tools/year.mjs [--year YYYY] [--skyline] [--] FILE_OR_FOLDER ...',
  '',
  'Choose one or more local Codex or Claude Code logs or folders.',
  'Only .jsonl files are read, including subfolders. No symlinks, uploads or saved copies.',
  'The default is the current UTC calendar year. Use --year for 2025 through 2039.',
  '',
  '--skyline prints only a shareable link. Anyone with it can see the year,',
  'the partial flag and twelve monthly patterns. No names, exact dates or counts.',
  'Empty months leave gaps. Heights run from one to six floors relative to the',
  'busiest month. Colors show the share of tokens read from cache.',
  'Cream is below 25%, apricot starts at 25%, teal at 50% and indigo at 75%.',
].join('\n')

function options(args) {
  let year,
    skyline = false,
    positional = false
  const paths = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (positional) paths.push(arg)
    else if (arg === '--') positional = true
    else if (arg === '--skyline' && !skyline) skyline = true
    else if (arg === '--year' && !year) {
      if (!/^20(?:2[5-9]|3[0-9])$/.test(args[++i])) return
      year = Number(args[i])
    } else if (arg.startsWith('-')) return
    else paths.push(arg)
  }
  if (paths.length && paths.every(Boolean))
    return { year: year || new Date().getUTCFullYear(), skyline, paths }
}

// Check each component before descending. Resolving the whole path first
// could erase a symlink followed by ".." or a link with a trailing slash.
function inspect(input) {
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
  return { path, stat }
}

function localFile(path, original) {
  return {
    name: 'log.jsonl',
    size: original.size,
    stream() {
      inspect(path)
      const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      try {
        const now = fstatSync(fd)
        if (
          !now.isFile() ||
          now.dev !== original.dev ||
          now.ino !== original.ino ||
          now.size !== original.size
        )
          throw Error()
        return Readable.toWeb(createReadStream(path, { fd }), { strategy: { highWaterMark: 1 } })
      } catch {
        closeSync(fd)
        throw Error()
      }
    },
  }
}

function choose(paths) {
  const files = []
  let skipped = 0
  // Let readYearFiles flag the first file over its cap, then stop discovery.
  function visit(input, explicit) {
    try {
      const { path, stat } = inspect(input)
      if (stat.isFile() && /\.jsonl$/i.test(path)) {
        files.push(localFile(path, stat))
        return
      }
      if (!stat.isDirectory()) throw Error()
      const dir = opendirSync(path)
      try {
        let entry
        while (files.length <= 20000 && (entry = dir.readSync())) {
          if (entry.isSymbolicLink()) skipped++
          else if (entry.isDirectory() || /\.jsonl$/i.test(entry.name)) visit(join(path, entry.name), false)
        }
      } finally {
        dir.closeSync()
      }
    } catch {
      if (explicit) throw Error()
      skipped++
    }
  }
  for (const path of paths) {
    if (files.length > 20000) break
    visit(path, true)
  }
  return { files, skipped }
}

function describe(summary) {
  const { files, apps } = summary
  const card = yearCard().make(summary, true)
  const n = (value) => value.toLocaleString('en-US')
  const quantity = (value, label) => n(value) + ' ' + label + (value === 1 ? '' : 's')
  const lines = [
    'OpenToken Year · ' + card.year + ' UTC · Selected logs',
    [quantity(card.total, 'token'), quantity(card.days, 'active day'), quantity(card.calls, 'call')].join(
      ' · ',
    ),
    'Codex ' + n(apps.codex.total) + ' · Claude Code ' + n(apps.claude.total),
    '',
    ...card.parts.map((p) => p.title.padEnd(15) + n(p.tokens).padStart(15) + p.percent.padStart(9)),
    '',
    quantity(files.accepted + files.partial, 'log') +
      ' counted · ' +
      quantity(files.duplicate, 'repeat') +
      ' · ' +
      n(files.skipped) +
      ' skipped',
  ]
  if (card.partial)
    lines.push('Partial estimate. Some entries were skipped or incomplete. Skips can include other years.')
  if (summary.limited) lines.push('A size or count limit was reached. Try fewer or smaller files.')
  return lines.join('\n')
}

// Only fixed labels and aggregate quantities reach stdout. Filesystem and
// parser errors can contain filenames or whole log lines, so never echo them.
export async function yearCommand(args) {
  if (args.length === 1 && args[0] === '--help') return { output: help }
  const config = options(args)
  if (!config) return { error: 'Choose a file or folder and valid options. See --help.' }
  try {
    const { files, skipped } = choose(config.paths)
    const { summary, limited } = await readYearFiles(files, yearUsage(config.year))
    summary.limited ||= limited
    summary.files.skipped += skipped
    if (!Object.keys(summary.days).length)
      return {
        error: summary.limited
          ? 'A size or count limit was reached. Try fewer or smaller files.'
          : 'No readable Codex or Claude Code usage for that UTC year.',
      }
    if (config.skyline) {
      const { yearSky } = await import('../src/year-sky.mjs')
      const sky = yearSky().make(summary, 'night')
      if (!sky) throw Error()
      return { output: 'https://opentoken2.vercel.app/year' + sky.hash }
    }
    return { output: describe(summary) }
  } catch {
    return {
      error:
        'Could not read this selection. Choose regular .jsonl files or folders without symbolic links.',
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { output, error } = await yearCommand(process.argv.slice(2))
  if (error) {
    console.error(error)
    process.exitCode = 1
  } else console.log(output)
}
