// One caller-selected session, one decoded JSONL line at a time. The caller
// handles I/O. Only fixed labels and integer counts leave this module.
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const fields = ['input', 'read', 'write', 'output', 'other', 'total']

function amount(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error()
  return n
}

function identifier(id) {
  if (typeof id !== 'string' || id.length > 256 || !id.trim()) throw Error()
  return id
}

// Codex input already includes cache hits. Reasoning is part of output.
// An absent breakdown leaves the corresponding reported tokens unclassified.
function codexReading(u) {
  if (u == null) return null
  if (!record(u)) throw Error()
  const {
    input_tokens: all,
    cached_input_tokens: cached,
    output_tokens: out,
    reasoning_output_tokens: reasoning,
    total_tokens: total,
  } = u
  for (const n of [all, cached, out, reasoning, total]) if (n != null) amount(n)
  if ((all != null && cached > all) || (out != null && reasoning > out)) throw Error()
  if (total == null) return null
  if (all != null && out != null && all + out !== total) throw Error()
  if ((all ?? cached ?? 0) + (out ?? reasoning ?? 0) > total) throw Error()
  const input = all != null && cached != null ? all - cached : 0
  const read = cached ?? 0
  const output = out ?? 0
  return {
    input,
    read,
    write: 0,
    output,
    other: total - input - read - output,
    total,
    incomplete: all == null || cached == null || out == null,
  }
}

// Claude's input, cache reads and cache writes are disjoint. Nested cache
// durations and other per-feature details are already part of these numbers.
function claudeReading(u) {
  if (!record(u)) throw Error()
  const parts = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens, u.output_tokens]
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

export function sessionUsage() {
  const replies = new Map()
  const sums = { input: 0, read: 0, write: 0, output: 0, other: 0, total: 0 }
  let source, session, result
  let seen = false,
    partial = false,
    previous = 0,
    count = 0

  function fail(status) {
    result = Object.freeze({ status })
    replies.clear()
    session = undefined
    return false
  }

  function identify(app, id) {
    if (source && source !== app) return fail('mixed')
    source = app
    if (id != null) {
      const next = identifier(id)
      if (session && session !== next) return fail('mixed')
      session = next
    }
    return true
  }

  function add(reading) {
    for (const key of fields) sums[key] = amount(sums[key] + reading[key])
    count++
  }

  function codex(info) {
    // A token_count with null info can be a rate-limit update only.
    if (info === null) return
    if (info !== undefined && !record(info)) throw Error()
    const running = codexReading(info?.total_token_usage)
    const last = codexReading(info?.last_token_usage)
    if (running && last && last.total > running.total) throw Error()
    if (running?.total === previous) return
    if (!running || !last?.total || running.total < previous) {
      partial = true
      return
    }
    // Never charge the running balance itself. A fork can start with its
    // parent's usage, and repeated reports can include the same last call.
    const delta = running.total - previous
    if (last.total > delta) throw Error()
    if (last.total < delta || last.incomplete) partial = true
    previous = running.total
    add(last)
  }

  function claude(message) {
    if (!record(message) || (message.role != null && message.role !== 'assistant')) throw Error()
    if (message.id == null || message.usage == null) {
      partial = true
      return
    }
    const id = identifier(message.id)
    const next = claudeReading(message.usage)
    const old = replies.get(id)
    if (!old && replies.size >= 100000) return fail('limit')
    // A streamed reply can span many lines. Keep one whole snapshot, never
    // independent per-field maxima, which can exceed every reported total.
    if (!old || next.total > old.total || (next.total === old.total && old.incomplete))
      replies.set(id, next)
  }

  function line(text) {
    if (result) return false
    if (typeof text !== 'string') return fail('invalid')
    if (text.length > 8 * 1024 * 1024) return fail('limit')
    try {
      text = text.trim()
      if (!text) return true
      seen = true
      const row = JSON.parse(text)
      if (!record(row)) return fail('invalid')
      if (row.type === 'session_meta') {
        if (!record(row.payload)) return fail('invalid')
        return identify('codex', row.payload.id)
      }
      if (row.type === 'event_msg' && row.payload?.type === 'token_count') {
        if (identify('codex')) codex(row.payload.info)
      } else if (row.type === 'assistant') {
        if (identify('claude', row.sessionId)) claude(row.message)
      }
      return !result
    } catch {
      // Parse errors can include private snippets. Never return the error.
      return fail('invalid')
    }
  }

  function finish() {
    if (result) return result
    try {
      for (const reading of replies.values()) {
        if (reading.incomplete) partial = true
        if (reading.total) add(reading)
      }
      if (!count) fail(seen && !source ? 'unsupported' : 'empty')
      else result = Object.freeze({ status: partial ? 'partial' : 'ok', source, count, ...sums })
    } catch {
      fail('invalid')
    }
    replies.clear()
    session = undefined
    return result
  }

  return { line, finish }
}
