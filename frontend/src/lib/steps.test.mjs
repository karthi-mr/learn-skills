import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parseSteps } from './steps.js'

test('headings start steps, and numbered lines inside a step stay in it', () => {
  assert.deepEqual(parseSteps('## Name it\n1. first\n2. second\n## Use it\nHere.'),
    [{ title: 'Name it', body: '1. first\n2. second\n' }, { title: 'Use it', body: 'Here.\n' }])
})

test('a block of numbered lines has one step per line, with its continuation lines', () => {
  assert.deepEqual(parseSteps('1. **Parse** the URL\n2. Connect\n   over TLS\n10. Render'),
    [{ title: '', body: '**Parse** the URL\n' }, { title: '', body: 'Connect\nover TLS\n' }, { title: '', body: 'Render\n' }])
})

test('every steps block in the courses shows at least two steps', () => {
  const topics = new URL('../../../backend/content/topics/', import.meta.url)
  let blocks = 0
  for (const topic of readdirSync(topics)) {
    const dir = new URL(`${topic}/modules/`, topics)
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml'))) {
      for (const [, indent, body] of readFileSync(new URL(file, dir), 'utf8').matchAll(/^( *)```steps\n([\s\S]*?)^ *```$/gm)) {
        const text = body.split('\n').map((l) => l.slice(indent.length)).join('\n')
        assert.ok(parseSteps(text).length >= 2, `${topic}/${file}: ${text.slice(0, 80)}`)
        blocks++
      }
    }
  }
  assert.ok(blocks > 50)
})
