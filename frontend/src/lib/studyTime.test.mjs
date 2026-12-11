import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HOURS, clampHours, finishAt, fmtDuration } from './studyTime.js'

test('the slider runs from 5 to 50 hours a week', () => {
  assert.deepEqual([HOURS.min, HOURS.max], [5, 50])
  assert.equal(clampHours('12'), 12)
  assert.equal(clampHours(2), 5)
  assert.equal(clampHours(80), 50)
  assert.equal(clampHours(null), HOURS.default)
  assert.equal(clampHours('abc'), HOURS.default)
})

test('durations read naturally', () => {
  assert.equal(fmtDuration(45), '45 min')
  assert.equal(fmtDuration(60), '1 h')
  assert.equal(fmtDuration(95), '1 h 35 min')
  assert.equal(fmtDuration(-3), '0 min')
})

test('remaining time becomes days, a span and a finish date', () => {
  const from = new Date(2026, 0, 1)
  const slow = finishAt(40 * 60, 5, from)          // 40 h at 5 h/week = 8 weeks
  assert.equal(slow.days, 56)
  assert.equal(slow.span, '8 weeks')
  assert.equal(slow.date.toDateString(), new Date(2026, 1, 26).toDateString())
  const fast = finishAt(40 * 60, 50, from)         // 40 h at 50 h/week = under a week
  assert.equal(fast.days, 6)
  assert.equal(fast.span, '6 days')
  assert.equal(finishAt(300 * 60, 5, from).span, '14 months')
  assert.equal(finishAt(10, 50, from).days, 1)     // never less than a day
})
