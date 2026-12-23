import assert from 'node:assert/strict'
import { test } from 'node:test'
import { courseKeys, hasProgress } from './courseReset.js'

test('only the work of that one course is cleared from the browser', () => {
  const mine = ['skillforge.projectcode.python.basics', 'skillforge.projectcode.python.basics.folders', 'skillforge.notebook.python.x',
    'skillforge.scroll.python/basics/strings', 'skillforge.lab./learn/python/basics/strings.Try it']
  const others = ['skillforge.projectcode.python-extra.basics', 'skillforge.playground.python', 'skillforge.scroll.sql-postgres/a/b',
    'skillforge.lab./learn/git-cicd/a/b.Lab', 'skillforge.sqlChallenge.123', 'skillforge.signedIn', 'theme']
  assert.deepEqual(courseKeys([...others, ...mine], 'python'), mine)
  assert.deepEqual(courseKeys(others, 'sql-postgres'), ['skillforge.scroll.sql-postgres/a/b', 'skillforge.sqlChallenge.123'])
})

test('a failed first quiz counts as progress, an untouched course does not', () => {
  const fresh = { xp: 0, problems_solved: 0, placement: { taken: false }, exam: { attempts: 0 }, modules: [{ project: { attempts: 0 }, test: null, sections: [{ attempts: 0 }] }] }
  assert.equal(hasProgress(fresh), false)
  assert.equal(hasProgress({ ...fresh, modules: [{ ...fresh.modules[0], sections: [{ attempts: 1 }] }] }), true)
})
