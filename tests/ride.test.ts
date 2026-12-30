import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { createCourse } from '../src/course.ts'
import { createPlayer, step } from '../src/physics.ts'
import { BOMB_DELAY, BOMB_DURATION, VENT_DELAY, VENT_DURATION, LENGTH, center, selectLevel } from '../src/world.ts'
import type { Controls, EventName, Hazard, Rider } from '../src/world.ts'

afterEach(() => { selectLevel(1) })

const idle: Controls = { steer: 0, tuck: false, brake: false, jump: false }

function ride(hazards: Hazard[], input = (_r: Rider) => idle, seconds = 240) {
  const r = createPlayer()
  r.mode = 'riding'
  const events: EventName[] = []
  for (let i = 0; i < seconds * 120 && r.mode === 'riding'; i++) {
    step(r, hazards, input(r), 1 / 120, event => events.push(event))
  }
  return { r, events }
}

test('the ash catches a rider who gives no input', () => {
  const { r, events } = ride(createCourse())
  assert.equal(r.mode, 'lost')
  assert.ok(r.s < LENGTH)
  assert.equal(events.at(-1), 'lose')
})

test('steering moves the rider in the requested direction relative to the trail', () => {
  for (const steer of [-1, 1]) {
    const { r } = ride([], () => ({ ...idle, steer }), .5)
    assert.ok(steer * (r.x - center(r.s)) > 1)
    assert.ok(steer * r.lean > 0)
  }
})

test('a jump carries lateral momentum and allows only small corrections in flight', () => {
  const leap = (direction: number) => ride([], r => ({
    ...idle, jump: r.time === 0, steer: r.air > 0 ? direction : 0,
  }), .9).r
  const left = leap(-1), right = leap(1)
  assert.ok(right.air > 0 && left.air > 0)
  assert.ok(right.x - left.x > 2 && right.x - left.x < 7)
  const { r } = ride([], r => ({
    ...idle, steer: r.time < .55 ? 1 : -1, jump: r.time > .48 && r.time < .5,
  }), .91)
  assert.ok(r.air > 0 && r.vx > 0)
})

test('tucking restores a lead after a stumble while braking lets the ash close in', () => {
  const recover = (tuck: boolean) => ride([obstacle('lava', 7)], () => ({ ...idle, tuck, brake: !tuck }), 4).r
  const fast = recover(true), slow = recover(false)
  assert.equal(fast.hits, 1)
  assert.equal(slow.hits, 1)
  assert.ok(fast.speed > slow.speed && fast.ash > slow.ash + 15)
})

function obstacle(kind: Hazard['kind'], s: number, age = -1): Hazard {
  return { kind, id: 1, s, x: center(s), rx: 3, rs: 2, hit: false, age }
}

test('jumping clears a lava pool that otherwise hits once', () => {
  const pool = obstacle('lava', 10)
  const grounded = ride([{ ...pool }], undefined, 2)
  assert.equal(grounded.r.hits, 1)
  assert.equal(grounded.events.filter(e => e === 'hit').length, 1)
  assert.ok(grounded.events.includes('land'))
  assert.equal(grounded.r.air, 0)
  const jumping = ride([pool], r => ({ ...idle, jump: r.time === 0 }), 2)
  assert.equal(jumping.r.hits, 0)
  assert.equal(jumping.r.air, 0)
  assert.deepEqual(jumping.events.filter(e => e !== 'near'), ['jump', 'land'])
})

for (const [kind, delay, duration] of [
  ['vent', VENT_DELAY, VENT_DURATION], ['bomb', BOMB_DELAY, BOMB_DURATION],
] as const) {
  test(`${kind} only hurts during its active window`, () => {
    for (const [age, hits] of [[delay / 2, 0], [delay + duration / 2, 1], [delay + duration + .1, 0]]) {
      const { r } = ride([obstacle(kind, 0, age)], undefined, .1)
      assert.equal(r.hits, hits, `age ${age}`)
    }
  })
}

test('courses grow to 5 km and keep changing after that', () => {
  for (let level = 1; level <= 12; level++) {
    selectLevel(level)
    assert.equal(LENGTH, Math.min(2500 + (level - 1) * 250, 5000))
  }
  const layout = () => createCourse().map(h => [h.kind, h.s, Math.round(h.x - center(h.s))])
  const first = layout()
  selectLevel(13)
  assert.notDeepEqual(layout(), first)
})

test('retrying a level restores the same route with fresh hazards', () => {
  selectLevel(5)
  const hazards = createCourse()
  const pristine = structuredClone(hazards)
  ride(hazards)
  assert.notDeepEqual(hazards, pristine)
  selectLevel(1)
  selectLevel(5)
  assert.deepEqual(createCourse(), pristine)
})

test('the ash catches a coasting rider sooner as difficulty increases at 5 km', () => {
  const caughtAt = (level: number) => {
    selectLevel(level)
    const { r } = ride([])
    assert.equal(r.mode, 'lost')
    assert.equal(r.ash, 0)
    return r.s
  }
  assert.ok(caughtAt(100) < caughtAt(11))
})

function checkCleanRun(level: number) {
  selectLevel(level)
  const hazards = createCourse()
  const lanes = [0, -6, 6, -9, 9]
  let controls = idle
  let frame = 0
  const { r, events } = ride(hazards, rider => {
    // Hold each keypress for 100 ms instead of correcting on every physics step.
    if (frame++ % 12) return controls
    // Look for a clear line through the next row, preferring the middle of the trail.
    const row = hazards.filter(h => h.s + h.rs + 1 >= rider.s && h.s < rider.s + 24)
    const lane = lanes.find(x => row.every(h => Math.abs(center(h.s) + x - h.x) >= h.rx + 2))
    assert.ok(lane !== undefined, `no clear lane at ${rider.s}m`)
    const error = center(rider.s) + lane - rider.x
    const steer = Math.abs(error) > .7 ? Math.sign(error) : 0
    controls = { ...idle, steer, tuck: level > 1 && !steer && rider.ash < 55 }
    return controls
  })
  assert.equal(r.hits, 0, hazards.filter(h => h.hit).map(h => `${h.kind} at ${h.s}m`).join(', '))
  assert.equal(r.mode, 'won')
  assert.equal(r.s, LENGTH)
  for (const kind of ['vent', 'bomb']) {
    assert.equal(events.filter(e => e === kind).length, hazards.filter(h => h.kind === kind).length)
  }
  assert.equal(events.at(-1), 'win')
}

test('level one can be ridden cleanly with steering alone', () => checkCleanRun(1))

for (const level of [2, 11, 100]) {
  test(`level ${level} can be ridden cleanly by tucking on straights`, () => checkCleanRun(level))
}
