import * as THREE from 'three'
import { createLight } from './light.ts'
import { createCamera } from './camera.ts'
import { createMirror } from './mirror.ts'
import { createVista } from './vista.ts'
import { createCourse } from './course.ts'
import { createPlayer, step } from './physics.ts'
import { createTerrain } from './terrain.ts'
import { createTrail } from './trail.ts'
import { createProgress } from './progress.ts'
import { createLava } from './lava.ts'
import { createVents } from './vents.ts'
import { createImpacts } from './impacts.ts'
import { createObstacles } from './obstacles.ts'
import { createPeople } from './people.ts'
import { createRider } from './rider.ts'
import { createSpray } from './spray.ts'
import { createPlume } from './plume.ts'
import { createEruption } from './eruption.ts'
import { createWeather } from './weather.ts'
import { createAsh } from './ash.ts'
import { createAshFront } from './ash-front.ts'
import { createSound } from './sound.ts'
import { createInterface, hitMessages } from './interface.ts'
import { route, selectLevel, type Frame, type Emit } from './world.ts'

const randomSeed = () => Math.random() * 2 ** 32 >>> 0

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#mountain')!
  const loader = new THREE.TextureLoader()
  const views = Promise.all([
    '/caldera.webp', '/ash.webp', '/fjord.webp', '/glacier.webp',
    '/sunlit.webp', '/cinder.webp', '/aurora.webp',
  ].map(url => loader.loadAsync(url)))
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false })
  const { camera, update: positionCamera, shake } = createCamera()
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0x92a6be, 39, 195)
  const progress = createProgress()
  selectLevel(progress.unlocked(), randomSeed())
  const rider = createPlayer()
  const sound = createSound()
  const frame: Frame = {
    rider, scene, camera, t: 0, dt: 0, runId: 0, quality: 1, lookBack: false,
    hazards: createCourse()
  }
  const terrain = createTerrain(scene)
  const light = createLight(scene, renderer)
  const scenery = [createTrail(scene), createLava(scene), createPlume(scene), createEruption(scene)]
  const [panorama, storm, ...valleys] = await views
  scenery.push(createVista(scene, panorama, storm, valleys), createAshFront(scene, storm))
  // Only the mountain, lights and volcanic effects are shared by both cameras.
  const mirror = createMirror(scene, renderer, scenery)
  const effects = [
    createVents(scene), createImpacts(scene), createObstacles(scene), createPeople(scene), createRider(scene),
    createSpray(scene), createWeather(scene), createAsh(scene)
  ]
  const stranded = () => frame.hazards.filter(h => h.kind === 'stranded').length
  const ui = createInterface(rider, sound, progress, stranded, (menu, level, newRoute) => {
    if (newRoute) selectLevel(level, randomSeed())
    accumulator = previous = 0
    frame.runId++
    Object.assign(rider, createPlayer())
    frame.hazards = createCourse()
    if (!menu) {
      rider.mode = 'riding'
      sound.event('start')
    }
  })

  let redraw = true
  function resize() {
    const w = innerWidth, h = innerHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2300000 / (w*h))) * (.64 + .36 * frame.quality)
    renderer.setPixelRatio(scale)
    renderer.setSize(w, h, false)
    mirror.resize()
    redraw = true
  }
  window.addEventListener('resize', resize)
  resize()

  const emit: Emit = (name, hazard) => {
    sound.event(name, hazard)
    if (name === 'win') {
      Object.assign(rider, { air: 0, vy: 0, vx: 0, speed: 0, lean: 0, tuck: 0, invulnerable: 0, spin: null })
    } else if (name === 'hit') {
      shake(1)
      ui.notify(hitMessages[rider.lastHit!].label)
    } else if (name === 'ramp') ui.notify(document.body.classList.contains('touch') ? 'Arrow spins. Let go to land' : 'A or D spins. Let go to land')
    else if (name === 'trick') {
      const turns = Math.round(Math.abs(rider.spin!))
      ui.notify((turns ? turns * 360 + '°' : 'Clean air') + ' · Ash +' + (4 + 8 * turns) + ' m', 1.6)
    } else if (name === 'bail') ui.notify('Sketchy landing')
    else if (name === 'saved') ui.notify(rider.saved + ' of ' + stranded() + ' saved' + (rider.saved === 1 ? ' · They follow you' : ''), 1.6)
    else if (name === 'land') shake(.36)
    else if (name === 'bomb') shake(.39)
    else if (name === 'vent' || name === 'crack') shake(.18)
    else if (name === 'tree' || name === 'avalanche') shake(.39)
  }
  const fixed = 1 / 120
  let accumulator = 0
  let previous = 0, cycle = 0
  let sampleTime = 0, frames = 0, fastWindows = 0
  function adjustResolution(elapsed: number) {
    if (elapsed < .001 || elapsed > .25 || document.hidden) return
    sampleTime += elapsed
    frames++
    if (sampleTime < 2) return
    const fps = frames / sampleTime
    frames = sampleTime = 0
    fastWindows = fps > 56 ? fastWindows + 1 : 0
    const delta = fps < 38 ? -.5 : fastWindows > 4 ? .25 : 0
    const quality = THREE.MathUtils.clamp(frame.quality + delta, 0, 1)
    if (quality !== frame.quality) {
      frame.quality = quality
      fastWindows = 0
      resize()
    }
  }
  const render = (now: number) => {
    const elapsed = previous ? Math.max(0, (now - previous) / 1000) : 0
    previous = now
    frame.dt = rider.mode === 'paused' ? 0 : Math.min(.1, elapsed)
    frame.t += frame.dt
    if (rider.mode === 'riding' || rider.mode === 'title') adjustResolution(elapsed)
    const blast = Math.floor((frame.t + .92) / 8.7)
    if (blast !== cycle) {
      cycle = blast
      if (rider.mode === 'riding') {
        shake(.26)
        sound.event('eruption')
      }
    }
    if (rider.mode === 'riding') {
      accumulator += frame.dt
      while (accumulator >= fixed) {
        step(rider, frame.hazards, ui.read(), fixed, emit)
        accumulator -= fixed
      }
    } else accumulator = 0
    if (rider.mode !== 'paused') {
      frame.lookBack = rider.mode === 'title' || rider.mode === 'won' || (rider.mode === 'riding' && ui.lookingBack())
    }
    sound.update(frame)
    if (rider.mode !== 'paused' || redraw || mirror.visible) {
      positionCamera(frame)
      terrain.update(frame)
      light.update(frame)
      mirror.update(frame)
      for (const effect of scenery) effect.update(frame)
      for (const effect of effects) effect.update(frame)
      renderer.render(scene, camera)
      redraw = false
    }
    ui.update()
    requestAnimationFrame(render)
  }
  if (import.meta.env.DEV && location.search.includes('inspect')) {
    Object.assign(window, { game: { frame, renderer, get route() { return route } } })
  }
  await document.fonts.ready
  requestAnimationFrame(render)
}

boot().catch(err => {
  console.error(err)
  document.querySelector('#loading small')!.textContent = 'Could not load the mountain. Check WebGL 2 and reload.'
})
