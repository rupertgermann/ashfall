import { MathUtils as M, PerspectiveCamera } from 'three'
import { CAMERA_FAR, center, heightAt, type Frame } from './world.ts'

export function createCamera() {
  const camera = new PerspectiveCamera(48, 1, .07, CAMERA_FAR)
  camera.rotation.order = 'YXZ'
  let jolt = 0, float = 0, lateral = 0, previousRun = -1
  function update({ rider: r, dt, t, runId, lookBack }: Frame) {
    if (r.mode === 'paused') return
    const a = camera.aspect
    const portrait = M.smoothstep(1.34 - a, 0, .42)
    const won = r.mode === 'won'
    const menu = r.mode === 'title' || won
    const start = M.smoothstep(r.time, 0, .68)
    const floor = heightAt(r.x, r.s)
    const motion = M.clamp((r.speed - 18) / 16, 0, 1)
    if (previousRun !== runId) {
      previousRun = runId
      jolt = float = lateral = 0
    }
    jolt *= Math.exp(-7 * dt)
    float = M.damp(float, r.air, 7, dt)
    lateral = M.damp(lateral, r.lean, 5, dt)
    const view = menu ? 47 + 6 * portrait : M.lerp(51 + 7 * portrait, 55 + 7 * motion + portrait * 7, start)

    if (menu) {
      const idle = Math.sin(t * .255)
      const offset = a <= 1 ? 0 : (1 - .39 * portrait) * (.54 * Math.min(2.2,a) + .035 * idle)
      const closeUp = won ? 1 - portrait : 0
      camera.position.set(r.x + offset * (1 - .39 * closeUp), floor + .36 + .01 * Math.cos(t * .33) + .32 * portrait + .67 * closeUp,
        -r.s - 3.52 - .07 * idle - 1.37 * portrait + 1.24 * closeUp)
      camera.rotation.set(.201 - .035 * portrait - .12 * closeUp, Math.PI + (a <= 1 ? .012 : .10), 0)
    } else if (lookBack) {
      const offset = (.58 - .47 * portrait) * Math.min(1, 1.95 / a)
      const lead = 4.1 + .83 * portrait
      camera.position.set(r.x - offset, floor + .8 + .72 * float, -r.s - lead)
      camera.rotation.set(.187 - .039 * portrait + .045 * float, Math.PI + Math.atan2(offset, lead), .016 * lateral)
    } else {
      const distance = M.lerp(3.75, 4.7 + .25 * motion, start) + 1.24 * portrait
      const pitch = M.lerp(.224, .254, start)
      const height = M.lerp(2.35, 2.92 + motion * .13, start)
      const aim = .055 * (center(r.s + 20) - center(r.s)) / 3
      camera.position.set(r.x - .48 * lateral, floor + height + .54 * float, -r.s + distance)
      camera.position.y += (Math.sin(t * 41) + .47 * Math.cos(t * 56)) * jolt * .063
      camera.position.x += Math.cos(51 * t) * jolt * .08
      camera.rotation.set(-pitch - .012 * float + .008 * jolt * Math.sin(t * 75),
        -start * (aim + .035 * lateral), -.028 * lateral * start + .011 * jolt * Math.sin(t * 46))
    }
    if (camera.fov !== view) {
      camera.fov = view
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
  }
  return { camera, update, shake(strength: number) { jolt = Math.max(strength, jolt) } }
}
