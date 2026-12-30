import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgress } from '../src/progress.ts'

test('a slower replay preserves the furthest unlock and each route’s own record', () => {
  const data = new Map([['ashfall.best', '64']])
  const store = () => ({
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  })
  const first = createProgress(store)
  assert.equal(first.unlocked(), 1)
  assert.deepEqual(first.finish(1, 98), { best: 98, record: true })
  assert.equal(first.unlocked(), 2)
  assert.deepEqual(first.finish(2, 110), { best: 110, record: true })
  const reopened = createProgress(store)
  assert.deepEqual(reopened.finish(1, 101), { best: 98, record: false })
  assert.deepEqual(reopened.finish(2, 103), { best: 103, record: true })
  assert.equal(reopened.unlocked(), 3)
})

test('a file opened without storage can still progress and replay in the same session', () => {
  const progress = createProgress(() => { throw new Error('Storage disabled') })
  progress.finish(1, 96)
  assert.equal(progress.unlocked(), 2)
  assert.deepEqual(progress.finish(1, 100), { best: 96, record: false })
})
