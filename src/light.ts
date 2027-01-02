import * as THREE from 'three'
import { BOMB_DELAY, VENT_DELAY, LENGTH, route, type Effect, heightAt } from './world.ts'

// Points toward the sun. It stands low ahead of the rider, so drifts and tracks catch the light.
export const SUN = new THREE.Vector3(.693, .407, -.594).normalize()

const daylight = [
  { sun: 0xffc7a6, sky: 0xbfd9ff, ground: 0x8798ba, mist: 0x92a6be, direct: 1, ambient: 1 },
  { sun: 0xc5deff, sky: 0x9ec8ff, ground: 0x647fb7, mist: 0x7197c8, direct: .78, ambient: .97 },
  { sun: 0xffd18a, sky: 0xdbe6ff, ground: 0xb6a699, mist: 0xc0b5ac, direct: 1.24, ambient: .97 },
  { sun: 0xff885c, sky: 0xe7c2cf, ground: 0x99717a, mist: 0xb48b92, direct: .95, ambient: .96 },
  { sun: 0xb3bcff, sky: 0xb0a4ff, ground: 0x666090, mist: 0x726d9c, direct: .61, ambient: .86 },
]

export function createLight(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Effect {
  const sun = new THREE.DirectionalLight(0xffc7a6, 2.45)
  const sky = new THREE.HemisphereLight(0xbfd9ff, 0x8798ba, 1.64)
  const bounce = new THREE.DirectionalLight(0xbcd5ff, .43)
  bounce.position.set(-5, 2, 4)
  const heat = new THREE.PointLight(0xff4514, 0, 15, 1.7)
  const glow = new THREE.DirectionalLight(0xff7629, .7)
  glow.position.set(-1, 2.7, 6)
  scene.add(sun, sun.target, sky, bounce, heat, glow)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  sun.castShadow = true
  const shadow = sun.shadow
  const resolution = matchMedia('(pointer:coarse)').matches ? 1024 : 2048
  shadow.mapSize.set(resolution, resolution)
  Object.assign(shadow.camera, { near: 1, far: 86, left: -20, right: 20, top: 20, bottom: -20 })
  shadow.camera.updateProjectionMatrix()
  shadow.normalBias = .018
  shadow.bias = -.00022
  shadow.radius = 2.35
  const direction = SUN.clone().multiplyScalar(44)
  let lastMood = -1
  return {
    update({ rider, t, hazards }) {
      const light = daylight[route.mood]
      if (lastMood !== route.mood) {
        lastMood = route.mood
        sun.color.setHex(light.sun)
        sky.color.setHex(light.sky)
        sky.groundColor.setHex(light.ground)
        scene.fog?.color.setHex(light.mist)
      }
      // Only nearby objects need a sharp shadow. Follow the moving patch of snow.
      const y = heightAt(rider.x, rider.s)
      sun.target.position.set(rider.x, y - 1.5, -rider.s - 6)
      sun.position.copy(sun.target.position).add(direction)
      const blast = (t + .92) % 8.7
      const eruption = Math.exp(-1.45 * blast) * THREE.MathUtils.smoothstep(blast, 0, .14)
      const ash = THREE.MathUtils.smoothstep(rider.ash, 0, 26)
      const cloud = .84 + .10 * Math.cos(.11*rider.s - .45*t) + .05*Math.sin(.28*rider.s + .47*t)
      const storm = THREE.MathUtils.smoothstep(rider.s, LENGTH*.39, LENGTH*.94)
      sun.intensity = (3.1 + .64 * eruption) * cloud * (.55 + .45 * ash) * (1 - .27 * storm) * light.direct
      sky.intensity = 1.79 * (.67 + .33 * ash) * (1 - .21 * storm) * light.ambient
      glow.intensity = .45 + .16 * storm + .87 * eruption + .045 * Math.sin(17*t)
      // One local light follows the strongest nearby lava or eruption.
      let strength = 0
      for (const h of hazards) {
        const d = h.s - rider.s
        if (d < -13 || d > 16 || h.kind !== 'lava' && h.kind !== 'vent' && h.kind !== 'bomb') continue
        const dx = h.x - rider.x
        const age = h.age - (h.kind === 'vent' ? VENT_DELAY : BOMB_DELAY)
        const blast = age < 0 ? 0 : Math.exp(-age * (h.kind === 'vent' ? 1.25 : 3.2))
        if (h.kind === 'bomb' && age < 0) continue
        const level = (h.kind === 'lava' ? 9 : 5 + blast * 64)
          * (1 - THREE.MathUtils.smoothstep(Math.hypot(dx,d), 4, 15))
        if (level > strength) {
          strength = level
          heat.position.set(h.x, heightAt(h.x,h.s) + 1.3 + 2.4 * blast, -h.s)
        }
      }
      heat.intensity = strength * (1 + .075 * Math.sin(t * 19) + .05 * Math.cos(t * 29))
    }
  }
}
