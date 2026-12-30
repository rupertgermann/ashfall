import {
  BOMB_DELAY, BOMB_DURATION, HALF_WIDTH, LENGTH, VENT_DELAY, VENT_DURATION, center, route,
  type Controls, type Emit, type Hazard, type Rider,
} from './world.ts'

export function createPlayer(): Rider {
  return {
    x: center(0), s: 0, speed: 21, vx: 0, air: 0, vy: 0, lean: 0,
    tuck: 0, ash: 55, invulnerable: 0, time: 0,
    hits: 0, lastHit: null, mode: 'title',
  }
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

function active(h: Hazard, distance: number, speed: number, dt: number, emit: Emit) {
  if (h.kind === 'lava') return true
  const vent = h.kind === 'vent'
  const delay = vent ? VENT_DELAY : BOMB_DELAY
  if (h.age < 0) {
    if (distance <= speed * (delay + (vent ? .4 : .25))) h.age = 0
    return false
  }
  const previous = h.age
  h.age += dt
  if (previous < delay && h.age >= delay) emit(h.kind, h)
  return h.age >= delay && h.age < delay + (vent ? VENT_DURATION : BOMB_DURATION)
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
    r.vy -= 17 * dt
    r.air = Math.max(0, r.air + r.vy * dt)
    if (r.air === 0) {
      r.vy = 0
      emit('land')
    }
  }

  // Keep the opening forgiving and scale the final acceleration with the descent.
  const opening = Math.min(1, r.s / 440)
  const chute = clamp((r.s / LENGTH - .6) / .25, 0, 1)
  const chase = 23.2 + (1.4 + 1.8 * route.difficulty) * opening + 2.4 * chute
  r.ash = Math.min(60, r.ash + Math.min(3.2, r.speed - chase) * dt)
  for (const h of hazards) {
    const distance = h.s - r.s
    if (!active(h, distance, r.speed, dt, emit) || h.hit || r.invulnerable > 0) continue
    if (Math.abs(distance) > h.rs + .45) continue
    const dx = Math.abs(r.x - h.x)
    const cleared = h.kind === 'lava' && r.air > .3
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
