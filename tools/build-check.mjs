// Assemble the auditable, standalone download. The browser parses HTML
// before JavaScript, so do not allow the parser to start/end a script tag.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Script } from 'node:vm'

const load = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n?/g, '\n')
const template = load('./check-usage.html')
const parser = load('../src/check-usage.mjs')
const marker = '/* @inline-session-usage */'
if (
  /<\/?script|<!--|-->/i.test(parser) ||
  template.split(marker).length !== 2 ||
  parser.split('export function sessionUsage()').length !== 2
)
  throw Error('Unexpected token reader source')
let html = template.replace(marker, () =>
  parser.trim().replace('export function sessionUsage()', 'function sessionUsage()'),
)
const links = load('../src/usage-link.mjs')
const pair = [
  links.replace('export function usageLink()', 'function usageLink()'),
  load('./check-pair.js'),
].join('\n')
const css = load('./check-pair.css')
if (
  /<\/?script|<!--|-->/i.test(pair) ||
  /<\/?style|<!--|-->/i.test(css) ||
  links.split('export function usageLink()').length !== 2 ||
  template.split('/* @check-pair-code */').length !== 2 ||
  template.split('/* @check-pair-css */').length !== 2
)
  throw Error('Unexpected session comparison source')
html = html.replace('/* @check-pair-code */', () => pair).replace('/* @check-pair-css */', () => css)
for (const tag of ['style', 'script']) {
  const blocks = html.split('<' + tag + '>')
  if (blocks.length !== 2) throw Error('Expected one inline ' + tag)
  const body = blocks[1].split('</' + tag + '>')[0]
  if (tag === 'script') new Script(body) // syntax only, no execution
  const hash = createHash('sha256').update(body).digest('base64')
  html = html.replace('__' + tag.toUpperCase() + '_HASH__', hash)
}
writeFileSync(new URL('../public/check.html', import.meta.url), html)
