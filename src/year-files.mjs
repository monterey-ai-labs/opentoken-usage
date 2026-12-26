// Explicit File / FileList selection only. Keep file data out of progress and
// errors, and give the caller a chance to paint or cancel during long scans.
export async function readYearFiles(files, reader, { signal, progress } = {}) {
  const maxFiles = 20000
  const GiB = 1024 ** 3
  const maxLine = 8 * 1024 ** 2
  const selected = []
  let ignored = 0,
    done = 0,
    bytes = 0,
    limited = false
  let carry,
    nextReport = 0,
    nextYield = performance.now() + 16

  function report() {
    if (!signal?.aborted) progress?.({ done, total: selected.length, bytes })
    nextReport = performance.now() + 100
  }

  async function pause() {
    if (performance.now() >= nextReport) report()
    if (!signal?.aborted) await new Promise((resolve) => setTimeout(resolve, 0))
    nextYield = performance.now() + 16
  }

  async function read(file) {
    const expected = bytes + file.size
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let pending = 0,
      stream,
      closed = false
    const cancel = () => stream.cancel().catch(() => {})

    function line(data) {
      if (data.at(-1) === 13) data = data.subarray(0, -1)
      if (data.length > maxLine) {
        limited = true
        return false
      }
      return reader.line(decoder.decode(data)) !== false
    }

    try {
      stream = file.stream().getReader()
      signal?.addEventListener('abort', cancel, { once: true })
      while (!signal?.aborted) {
        const { value, done } = await stream.read()
        if (signal?.aborted) return false
        if (done) {
          closed = true
          return bytes === expected && (!pending || line(carry.subarray(0, pending)))
        }
        if (value.byteLength > expected - bytes) return false
        bytes += value.byteLength
        // LF is never part of a multi-byte UTF-8 sequence. Split on bytes so
        // the cap applies before decoding, even across arbitrary chunk edges.
        let start = 0
        while (start < value.length) {
          if (performance.now() >= nextYield) await pause()
          if (signal?.aborted) return false
          const end = value.indexOf(10, start)
          const part = value.subarray(start, end < 0 ? value.length : end)
          if (pending + part.length > maxLine + 1) {
            limited = true
            return false
          }
          if (pending || end < 0) {
            carry ??= new Uint8Array(maxLine + 1) // allow CR before LF
            carry.set(part, pending)
            pending += part.length
            if (end < 0) break
            if (!line(carry.subarray(0, pending))) return false
            pending = 0
          } else if (!line(part)) return false
          start = end + 1
        }
      }
      return false
    } catch {
      // File access, UTF-8 and parser failures discard the entire file.
      return false
    } finally {
      signal?.removeEventListener('abort', cancel)
      if (stream && !closed && !signal?.aborted) cancel()
      stream?.releaseLock()
    }
  }

  try {
    for (let i = 0; i < files.length && !signal?.aborted; i++) {
      const file = files[i]
      if (typeof file?.name !== 'string' || !/\.jsonl$/i.test(file.name)) ignored++
      else if (selected.length < maxFiles) selected.push(file)
      else limited = true
    }
    report()
    for (const file of selected) {
      if (performance.now() >= nextYield) await pause()
      if (signal?.aborted) break
      if (
        !Number.isSafeInteger(file.size) ||
        file.size < 0 ||
        file.size > 2 * GiB ||
        file.size > 16 * GiB - bytes
      ) {
        limited = true
      } else {
        if (reader.begin() === false) break
        const ok = await read(file)
        reader.end(ok && !signal?.aborted)
        if (signal?.aborted) break
      }
      done++
    }
    if (done) report()
    return { summary: reader.finish(), ignored, aborted: Boolean(signal?.aborted), limited }
  } catch {
    throw new Error('Could not read the selected files.')
  }
}
