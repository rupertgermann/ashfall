import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { createCamera } from '../src/camera.ts'
import { aimMirror } from '../src/mirror.ts'
import { createPlayer } from '../src/physics.ts'
import { CAMERA_FAR, center, heightAt, LENGTH, selectLevel, SUMMIT, type Frame } from '../src/world.ts'

test('the mirror frames the erupting summit above the ash front through turns and jumps', () => {
  selectLevel(11)
  const rear = new PerspectiveCamera(29, 3.4, .14, CAMERA_FAR)
  const rider = createPlayer()
  for (const s of [0, 390, 750, 1200, 2500, 3750, LENGTH]) {
    for (const lane of [-9, 0, 9]) {
      Object.assign(rider, { s, x: center(s) + lane, air: lane ? 2 : 0 })
      aimMirror(rear, rider)
      const peak = new Vector3().copy(SUMMIT).project(rear)
      const uphill = s - rider.ash
      const x = center(uphill)
      const ash = new Vector3(x, heightAt(x, uphill) + 2, -uphill).project(rear)
      assert.ok(Math.abs(peak.x) < .5 && peak.y > 0 && peak.y < .8 && peak.z < 1)
      assert.ok(Math.abs(ash.x) < .9 && ash.y < peak.y && ash.y > -.95)
    }
  }
})

test('the summit recedes behind the rider and stays in frame when looking back', () => {
  selectLevel(11)
  const { camera, update } = createCamera()
  const rider = createPlayer()
  rider.mode = 'riding'
  const frame: Frame = {
    camera, scene: new Scene(), rider, hazards: [], lookBack: false,
    t: 0, dt: 1 / 60, quality: 1, runId: 1,
  }
  const summit = new Vector3().copy(SUMMIT)
  for (const aspect of [390 / 844, 16 / 9]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    let distance = 0
    for (const s of [0, LENGTH / 2, LENGTH]) {
      Object.assign(rider, { x: center(s), s, time: s / 26 })
      frame.lookBack = false
      update(frame)
      assert.ok(camera.worldToLocal(summit.clone()).z > 0)
      assert.ok(camera.position.distanceTo(summit) > distance)
      distance = camera.position.distanceTo(summit)

      frame.lookBack = true
      update(frame)
      const { x, y, z } = summit.clone().project(camera)
      assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1)
    }
  }
})
