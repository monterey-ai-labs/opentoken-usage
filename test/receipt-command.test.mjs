import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { receiptCommand } from '../tools/receipt.mjs'
import { usageLink } from '../src/usage-link.mjs'

// Entirely synthetic. Put a marker in both private filenames and session fields.
const marker = 'PRIVATE_RECEIPT_TEST'
const base = 'https://opentoken2.vercel.app/check'
const tokens = {
  input_tokens: 500,
  cached_input_tokens: 480,
  output_tokens: 10,
  reasoning_output_tokens: 1,
  total_tokens: 510,
}
const codex = (u = tokens) =>
  JSON.stringify({
    type: 'event_msg',
    prompt: marker,
    payload: { type: 'token_count', info: { total_token_usage: u, last_token_usage: u } },
  })
const claude = (output_tokens = 20) =>
  JSON.stringify({
    type: 'assistant',
    sessionId: marker,
    message: {
      id: marker,
      content: marker,
      usage: {
        input_tokens: 5,
        cache_read_input_tokens: 15,
        cache_creation_input_tokens: 10,
        output_tokens,
      },
    },
  })

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), marker)))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const a = join(root, marker + '.JSONL')
  const b = join(root, 'b.jsonl')
  writeFileSync(a, '\uFEFF' + codex() + '\r\n' + codex())
  writeFileSync(b, claude(1) + '\n' + claude() + '\n')
  return { root, a, b }
}

function run(...args) {
  const result = receiptCommand(args)
  assert.ok(!JSON.stringify(result).includes(marker))
  return result
}

test('The local view counts each reading once and compares B minus A before and after cache reads', (t) => {
  const { root, a, b } = fixture(t)
  const original = readFileSync(a)
  const files = readdirSync(root)
  const { output } = run(a, b)
  assert.match(output, /A · Codex · 1 reading/)
  assert.match(output, /B · Claude Code · 1 reply/)
  assert.match(output, /B minus A/)
  assert.match(output, /Total\s+510\s+50\s+-460/)
  assert.match(output, /Without known cache reads\s+30\s+35\s+\+5/)
  assert.match(output, /New input\s+20\s+5\s+-15/)
  assert.match(output, /Cache reads\s+480\s+15\s+-465/)
  assert.match(output, /Cache writes\s+not reported\s+10\s+—/)
  assert.match(output, /Output\s+10\s+20\s+\+10/)
  assert.match(output, /Unclassified\s+0\s+0\s+0/)
  assert.match(output, /count tokens differently/)
  assert.doesNotMatch(output, /https?:|partial/)
  const one = run('--', b).output
  assert.match(one, /Total\s+50/)
  assert.doesNotMatch(one, /B minus A|https?:|Codex/)
  assert.deepEqual(readFileSync(a), original)
  assert.deepEqual(readdirSync(root), files)
})

test('Only the requested output is printed, with the same exact counts and coverage as the browser', (t) => {
  const { a, b } = fixture(t)
  const link = base + '#usage1.codex.ok.1.20.480.0.10.0.510'
  assert.deepEqual(run('--link', a), { output: link })
  assert.deepEqual(run('--link', '--', a, b), { output: link + '.claude.ok.1.5.15.10.20.0.50' })
  writeFileSync(a, codex({ total_tokens: 90 }))
  const summary = run(a).output
  assert.match(summary, /Codex · 1 reading \(partial\)/)
  assert.match(summary, /Unclassified\s+90/)
  assert.match(summary, /Partial counts/)
  const mixed = run('--link', b, a).output
  const { runs } = usageLink().parse(new URL(mixed).hash)
  assert.deepEqual(
    runs.map((r) => [r.source, r.status, r.total]),
    [
      ['claude', 'ok', 50],
      ['codex', 'partial', 90],
    ],
  )
  const markdown = run('--markdown', b, a).output
  assert.equal(markdown, usageLink().markdown(runs))
  assert.ok(markdown.includes(mixed))
  assert.ok(markdown.includes('Codex (partial)'))
})

test('Bad second files withhold the entire comparison and never echo raw data or paths', (t) => {
  const { a, b } = fixture(t)
  for (const [text, why] of [
    [codex() + '\n' + marker, /invalid JSON/],
    [codex() + '\n' + claude(), /multiple sessions/],
    [codex({ ...tokens, cached_input_tokens: 510 }), /inconsistent/],
    [JSON.stringify({ prompt: marker }), /recognized/],
    ['', /usable/],
    [Buffer.from([0xf0, 0x9f]), /UTF-8/],
    [' '.repeat(8 * 1024 ** 2 + 1), /oversized/],
  ]) {
    writeFileSync(b, text)
    const result = run('--markdown', a, b)
    assert.deepEqual(Object.keys(result), ['error'])
    assert.ok(result.error.startsWith('Run B '))
    assert.match(result.error, why)
    assert.doesNotMatch(result.error, /510|https?:/)
  }
})

test('Decode a multibyte character split over the 64 KiB boundary, with no final newline', (t) => {
  const { a } = fixture(t)
  const prefix = '{"text":"'
  writeFileSync(a, prefix + ' '.repeat(65535 - prefix.length) + '🌱"}\n' + codex())
  assert.match(run(a).output, /Total\s+510/)
})

test('Require direct local paths, a single explicit share option and one or two logs', (t) => {
  const { root, a, b } = fixture(t)
  const dir = join(root, 'folder.jsonl')
  mkdirSync(dir)
  for (const args of [
    [],
    [root],
    [dir],
    [a, b, a],
    ['--link'],
    [a, '--link'],
    ['--' + marker, a],
    ['--link', '--markdown', a],
    ['--help', a],
    [join(root, marker + '-absent.jsonl')],
    ['https://example.test/' + marker + '.jsonl'],
    ['//example.test/' + marker + '.jsonl'],
  ])
    assert.deepEqual(Object.keys(run(...args)), ['error'])
  assert.match(run('--help').output, /exact counts/)
})

test('Reject symbolic links at the leaf or any parent, including paths with ..', (t) => {
  const { root, a } = fixture(t)
  const file = join(root, 'link.jsonl')
  const folder = join(root, 'folder')
  const linked = join(root, 'linked')
  mkdirSync(folder)
  writeFileSync(join(folder, 'ok.jsonl'), claude())
  try {
    symlinkSync(a, file, 'file')
    symlinkSync(folder, linked, 'dir')
  } catch (e) {
    if (process.platform === 'win32' && e.code === 'EPERM') return t.skip('Symlinks unavailable')
    throw e
  }
  for (const path of [file, join(linked, 'ok.jsonl'), linked + sep + '..' + sep + 'b.jsonl'])
    assert.match(run('--link', path).error, /symbolic links/)
})
