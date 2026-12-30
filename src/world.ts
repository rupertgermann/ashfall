import type { Scene, PerspectiveCamera } from 'three'

const regions = ['Crater', 'Glacier', 'Sunlit', 'Cinder', 'Aurora']
const trails = ['Ridge', 'Pass', 'Bowl', 'Chute', 'Spine', 'Basin', 'Traverse', 'Gully']

export function describeLevel(level: number) {
  const i = level - 1
  const seed = Math.imul(level, 0x9e3779b1) >>> 0
  const mood = i % regions.length
  return {
    level, seed, mood, difficulty: i / (i + 5),
    length: Math.min(5000, 2500 + 250 * i),
    name: regions[mood] + ' ' + trails[i % trails.length],
  }
}

// Coordinates are metres. All surface samples and the physics step share the
// active descent. Switch it before building the meshes and hazards for a level.
export let route = describeLevel(1)
export let LENGTH = route.length
let bend = 0, sweep = 0, roll = 0
export function selectLevel(level: number) {
  route = describeLevel(level)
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
  if (route.level === 1) return 4.7 * Math.sin(s * .025) + 3.8 * Math.sin(s * .012) - 2.8 * Math.sin(s * .044)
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
export type Kind = 'lava' | 'vent' | 'bomb'
export type Hazard = {
  id: number
  kind: Kind
  x: number // absolute world x
  s: number
  rx: number // x radius of ellipse
  rs: number // downhill radius
  hit: boolean
  age: number // seconds since trigger. -1 until triggered, lava always dangerous
}
export type Controls = { steer: number, tuck: boolean, brake: boolean, jump: boolean }
export type Rider = {
  x: number, s: number, speed: number, vx: number, air: number, vy: number, lean: number,
  tuck: number, ash: number, invulnerable: number, time: number,
  hits: number, lastHit: Kind | null, mode: Mode
}
export type EventName = 'jump' | 'land' | 'hit' | 'vent' | 'bomb' | 'win' | 'lose' | 'start' | 'near' | 'eruption'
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
