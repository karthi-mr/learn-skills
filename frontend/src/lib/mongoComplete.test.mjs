import test from 'node:test'
import assert from 'node:assert/strict'
import { mongoComplete } from './mongoComplete.js'

const labels = (text) => mongoComplete(text)?.options.map((o) => o.label) || []

test('methods fit what stands before the dot', () => {
  assert.ok(labels('db.books.').includes('insertOne') && !labels('db.books.').includes('sort'))
  assert.ok(labels('db.books.find({}).').includes('sort') && !labels('db.books.find({}).').includes('insertOne'))
  assert.ok(labels('db.').includes('createCollection'))
  assert.equal(labels('db.books.insertOne({})\ndb.')[0], 'books')              // collections you already used
  assert.equal(mongoComplete('Math.'), null)
})

test('operators and shell commands', () => {
  const r = mongoComplete('db.books.find({ year: { $g')
  assert.equal(r.from, 'db.books.find({ year: { '.length)
  assert.ok(r.options.some((o) => o.label === '$gte'))
  assert.ok(labels('sh').includes('show collections') && !labels('x = sh').includes('show collections'))
  assert.equal(mongoComplete('x = '), null)
})
