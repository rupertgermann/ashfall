import {
  AVALANCHE_DELAY, AVALANCHE_DURATION, BOMB_DELAY, BOMB_DURATION, CRACK_DELAY, HALF_WIDTH, LENGTH,
  TREE_DELAY, VENT_DELAY, VENT_DURATION, center, hazardX, route,
  type Controls, type Danger, type Emit, type Hazard, type Rider,
} from './world.ts'

// A hazard warns for `delay` seconds, then hurts for `duration`. It starts hurting `slack`
// seconds before the rider would arrive. Jumping higher than `clear` metres avoids it.
const rules: Record<Danger, { delay: number, duration: number, slack: number, clear: number }> = {
  lava: { delay: 0, duration: Infinity, slack: 0, clear: .3 },
  vent: { delay: VENT_DELAY, duration: VENT_DURATION, slack: .4, clear: Infinity },
  bomb: { delay: BOMB_DELAY, duration: BOMB_DURATION, slack: .25, clear: Infinity },
  tree: { delay: TREE_DELAY, duration: Infinity, slack: .5, clear: .9 },
  crack: { delay: CRACK_DELAY, duration: Infinity, slack: .5, clear: .3 },
  avalanche: { delay: AVALANCHE_DELAY, duration: AVALANCHE_DURATION, slack: .8, clear: Infinity },
  skier: { delay: 0, duration: Infinity, slack: 1.1, clear: 1.5 },
}
// Turns per second while steering in the air after a ramp. Holding on all the way down
// overshoots the second turn, so the rider has to let go in time.
const SPIN = 1.65

export function createPlayer(): Rider {
  return {
    x: center(0), s: 0, speed: 21, vx: 0, air: 0, vy: 0, lean: 0,
    tuck: 0, ash: 55, invulnerable: 0, time: 0,
    hits: 0, lastHit: null, saved: 0, spin: null, mode: 'title',
  }
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

function active(h: Hazard, kind: Danger, distance: number, speed: number, dt: number, emit: Emit) {
  if (kind === 'lava') return true
  const { delay, duration, slack } = rules[kind]
  if (h.age < 0) {
    if (distance <= speed * (delay + slack)) {
      h.age = 0
      emit('warn', h)
    }
    return false
  }
  const previous = h.age
  h.age += dt
  if (kind === 'skier') {
    // Flee down the trail for 30 m, the stretch the course keeps clear.
    if (h.age < 2.5) {
      const lane = h.x - center(h.s)
      h.s += 12 * dt
      h.x = center(h.s) + lane
    }
  } else if (previous < delay && h.age >= delay) emit(kind, h)
  return h.age >= delay && h.age < delay + duration
}

// A clean landing pushes the ash back, more for each full turn. Landing sideways costs speed.
function landTrick(r: Rider, emit: Emit) {
  const spun = Math.abs(r.spin!), turns = Math.round(spun)
  if (Math.abs(spun - turns) < .2) {
    r.ash = Math.min(80, r.ash + 4 + 8 * turns)
    emit('trick')
  } else {
    r.speed = Math.min(r.speed, 15)
    emit('bail')
  }
  r.spin = null
}

export function step(r: Rider, hazards: Hazard[], c: Controls, dt: number, emit: Emit): void {
  if (r.mode !== 'riding' || dt <= 0) return
  r.time += dt
  r.invulnerable = Math.max(0, r.invulnerable - dt)

  const offset = r.x - center(r.s)
  const bank = Math.max(0, Math.abs(offset) - 10.5)
  const steer = clamp(c.steer, -1, 1)
  r.tuck += (Number(c.tuck && !c.brake) - r.tuck) * (1 - Math.exp(-7 * dt))
  r.lean += (steer - r.lean) * (1 - Math.exp(-10 * dt))
  const cruise = c.brake ? 17 : 26 + 8 * r.tuck - 1.4 * Math.abs(r.lean)
  const target = Math.max(14, cruise - 7 * bank)
  r.speed += clamp(target - r.speed, -16 * dt, 9 * dt)

  // Keep the board aligned with bends when coasting. vx includes that motion for the tracks.
  const before = r.s
  r.s = Math.min(LENGTH, r.s + r.speed * dt)
  const mid = center(r.s)
  const drift = (mid - center(before)) / dt
  const turn = steer * (14 - 2 * r.tuck) * Math.min(1, r.speed / 18)
  // An edge can change direction abruptly. In flight, carry takeoff momentum.
  const change = drift + turn - r.vx
  const vx = r.vx + (r.air > 0 ? clamp(change, -8 * dt, 8 * dt) : change * (1 - Math.exp(-14 * dt)))
  const x = mid + clamp(r.x + vx * dt - mid, -HALF_WIDTH + .5, HALF_WIDTH - .5)
  r.vx = (x - r.x) / dt
  r.x = x

  if (c.jump && r.air === 0) {
    r.vy = 8.5
    emit('jump')
  }
  if (r.air > 0 || r.vy > 0) {
    // Let go of the steering to line the board up with the nearest full turn.
    if (r.spin !== null) {
      r.spin += steer ? steer * SPIN * dt : clamp(Math.round(r.spin) - r.spin, -SPIN * dt, SPIN * dt)
    }
    r.vy -= 17 * dt
    r.air = Math.max(0, r.air + r.vy * dt)
    if (r.air === 0) {
      r.vy = 0
      emit('land')
      if (r.spin !== null) landTrick(r, emit)
    }
  }

  // Keep the opening forgiving and scale the final acceleration with the descent.
  const opening = Math.min(1, r.s / 440)
  const chute = clamp((r.s / LENGTH - .6) / .25, 0, 1)
  const chase = 23.2 + (1.4 + 1.8 * route.difficulty) * opening + 2.4 * chute
  // Riding fast builds a lead of up to 60 m. Tricks push the ash further back for a while.
  const gain = Math.min(3.2, r.speed - chase) * dt
  r.ash = gain < 0 ? r.ash + gain : r.ash > 60 ? Math.max(60, r.ash - dt) : Math.min(60, r.ash + gain)
  for (const h of hazards) {
    if (h.kind === 'ramp') {
      if (r.air === 0 && Math.abs(h.s - r.s) < h.rs && Math.abs(r.x - h.x) < h.rx) {
        // Lift off at the foot. The flight path follows the face of the ramp.
        r.vy = 12
        r.air = .01
        r.spin = 0
        emit('ramp', h)
      }
      continue
    }
    if (h.kind === 'stranded') {
      if (!h.hit && r.air < 1.5 && Math.hypot((r.x - h.x) / h.rx, (r.s - h.s) / h.rs) < 1) {
        h.hit = true
        r.saved++
        emit('saved', h)
      }
      continue
    }
    const harmful = active(h, h.kind, h.s - r.s, r.speed, dt, emit)
    const distance = h.s - r.s
    if (!harmful || h.hit || r.invulnerable > 0) continue
    if (Math.abs(distance) > h.rs + .45) continue
    const dx = Math.abs(r.x - hazardX(h))
    const cleared = r.air > rules[h.kind].clear
    if (cleared || (dx / (h.rx + .32)) ** 2 + (distance / (h.rs + .45)) ** 2 > 1) {
      if (before < h.s && distance <= 0 && dx < h.rx + 1.7) emit('near', h)
      continue
    }
    h.hit = true
    r.hits++
    r.lastHit = h.kind
    r.invulnerable = 1.15
    r.speed = 12
    r.ash -= 8
    if (r.air === 0) {
      r.air = .075
      r.vy = h.kind === 'lava' ? 3.65 : 4.65
    }
    emit('hit', h)
  }

  if (r.ash <= 0) {
    r.ash = 0
    r.mode = 'lost'
    emit('lose')
  } else if (r.s >= LENGTH) {
    r.mode = 'won'
    emit('win')
  }
}
