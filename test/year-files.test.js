import test from 'node:test'
import assert from 'node:assert/strict'
import { readYearFiles } from '../src/year-files.mjs'

const encode = (text) => new TextEncoder().encode(text)
const selected = (text) => new File([text], 'private.jsonl')
function chunked(parts) {
  return {
    name: 'private.JSONL',
    webkitRelativePath: 'folder/subfolder/private.JSONL',
    size: parts.reduce((sum, part) => sum + part.length, 0),
    stream() {
      return new ReadableStream({
        start(controller) {
          for (const part of parts) controller.enqueue(part)
          controller.close()
        },
      })
    },
  }
}

// A synthetic transaction reader. Only committed row counts reach finish().
function fixture(accept = () => true) {
  let pending = null,
    count = 0,
    skipped = 0
  return {
    begin() {
      assert.equal(pending, null)
      pending = 0
    },
    line(text) {
      pending++
      return accept(text)
    },
    end(commit = true) {
      assert.notEqual(pending, null)
      if (commit) count += pending
      else skipped++
      pending = null
    },
    finish() {
      assert.equal(pending, null)
      return { count, skipped }
    },
  }
}

test('reads selected JSONL only, handles folder selection, UTF-8 chunk boundaries, CRLF, BOM and final lines', async () => {
  const data = encode('\uFEFF{"key":"🍎"}\r\n\n{"key":"é"}')
  const first = chunked(Array.from(data, (b) => Uint8Array.of(b)))
  const second = selected('{}\n')
  const ignored = ['notes.json', 'file.jsonl.gz', 'x.jsonl.txt', 'private', 'x.jsonl '].map((name) => ({
    name,
    webkitRelativePath: 'folder.jsonl/' + name,
    get size() {
      throw Error('Non-JSONL file accessed')
    },
  }))
  const selection = [first, ...ignored, second]
  const fileList = { ...selection, length: selection.length }
  const lines = [],
    updates = []
  const result = await readYearFiles(
    fileList,
    fixture((x) => lines.push(x)),
    {
      progress(update) {
        updates.push(update)
        // Clearing or replacing a file input can't silently add new files.
        fileList[selection.length - 1] = selected('stale')
      },
    },
  )
  assert.deepEqual(lines, ['{"key":"🍎"}', '', '{"key":"é"}', '{}'])
  assert.deepEqual(result, {
    summary: { count: 4, skipped: 0 },
    ignored: ignored.length,
    aborted: false,
    limited: false,
  })
  assert.deepEqual(updates[0], { done: 0, total: 2, bytes: 0 })
  assert.deepEqual(updates.at(-1), { done: 2, total: 2, bytes: data.length + second.size })
  for (const update of updates) assert.deepEqual(Object.keys(update), ['done', 'total', 'bytes'])
})

test('discards bad UTF-8, read errors, parser failures and truncated files without retaining partial input', async () => {
  let cancelled = 0
  const failure = {
    name: 'private.jsonl',
    size: 300,
    stream() {
      return new ReadableStream({
        start(c) {
          c.enqueue(encode('ok\nreject\nnot read\n'))
        },
        cancel() {
          cancelled++
        },
      })
    },
  }
  const files = [
    failure,
    selected('ok\nthrow\n'),
    chunked([encode('ok\n'), Uint8Array.of(0xf0, 0x9f, 0x8d)]),
    chunked([encode('ok\n'), Uint8Array.of(0xff, 10)]),
    {
      ...failure,
      stream() {
        throw Error('private.jsonl')
      },
    },
    { ...chunked([encode('ok\n')]), size: 8 },
    selected('valid'),
  ]
  const seen = []
  const reader = fixture((line) => {
    seen.push(line)
    if (line === 'throw') throw Error('private content')
    return line !== 'reject'
  })
  const result = await readYearFiles(files, reader)
  assert.equal(cancelled, 1)
  assert.equal(seen.includes('not read'), false)
  assert.equal(seen.at(-1), 'valid')
  assert.deepEqual(result, {
    summary: { count: 1, skipped: 6 },
    ignored: 0,
    aborted: false,
    limited: false,
  })
})

test('8 MiB is a byte cap before decoding, excluding CRLF across chunks', async () => {
  const size = 8 * 1024 ** 2
  const exact = new Uint8Array(size).fill(97)
  const files = [
    chunked([exact, encode('\r'), encode('\n')]),
    chunked([encode('ok\n'), exact.subarray(1), encode('é\n')]),
    chunked([exact, encode('ab')]),
    selected('last'),
  ]
  const lengths = []
  const result = await readYearFiles(
    files,
    fixture((s) => lengths.push(s.length)),
  )
  assert.deepEqual(lengths, [size, 2, 4])
  assert.deepEqual(result.summary, { count: 2, skipped: 2 })
  assert.equal(result.limited, true)
})

test('oversized files and selection count are bounded before opening a stream', async () => {
  let opened = 0
  const oversize = {
    name: 'large.jsonl',
    size: 2 * 1024 ** 3 + 1,
    stream() {
      opened++
    },
  }
  const extras = Array(19999).fill(oversize)
  let progress
  const result = await readYearFiles([selected('ok'), ...extras, selected('over cap')], fixture(), {
    progress(update) {
      progress = update
    },
  })
  assert.equal(opened, 0)
  assert.equal(result.limited, true)
  assert.equal(result.ignored, 0)
  assert.deepEqual(result.summary, { count: 1, skipped: 0 })
  assert.deepEqual(progress, { total: 20000, done: 20000, bytes: 2 })
})

test(
  'abort cancels pending I/O, releases the stream and leaves prior completed files intact',
  { timeout: 3000 },
  async () => {
    const abort = new AbortController()
    let cancelled = 0,
      stale = 0
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(encode('partial\n'))
      },
      cancel() {
        cancelled++
      },
    })
    const stalled = { name: 'private.jsonl', size: 1234, stream: () => stream }
    const reader = fixture((line) => {
      if (line === 'partial') setTimeout(() => abort.abort('private reason'), 0)
      return true
    })
    const result = await readYearFiles([selected('ok'), stalled, selected('later')], reader, {
      signal: abort.signal,
      progress() {
        if (abort.signal.aborted) stale++
      },
    })
    assert.equal(stream.locked, false)
    assert.equal(cancelled, 1)
    assert.deepEqual(result, {
      summary: { count: 1, skipped: 1 },
      ignored: 0,
      aborted: true,
      limited: false,
    })
    const pre = await readYearFiles([selected('unseen')], fixture(), {
      signal: abort.signal,
      progress() {
        stale++
      },
    })
    assert.equal(pre.aborted, true)
    assert.deepEqual(pre.summary, { count: 0, skipped: 0 })
    assert.equal(stale, 0)
  },
)

test('long in-memory chunks yield to a queued cancellation between rows', async (t) => {
  const abort = new AbortController()
  let time = 0,
    called = 0
  t.mock.method(performance, 'now', () => time)
  const reader = fixture(() => {
    called++
    if (called === 1) {
      time = 120
      setTimeout(() => abort.abort(), 0)
    }
    return true
  })
  const updates = []
  const result = await readYearFiles([selected('one\ntwo\nthree\n')], reader, {
    signal: abort.signal,
    progress: (p) => updates.push(p),
  })
  assert.equal(called, 1)
  assert.equal(result.aborted, true)
  assert.deepEqual(result.summary, { count: 0, skipped: 1 })
  assert.deepEqual(updates.at(-1), { done: 0, total: 1, bytes: 14 })
})

test('empty or ignored selection stays empty, errors never expose raw messages', async () => {
  const result = await readYearFiles([new File(['skip'], 'private.txt')], fixture())
  assert.deepEqual(result, {
    summary: { count: 0, skipped: 0 },
    ignored: 1,
    aborted: false,
    limited: false,
  })
  await assert.rejects(
    readYearFiles([], {
      finish() {
        throw Error('private name or content')
      },
    }),
    { message: 'Could not read the selected files.' },
  )
})
