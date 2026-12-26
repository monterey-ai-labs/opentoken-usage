import assert from 'node:assert/strict'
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
import test from 'node:test'
import { yearCommand } from '../tools/year.mjs'

// All inputs are synthetic, including names and text that must never escape.
const marker = 'PRIVATE_TEST_ONLY'
const year = ['--year', '2026']
const link = 'https://opentoken2.vercel.app/year#sky1.2026.night.'
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), marker)))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
function codex(n = 1) {
  const usage = {
    input_tokens: 50 * n,
    cached_input_tokens: 20 * n,
    output_tokens: 10 * n,
    total_tokens: 60 * n,
  }
  return JSON.stringify({
    type: 'event_msg',
    timestamp: '2025-12-31T23:45:00-01:00',
    prompt: marker,
    payload: { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage } },
  })
}
function claude(n = 1, y = 2026) {
  return JSON.stringify({
    type: 'assistant',
    timestamp: y + '-02-01T00:00:00Z',
    sessionId: marker,
    message: {
      id: marker,
      role: 'assistant',
      content: marker,
      usage: {
        input_tokens: 5 * n,
        cache_read_input_tokens: 15 * n,
        cache_creation_input_tokens: 10 * n,
        output_tokens: 10 * n,
      },
    },
  })
}

test('Explicit files and recursive folders use UTC, ignore non-logs and deduplicate copies', async (t) => {
  const dir = fixture(t)
  const nested = join(dir, 'nested')
  mkdirSync(nested)
  const file = join(nested, marker + '.JSONL')
  writeFileSync(file, codex())
  writeFileSync(join(dir, 'single.jsonl'), claude())
  writeFileSync(join(dir, 'other.txt'), marker)
  const { output } = await yearCommand([...year, '--', dir, file])
  assert.match(output, /2026 UTC/)
  assert.match(output, /100 tokens · 2 active days · 2 calls/)
  assert.match(output, /Codex 60 · Claude Code 40/)
  assert.match(output, /Cache reads\s+35\s+35.0%/)
  assert.match(output, /New input\s+35\s+35.0%/)
  assert.match(output, /Cache writes\s+10\s+10.0%/)
  assert.match(output, /Output\s+20\s+20.0%/)
  assert.match(output, /2 logs counted · 1 repeat · 0 skipped/)
  assert.doesNotMatch(output, /PRIVATE_TEST_ONLY|Partial|https?:/)
  assert.equal(readFileSync(file, 'utf8'), codex())
  assert.deepEqual(readdirSync(nested), [marker + '.JSONL'])
  assert.ok((await yearCommand(['--year', '2025', file])).error)
})

test('A single file defaults to the current UTC year', async (t) => {
  const file = join(fixture(t), 'one.jsonl')
  const y = new Date().getUTCFullYear()
  writeFileSync(file, claude(1, y))
  const { output } = await yearCommand([file])
  assert.ok(output.includes(y + ' UTC'))
  assert.match(output, /40 tokens · 1 active day · 1 call\n/)
})

test('Only --skyline produces a link and exact counts never affect it at the same scale', async (t) => {
  const dir = fixture(t)
  for (const n of [1, 1234567]) {
    writeFileSync(join(dir, 'a.jsonl'), codex(n))
    writeFileSync(join(dir, 'b.jsonl'), claude(n))
    assert.deepEqual(await yearCommand([dir, '--skyline', ...year]), { output: link + '0.me0000000000' })
  }
})

test('An incomplete file is discarded and flags both summaries without echoing its text', async (t) => {
  const dir = fixture(t)
  const broken = join(dir, marker + '.jsonl')
  writeFileSync(broken, claude() + '\n' + marker)
  writeFileSync(join(dir, 'ok.jsonl'), codex())
  const { output } = await yearCommand([...year, dir])
  assert.match(output, /60 tokens/)
  assert.match(output, /Partial estimate/)
  assert.ok(!output.includes(marker))
  assert.deepEqual(await yearCommand([...year, '--skyline', dir]), { output: link + '1.m00000000000' })
  const { error } = await yearCommand([...year, broken, '--skyline'])
  assert.ok(error && !error.includes(marker))
  writeFileSync(broken, 'x'.repeat(8 * 1024 ** 2 + 1))
  assert.match((await yearCommand([...year, broken])).error, /limit/)
})

test('Refuse explicit symlinks and skip nested symlinks to files and folders', async (t) => {
  const dir = fixture(t)
  const selected = join(dir, 'selected')
  const other = join(dir, 'other')
  mkdirSync(selected)
  mkdirSync(other)
  const target = join(other, 'skip.jsonl')
  writeFileSync(target, claude())
  writeFileSync(join(selected, 'ok.jsonl'), codex())
  const fileLink = join(selected, 'file.jsonl')
  const folderLink = join(selected, 'folder')
  try {
    symlinkSync(target, fileLink, 'file')
    symlinkSync(other, folderLink, 'dir')
  } catch (e) {
    if (process.platform === 'win32' && e.code === 'EPERM') return t.skip('Symlinks unavailable')
    throw e
  }
  for (const path of [
    fileLink,
    folderLink + sep,
    join(folderLink, 'skip.jsonl'),
    folderLink + sep + '..' + sep + 'ok.jsonl',
  ]) {
    const { error } = await yearCommand([...year, path])
    assert.ok(error && !error.includes(marker))
  }
  assert.deepEqual(await yearCommand([...year, '--skyline', selected]), { output: link + '1.m00000000000' })
})

test('No implicit input, ambiguous options or private paths in diagnostics', async (t) => {
  const dir = fixture(t)
  const missing = join(dir, marker + '.jsonl')
  const other = join(dir, 'other.log')
  writeFileSync(other, codex())
  for (const args of [
    [],
    [missing],
    [other],
    [dir],
    ['--year', '2024', dir],
    ['--year', '2040', dir],
    [...year, ...year, dir],
    ['--skyline', '--skyline', dir],
    ['--' + marker, dir],
  ]) {
    const result = await yearCommand(args)
    assert.deepEqual(Object.keys(result), ['error'])
    assert.ok(result.error && !result.error.includes(marker))
  }
  const { output } = await yearCommand(['--help'])
  assert.match(output, /--skyline/)
  assert.match(output, /UTC/)
  assert.match(output, /cache/)
})
