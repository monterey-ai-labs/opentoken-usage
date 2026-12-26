// One selected JSONL file at a time. Only fixed counters and UTC dates leave
// this module. No I/O, environment lookups, prompt matching or error messages.
export function yearUsage(year) {
  const fields = ['input', 'read', 'write', 'output', 'other', 'total']
  const files = { accepted: 0, partial: 0, skipped: 0, duplicate: 0 }
  const calls = new Map()
  const sessions = new Map()
  const maxCalls = 250000
  let file, result
  let limited = false
  let balances = 0
  let total = 0
  if (!Number.isInteger(year) || year < 1000 || year > 9999) year = 0
  const start = Date.UTC(year, 0, 1)
  const stop = Date.UTC(year + 1, 0, 1)

  function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
  }
  function identifier(id) {
    if (typeof id !== 'string' || !id.trim() || id.length > 256) throw Error()
    return id
  }
  function amount(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw Error()
    return n
  }

  // Use the same disjoint categories as check-usage.mjs. Codex reasoning
  // is already in output. An unknown cache split is not all fresh input.
  function codexReading(u) {
    if (u == null) return null
    if (!record(u)) throw Error()
    const {
      input_tokens: all,
      cached_input_tokens: cached,
      output_tokens: out,
      reasoning_output_tokens: reasoning,
      total_tokens: sum,
    } = u
    for (const n of [all, cached, out, reasoning, sum]) if (n != null) amount(n)
    if ((all != null && cached > all) || (out != null && reasoning > out)) throw Error()
    if (sum == null) return null
    if (all != null && out != null && all + out !== sum) throw Error()
    if ((all ?? cached ?? 0) + (out ?? reasoning ?? 0) > sum) throw Error()
    const input = all != null && cached != null ? all - cached : 0
    const read = cached ?? 0
    const output = out ?? 0
    return {
      input,
      read,
      write: 0,
      output,
      other: sum - input - read - output,
      total: sum,
      incomplete: all == null || cached == null || out == null,
    }
  }
  function claudeReading(u) {
    if (!record(u)) throw Error()
    const parts = [
      u.input_tokens,
      u.cache_read_input_tokens,
      u.cache_creation_input_tokens,
      u.output_tokens,
    ]
    const [input, read, write, output] = parts.map((n) => amount(n ?? 0))
    return {
      input,
      read,
      write,
      output,
      other: 0,
      total: amount(input + read + write + output),
      incomplete: parts.some((n) => n == null),
    }
  }

  // Do not guess the timezone, use file modification dates or let Date.parse
  // silently turn an invalid February date into a valid day in March.
  function timestamp(raw) {
    const iso =
      /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/
    const date = typeof raw === 'string' && raw.length <= 40 && iso.exec(raw)?.[1]
    const time = date ? Date.parse(raw) : NaN
    if (Number.isFinite(time) && new Date(date).toISOString().slice(0, 10) === date) return time
    file.partial = true
    return null
  }

  function begin() {
    if (result || !year) return false
    if (file) end(false)
    file = { readings: new Map(), previous: 0, partial: false, rejected: false }
    return true
  }
  function reject(hitLimit = false) {
    if (hitLimit) limited = true
    file.rejected = true
    file.readings.clear()
    return false
  }
  function identify(app, id) {
    if (file.app && file.app !== app) throw Error()
    file.app = app
    if (id == null) return
    if (file.id && file.id !== id) throw Error()
    file.id = identifier(id)
  }

  function codex(info, raw) {
    if (info === null) return
    if (info !== undefined && !record(info)) throw Error()
    const running = codexReading(info?.total_token_usage)
    const last = codexReading(info?.last_token_usage)
    if (running && last && last.total > running.total) throw Error()
    if (running?.total === file.previous) return
    if (!running || !last?.total || running.total < file.previous) {
      file.partial = true
      return
    }
    // A fork often starts with a large inherited balance. Only the reported
    // last call can be assigned to this date, never the balance or a gap.
    const delta = running.total - file.previous
    if (last.total > delta) throw Error()
    if (last.total < delta) file.partial = true
    file.previous = running.total
    const time = timestamp(raw)
    if (time === null) return
    // Copied rows in forks can have a new session ID but the same timestamp
    // and counters. Independent equal-sized calls at other times stay distinct.
    const key = ['c', time, running.total, last.total, last.input, last.read, last.output].join(':')
    file.readings.set(key, { time, usage: last, balance: running.total })
  }

  // Keep one whole reading per Claude reply, including when a later file
  // contains a more complete copy. A stream belongs to its first dated day.
  function merge(old, next) {
    if (!old) return next
    const a = old.usage
    const b = next.usage
    // A Codex balance is final, not a stream. A conflicting refresh cannot
    // increase a previously reported call at the same session balance.
    if (file.app === 'codex' && a.total !== b.total) {
      file.partial = true
      return old.time <= next.time ? old : next
    }
    const better = b.total > a.total || (b.total === a.total && a.incomplete && !b.incomplete)
    if (!better && Math.floor(old.time / 86400000) <= Math.floor(next.time / 86400000)) return old
    return { time: Math.min(old.time, next.time), usage: better ? b : a }
  }
  function claude(message, raw) {
    if (!record(message) || (message.role != null && message.role !== 'assistant')) throw Error()
    if (message.id == null || message.usage == null) {
      file.partial = true
      return
    }
    const key = 'm:' + identifier(message.id)
    const usage = claudeReading(message.usage)
    const time = timestamp(raw)
    if (time === null) return
    file.readings.set(key, merge(file.readings.get(key), { time, usage }))
  }

  function line(text) {
    if (!file || file.rejected || result) return false
    if (typeof text !== 'string') return reject()
    if (text.length > 8 * 1024 * 1024) return reject(true)
    try {
      text = text.trim()
      if (!text) return true
      const row = JSON.parse(text)
      if (!record(row)) return reject()
      if (row.type === 'session_meta') {
        if (!record(row.payload)) return reject()
        identify('codex', row.payload.id)
      } else if (row.type === 'event_msg' && row.payload?.type === 'token_count') {
        identify('codex')
        codex(row.payload.info, row.timestamp)
      } else if (row.type === 'assistant') {
        identify('claude', row.sessionId)
        claude(row.message, row.timestamp)
      }
      return file.readings.size > 100000 ? reject(true) : true
    } catch {
      return reject()
    }
  }

  function inYear(call) {
    return call && call.time >= start && call.time < stop ? call.usage.total : 0
  }

  function commit() {
    const index = file.app === 'codex' && file.id ? sessions.get(file.id) || new Map() : null
    const changes = []
    let size = calls.size
    let links = balances
    let sum = total
    let added = false
    let repeated = false
    // Verify all sums and capacity before mutating either index. Even a
    // rejected last line must not poison a clean copy selected afterwards.
    for (const [key, reading] of file.readings) {
      const prior = index?.get(reading.balance)
      const canonical = prior || key
      const old = calls.get(canonical)
      const next = merge(old, reading)
      if (!old) size++
      if (index && !prior) links++
      if (size > maxCalls || links > maxCalls) {
        limited = true
        return 'skipped'
      }
      if (inYear(reading)) repeated = true
      if (old !== next && (inYear(old) || inYear(next))) {
        sum = amount(sum - inYear(old) + inYear(next))
        added = true
        if (next.usage.incomplete) file.partial = true
      }
      changes.push([canonical, next, reading.balance])
    }
    for (const [key, reading, balance] of changes) {
      calls.set(key, reading)
      if (index) index.set(balance, key)
    }
    if (index?.size) sessions.set(file.id, index)
    total = sum
    balances = links
    if (!added) return repeated ? 'duplicate' : 'skipped'
    return file.partial ? 'partial' : 'accepted'
  }

  function end(commitFile = true) {
    if (!file || result) return
    let status = 'skipped'
    try {
      if (commitFile === true && !file.rejected) status = commit()
    } catch {}
    files[status]++
    file = undefined
    return status
  }

  function empty() {
    return { input: 0, read: 0, write: 0, output: 0, other: 0, total: 0, count: 0 }
  }
  function add(bucket, usage) {
    for (const field of fields) bucket[field] += usage[field]
    bucket.count++
  }
  function finish() {
    if (result) return result
    if (file) end(false)
    const days = {}
    const apps = { codex: empty(), claude: empty() }
    for (const [key, reading] of calls) {
      if (!inYear(reading)) continue
      const date = new Date(reading.time).toISOString().slice(0, 10)
      add((days[date] ??= empty()), reading.usage)
      add(key[0] === 'c' ? apps.codex : apps.claude, reading.usage)
    }
    calls.clear()
    sessions.clear()
    const ordered = Object.fromEntries(
      Object.keys(days)
        .sort()
        .map((day) => [day, days[day]]),
    )
    result = { year, days: ordered, apps, files, limited }
    return result
  }

  return { begin, line, end, finish }
}
