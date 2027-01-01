import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgress } from '../src/progress.ts'

test('a replay preserves the furthest unlock and each route’s own time and rescue records', () => {
  const data = new Map([['ashfall.best', '64']])
  const store = () => ({
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  })
  const first = createProgress(store)
  assert.equal(first.unlocked(), 1)
  assert.deepEqual(first.finish(1, 98, 4), { best: 98, record: true, savedRecord: true, mostSaved: 4 })
  assert.equal(first.unlocked(), 2)
  assert.deepEqual(first.finish(2, 110, 0), { best: 110, record: true, savedRecord: false, mostSaved: 0 })
  const reopened = createProgress(store)
  assert.deepEqual(reopened.finish(1, 101, 5), { best: 98, record: false, savedRecord: true, mostSaved: 5 })
  assert.deepEqual(reopened.finish(1, 95, 3), { best: 95, record: true, savedRecord: false, mostSaved: 5 })
  assert.deepEqual(reopened.finish(2, 103, 0), { best: 103, record: true, savedRecord: false, mostSaved: 0 })
  assert.equal(reopened.unlocked(), 3)
  assert.equal(reopened.mostSaved(1), 5)
  assert.equal(reopened.mostSaved(2), 0)
})

test('a file opened without storage can still progress and replay in the same session', () => {
  const progress = createProgress(() => { throw new Error('Storage disabled') })
  progress.finish(1, 96, 2)
  assert.equal(progress.unlocked(), 2)
  assert.deepEqual(progress.finish(1, 100, 1), { best: 96, record: false, savedRecord: false, mostSaved: 2 })
})
