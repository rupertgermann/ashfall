import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlayer, step } from '../src/physics.ts'
import { createTrack, TRACK_ROWS, TRACK_STEP } from '../src/track.ts'
import type { Controls, Frame } from '../src/world.ts'

function row(track: ReturnType<typeof createTrack>, s: number) {
  const i = Math.round(s / TRACK_STEP) % TRACK_ROWS * 4
  const [x, width, depth] = track.texture.image.data!.slice(i, i + 3)
  return { x, width, depth }
}

// Record a ride and where the board really was at each row.
function ride(input: (s: number) => Partial<Controls>, until: number) {
  const track = createTrack(), rider = createPlayer(), path: { s: number, x: number, air: number }[] = []
  rider.mode = 'riding'
  const frame = { rider, runId: 0, dt: 1 / 60 } as Frame
  track.update(frame)
  while (rider.s < until) {
    for (let i = 0; i < 2; i++) {
      step(rider, [], { steer: 0, tuck: false, brake: false, jump: false, ...input(rider.s) }, 1 / 120, () => {})
      path.push({ s: rider.s, x: rider.x, air: rider.air })
    }
    track.update(frame)
  }
  return { track, frame, path }
}

test('the track follows the board through carves after the rows have wrapped around', () => {
  const { track, path } = ride(s => ({ steer: Math.sin(s * .1) }), 300)
  for (let s = 180; s < 299; s += TRACK_STEP) {
    const i = path.findIndex(p => p.s >= s), a = path[i - 1], b = path[i]
    const board = a.x + (b.x - a.x) * (s - a.s) / (b.s - a.s)
    const { x, depth } = row(track, s)
    assert.ok(Math.abs(x - board) < .01, `at ${s} m the track is ${x - board} m off`)
    assert.equal(depth, 1)
  }
})

test('a jump leaves a gap in the track', () => {
  const { track, path } = ride(s => ({ jump: s > 60 && s < 61 }), 110)
  const flight = path.filter(p => p.air > 0)
  const takeoff = flight[0].s, landing = flight.at(-1)!.s
  assert.ok(landing - takeoff > 5)
  assert.equal(row(track, takeoff - 1).depth, 1)
  assert.equal(row(track, (takeoff + landing) / 2).depth, 0)
  assert.equal(row(track, landing + 1).depth, 1)
})

test('a new run starts on untouched snow', () => {
  const { track, frame } = ride(() => ({}), 60)
  assert.ok(row(track, 50).depth)
  Object.assign(frame.rider, createPlayer())
  frame.runId++
  track.update(frame)
  for (let s = 0; s < 120; s += TRACK_STEP) assert.equal(row(track, s).depth, 0)
})
