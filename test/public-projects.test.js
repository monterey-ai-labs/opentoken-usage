import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { csv, extract, verify } from '../tools/public-projects.mjs'

const file = (ext) => readFileSync(new URL('../public/project-usage.' + ext, import.meta.url), 'utf8')
const published = JSON.parse(file('json'))
const source = () => ({
  me: null,
  ideas: structuredClone(published.projects)
    .reverse()
    .map(({ id, ...work }) => ({ id, work })),
})

test('the standalone verifier reproduces the published provider totals and CSV', () => {
  assert.deepEqual(verify(published), {
    claude: 1_483_733_850,
    codex: 690_143_128,
    tokens: 2_173_876_978,
    readings: 255,
    gap: 305_588,
  })
  const table = csv(published)
  assert.equal(table, file('csv').replaceAll('\r\n', '\n'))
  assert.equal(table.trim().split('\n').length, 22)
  assert.ok(table.startsWith('id,claude,codex,tokens\nstudio,1147799633,139799906,1287599539\n'))
  const command = fileURLToPath(new URL('../tools/public-projects.mjs', import.meta.url))
  const report = execFileSync(process.execPath, [command, 'verify'], { encoding: 'utf8' })
  assert.match(report, /21 projects.*255 cumulative readings/)
  assert.match(report, /2173876978 tokens/)
  assert.match(report, /Detroit.*305588/)
})

test('only the selected anonymous project fields survive extraction, regardless of order', () => {
  const feed = source()
  feed.ideas.unshift({ id: 'not-approved', work: { tokens: 10 }, name: 'private' })
  feed.ideas[1].name = 'private'
  feed.ideas[1].work.agents = { name: 'private' }
  feed.jobs = [{ brief: 'private', code: 'private' }]
  assert.deepEqual(extract(feed), published)
  for (const me of [{ id: 'private' }, undefined, false]) assert.throws(() => extract({ ...feed, me }))
  for (const edit of [
    (ideas) => ideas.pop(),
    (ideas) => ideas.push(ideas[0]),
    (ideas) => {
      ideas[1].id = ideas[0].id
    },
    (ideas) => {
      ideas[0].work.tokens++
    },
    (ideas) => {
      ideas[0].work.history[0].push('private')
    },
  ]) {
    const sample = source()
    edit(sample.ideas)
    assert.throws(() => extract(sample))
  }
})

test('sparse readings stay intact, including the Detroit shortfall', () => {
  const { projects } = extract(source())
  const detroit = projects.find((p) => p.id === 'detroit')
  assert.equal(detroit.tokens, 70_436_323)
  assert.equal(detroit.history.at(-1)[1], 70_130_735)
  assert.ok(detroit.history.some(([time], i, rows) => i && time - rows[i - 1][0] > 900000))
  detroit.history.at(-1)[1] = detroit.tokens
  assert.throws(() => verify({ ...published, projects }), /history gap/)
})

test('fail closed on unexpected fields, invalid numbers, dates, history or order', () => {
  for (const edit of [
    (s) => {
      s.origin = 'other'
    },
    (s) => {
      s.projects[0].private = true
    },
    (s) => {
      s.projects[0].id = '=invalid'
    },
    (s) => {
      s.projects[0].claude = '1'
    },
    (s) => {
      s.projects[0].codex = -1
    },
    (s) => {
      s.projects[0].tokens = Number.MAX_SAFE_INTEGER + 1
    },
    (s) => {
      s.projects[0].history = []
    },
    (s) => {
      s.projects[0].history[1][0] = s.projects[0].history[0][0]
    },
    (s) => {
      s.projects[0].history[1][1] = s.projects[0].history[0][1]
    },
    (s) => {
      s.projects[0].history.at(-1)[0] = Date.parse('2026-12-27')
    },
    (s) => s.projects.reverse(),
  ]) {
    const snapshot = structuredClone(published)
    edit(snapshot)
    assert.throws(() => csv(snapshot))
  }
})
