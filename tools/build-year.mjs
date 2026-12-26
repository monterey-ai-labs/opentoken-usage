// Bundle the offline page. Keep the parser and display code readable.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Script } from 'node:vm'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n?/g, '\n')
const template = read('./year-page.html')
const icon = Buffer.from(read('../public/assets/opentoken-favicon.svg')).toString('base64')
const js = [
  "'use strict';",
  ...['usage', 'files', 'card', 'sky'].map((key) =>
    read('../src/year-' + key + '.mjs').replace(/^export (?=(?:async )?function )/gm, ''),
  ),
  read('./year-poster.js'),
  read('./year-sky.js'),
  read('./year-city.js'),
  read('./year-client.js'),
].join('\n')
if (/<\/?script|<!--|-->/i.test(js)) throw Error('Unexpected tag in source')
let html = template
  .replaceAll('__ICON__', icon)
  .replace('/* @offline-year-code */', () => js)
  .replace('/* @offline-year-style */', () => read('./year.css'))
for (const tag of ['style', 'script']) {
  const pieces = html.split('<' + tag + '>')
  if (pieces.length !== 2) throw Error('Expected one ' + tag)
  const body = pieces[1].split('</' + tag + '>')[0]
  if (tag === 'script') new Script(body)
  html = html.replace(
    '__' + tag.toUpperCase() + '_HASH__',
    createHash('sha256').update(body).digest('base64'),
  )
}
writeFileSync(new URL('../public/year.html', import.meta.url), html)
console.log('Offline year in tokens · ' + Buffer.byteLength(html) + ' bytes')
