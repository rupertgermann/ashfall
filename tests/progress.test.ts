import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgress, runId } from '../src/progress.ts'
import { describeDaily } from '../src/world.ts'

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
  assert.deepEqual(reopened.records(1), { best: 95, mostSaved: 5 })
  assert.deepEqual(reopened.records(2), { best: 103, mostSaved: 0 })
})

test('a file opened without storage can still progress and replay in the same session', () => {
  const progress = createProgress(() => { throw new Error('Storage disabled') })
  progress.finish(1, 96, 2)
  assert.equal(progress.unlocked(), 2)
  assert.deepEqual(progress.finish(1, 100, 1), { best: 96, record: false, savedRecord: false, mostSaved: 2 })
})

test('a daily route keeps its own records and unlocks nothing', () => {
  const progress = createProgress(() => { throw new Error('Storage disabled') })
  const [first, second] = [20819, 20820].map(day => runId(describeDaily(day)))
  progress.finish(first, 90, 3)
  assert.deepEqual(progress.records(first), { best: 90, mostSaved: 3 })
  assert.deepEqual(progress.records(second), { best: 0, mostSaved: 0 })
  assert.deepEqual(progress.records(describeDaily(20819).level), { best: 0, mostSaved: 0 })
  assert.equal(progress.unlocked(), 1)
})
