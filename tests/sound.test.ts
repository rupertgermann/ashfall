import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlayback } from '../src/sound.ts'

const played: string[] = []
Object.assign(globalThis, {
  Audio: class {
    async play() { played.push('play') }
    pause() { played.push('pause') }
  },
})
function onDevice(navigator: object) {
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true })
  played.length = 0
  return createPlayback()
}
const iPhone = { vendor: 'Apple Computer, Inc.', maxTouchPoints: 5 }

test('sound gets past the silent switch on iPhones and is released when muted', () => {
  const audioSession = { type: 'auto' }
  const current = onDevice({ ...iPhone, audioSession })
  current(true)
  assert.equal(audioSession.type, 'playback')
  current(false)
  assert.equal(audioSession.type, 'auto')
  assert.deepEqual(played, [], 'the silent file is only for older iPhones')

  const old = onDevice(iPhone)
  old(true)
  old(false)
  assert.deepEqual(played, ['play', 'pause'])
})

test('other devices never play the silent file', () => {
  for (const device of [{ vendor: 'Google Inc.', maxTouchPoints: 5 }, { vendor: 'Apple Computer, Inc.', maxTouchPoints: 0 }]) {
    onDevice(device)(true)
    assert.deepEqual(played, [])
  }
})
