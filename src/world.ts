import type { Scene, PerspectiveCamera } from 'three'

const regions = ['Crater', 'Glacier', 'Sunlit', 'Cinder', 'Aurora']
const trails = ['Ridge', 'Pass', 'Bowl', 'Chute', 'Spine', 'Basin', 'Traverse', 'Gully']

export type Route = { level: number, seed: number, day: number, mood: number, difficulty: number, length: number, name: string }

export function describeLevel(level: number, seed = Math.imul(level, 0x9e3779b1) >>> 0): Route {
  const i = level - 1
  const mood = i % regions.length
  return {
    level, seed, day: 0, mood, difficulty: i / (i + 5),
    length: Math.min(5000, 2500 + 250 * i),
    name: regions[mood] + ' ' + trails[i % trails.length],
  }
}

export const randomSeed = () => Math.random() * 2 ** 32 >>> 0

// Everyone rides the same daily route from midnight to midnight UTC. `day` counts from 1970.
// Levels 2 to 6 visit each region in turn at a difficulty that suits newcomers.
export const today = () => Math.floor(Date.now() / 864e5)
export const describeDaily = (day: number): Route => ({
  ...describeLevel(2 + day % regions.length, Math.imul(day, 0x9e3779b1) >>> 0), day,
})

// Coordinates are metres. All surface samples and the physics step share the
// active descent. Switch it before building the meshes and hazards for a run.
// Every selection makes a new route object, so meshes compare it to know when to rebuild.
export let route = describeLevel(1)
export let LENGTH = route.length
let bend = 0, sweep = 0, roll = 0
export function selectLevel(level: number, seed?: number) { selectRoute(describeLevel(level, seed)) }
export function selectRoute(next: Route) {
  route = next
  LENGTH = route.length
  bend = (route.seed & 255) / 255 * Math.PI * 2
  sweep = (route.seed >>> 8 & 255) / 255 * Math.PI * 2
  roll = (route.seed >>> 16 & 255) / 255 * Math.PI * 2
}

// Downhill distance s increases as world z decreases.
export const HALF_WIDTH = 13
export const SUMMIT = { x: -145, y: 657, z: 1380 } as const
export const CAMERA_FAR = 9400
export const ERUPTION_SCALE = SUMMIT.z / 420
export function center(s: number) {
  // Start every trail on the same launch lip, then fan out across the slope.
  return Math.min(1, Math.abs(s) / 68) * (
    (5.2 + 1.8 * route.difficulty) * Math.sin(s * .024 + bend)
    + 5.4 * Math.sin(s * .009 + sweep) - 2.7 * Math.sin(s * .045 + roll)
  )
}
export function heightAt(x: number, s: number) {
  const d = x - center(s)
  const edge = Math.max(0, Math.abs(d) - 10)
  return -s * .265 + .68 * Math.sin(s * .064) + .43 * Math.sin(s * .027 + .5)
    + .22 * Math.sin(x * .33 + s * .081) + .14 * Math.cos(x * .61 - s * .134)
    + .0016 * d * d + edge * edge * (.027 + .012 * Math.cos(s * .12 + x * .17))
}
export type Mode = 'title' | 'riding' | 'paused' | 'lost' | 'won'
export type Danger = 'lava' | 'vent' | 'bomb' | 'tree' | 'crack' | 'avalanche' | 'skier'
export type Kind = Danger | 'ramp' | 'stranded'
export type Hazard = {
  id: number
  kind: Kind
  x: number // absolute world x
  s: number
  rx: number // x radius of ellipse
  rs: number // downhill radius
  hit: boolean // already struck the rider, or already saved
  age: number // seconds since trigger. -1 until triggered, lava always dangerous
}
export type Controls = { steer: number, tuck: boolean, brake: boolean, jump: boolean }
export type Rider = {
  x: number, s: number, speed: number, vx: number, air: number, vy: number, lean: number,
  tuck: number, ash: number, invulnerable: number, time: number,
  hits: number, lastHit: Danger | null, saved: number, mode: Mode
  spin: number | null // signed turns since leaving a ramp. null outside a ramp jump
}
export type EventName = 'jump' | 'land' | 'hit' | 'vent' | 'bomb' | 'win' | 'lose' | 'start' | 'near' | 'eruption'
  | 'warn' | 'tree' | 'crack' | 'avalanche' | 'ramp' | 'trick' | 'bail' | 'saved'
export type Emit = (event: EventName, hazard?: Hazard) => void
export type Frame = {
  scene: Scene, camera: PerspectiveCamera, rider: Rider, hazards: Hazard[],
  lookBack: boolean
  t: number, dt: number, // visual time, seconds; zero dt when paused
  quality: number, // 0..1
  runId: number // changes on restart
}
export type Effect = { update(frame: Frame): void }
export const VENT_DELAY = 1.65
export const BOMB_DELAY = 2.0
export const VENT_DURATION = 2.0
export const BOMB_DURATION = 1.45
export const TREE_DELAY = 1.5
export const CRACK_DELAY = 1.1
export const AVALANCHE_DELAY = 1.7
export const AVALANCHE_DURATION = 2.4

// An avalanche waits up on the bank, then sweeps down to rest at h.x.
export function hazardX(h: Hazard) {
  if (h.kind !== 'avalanche') return h.x
  const t = Math.max(0, Math.min(1, (h.age - AVALANCHE_DELAY) / .9))
  return h.x + Math.sign(h.x - center(h.s)) * 14 * (1 - t * t * (3 - 2 * t))
}
