import { DataTexture, FloatType, RGBAFormat } from 'three'
import type { Frame } from './world.ts'

export const TRACK_ROWS = 512
export const TRACK_STEP = .25

// Ashley only ever rides downhill, so one row per step of the descent holds the whole track.
// Each row stores the board's x, half the width of the cut, its depth from 0 to 1 and the lean.
// The rows form a ring that covers the last 128 m. The snow shader carves it into the slope.
export function createTrack() {
  const rows = new Float32Array(TRACK_ROWS * 4)
  const texture = new DataTexture(rows, 1, TRACK_ROWS, RGBAFormat, FloatType)
  texture.needsUpdate = true
  const head = { value: 0 }
  let run = -1, last: { x: number, s: number } | undefined

  return {
    texture, head,
    update({ rider, runId, dt }: Frame) {
      const { x, s, vx, speed, lean, air, mode } = rider
      if (run !== runId) {
        run = runId
        last = undefined
        rows.fill(0)
        texture.needsUpdate = true
      } else if (dt === 0) return
      head.value = s
      if (mode !== 'riding' || speed <= 1) return
      const from = last ?? { x, s }
      const width = .17 + .11 * Math.abs(lean)
      // Include the row just ahead, so the shader can blend up to the board. The next frame corrects it.
      for (let row = Math.ceil(from.s / TRACK_STEP); row <= Math.floor(s / TRACK_STEP) + 1; row++) {
        const at = row * TRACK_STEP
        const px = at < s ? from.x + (x - from.x) * (at - from.s) / (s - from.s) : x + (at - s) * vx / speed
        rows.set([px, width, air > 0 ? 0 : 1, lean], row % TRACK_ROWS * 4)
      }
      last = { x, s }
      texture.needsUpdate = true
    },
  }
}
