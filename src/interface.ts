import { describeLevel, route, type Controls, type Danger, type Rider, type Mode } from './world.ts'
import type { createSound } from './sound.ts'
import type { createProgress } from './progress.ts'

// Shown when something hits the rider, and as a tip if that ends the run.
export const hitMessages: Record<Danger, { label: string, tip: string }> = {
  lava: { label: 'Lava burn', tip: 'Jump over lava or carve around it.' },
  vent: { label: 'Vent blast', tip: 'Give steaming vents room to erupt.' },
  bomb: { label: 'Rock impact', tip: 'Red zones mean incoming. Get out of them.' },
  tree: { label: 'Timber', tip: 'Jump a fallen tree or carve around its tip.' },
  crack: { label: 'Crevasse', tip: 'Jump the crack or carve around its end.' },
  avalanche: { label: 'Avalanche', tip: 'Carve away from the bank when it rumbles.' },
  skier: { label: 'Collision', tip: 'Others are escaping too. Steer around them.' },
}

const el = (id: string) => document.getElementById(id)!
const clock = (seconds: number) => {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}
const metres = (distance: number) => Math.round(distance).toLocaleString('en-US')

export function createInterface(rider: Rider, sound: ReturnType<typeof createSound>,
  progress: ReturnType<typeof createProgress>, stranded: () => number,
  reset: (menu: boolean, level: number, newRoute: boolean) => void) {
  const keys = new Set<string>()
  const pointers = new Map<number, string>()
  const control: Controls = { steer: 0, brake: false, tuck: false, jump: false }
  const jumpKeys = ['Space', 'KeyJ']
  const actions = ['KeyA','KeyD','KeyS','KeyW','KeyQ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',...jumpKeys]
  let jump = false, noteTime = 0, mode: Mode | undefined
  let selected = route.level, changing = false

  function choose(level: number) {
    const highest = progress.unlocked()
    selected = Math.max(1, Math.min(highest, level))
    const choice = describeLevel(selected)
    el('levels').hidden = highest === 1
    el('introLabel').hidden = highest > 1
    el('selection').textContent = choice.name + ' · ' + metres(choice.length) + ' m'
    const rescues = progress.mostSaved(selected)
    el('rescues').textContent = rescues ? 'Most saved ' + rescues : ''
    el('prevLevel').toggleAttribute('disabled', selected === 1)
    el('nextLevel').toggleAttribute('disabled', selected === highest)
    el('start').querySelector('span')!.textContent = highest === 1 ? 'Start run' : 'Ride level ' + selected
  }

  function clear() {
    keys.clear()
    pointers.clear()
    document.querySelectorAll('#touch .active').forEach(button => button.classList.remove('active'))
    jump = false
  }
  function showMode() {
    if (mode === rider.mode || changing) return
    clear()
    mode = rider.mode
    document.body.dataset.mode = mode
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const label = 'Level ' + route.level + ' · ' + route.name
    if (mode === 'title' || mode === 'riding') {
      if (mode === 'title') choose(selected)
      else el('trailLabel').textContent = label
      noteTime = 0
      el('message').textContent = ''
      return
    }
    const paused = mode === 'paused'
    const won = mode === 'won'
    const hit = rider.invulnerable > 0 ? rider.lastHit : null
    const tip = hit ? hitMessages[hit].tip
      : document.body.classList.contains('touch') ? 'Hold Tuck on clear snow to pull ahead.' : 'Hold W to tuck on clear snow and pull ahead.'
    el('eyebrow').textContent = label
    el('heading').textContent = paused ? 'Paused' : won ? 'Escaped' : 'Buried'
    if (won) {
      const { record, best, savedRecord, mostSaved } = progress.finish(route.level, rider.time, rider.saved)
      const next = describeLevel(route.level + 1)
      selected = next.level
      const gap = Math.ceil(rider.ash) + ' m ahead of the ash'
      const rescues = savedRecord ? ' · Rescue\u00a0record' : mostSaved ? ' · Most\u00a0saved\u00a0' + mostSaved : ''
      el('advice').textContent = (record ? 'Personal best · ' + gap : 'Fastest run ' + clock(best)) + rescues
      el('upNext').textContent = 'Level ' + next.level + ' · ' + next.name + ' · ' + metres(next.length) + ' m'
    } else {
      el('advice').textContent = paused ? 'Red means danger. Cyan ramps and beacons are yours to take.' : tip
    }
    el('distance').textContent = metres(rider.s) + ' m'
    el('finishTime').textContent = clock(rider.time)
    el('hits').textContent = String(rider.hits)
    el('saved').textContent = rider.saved + '/' + stranded()
    el('again').querySelector('span')!.textContent = paused ? 'Resume' : won ? 'Next level' : 'Try again'
    el('reset').textContent = won ? 'Replay' : 'Restart'
  }
  function restart(menu = false, level = route.level) {
    if (changing) return
    if (!menu) sound.unlock()
    if (!menu) selected = level
    // Every run gets a new route. The title screen already shows a fresh one.
    const newRoute = rider.mode !== 'title' || level !== route.level
    function start() {
      changing = false
      reset(menu, level, newRoute)
      mode = undefined
      showMode()
    }
    if (!newRoute) return start()

    // Let the browser paint the route name before baking the next mountain.
    changing = true
    clear()
    const next = describeLevel(level)
    const loading = el('loading')
    loading.classList.add('switching')
    loading.querySelector('span')!.textContent = next.name
    loading.querySelector('small')!.textContent = 'Level ' + level + ' · ' + metres(next.length) + ' m'
    requestAnimationFrame(() => {
      start()
      // The first render of the new route uploads its meshes to the GPU.
      requestAnimationFrame(() => loading.classList.remove('switching'))
    })
  }
  function pause() {
    if (rider.mode === 'paused') {
      rider.mode = 'riding'
      sound.unlock()
    } else if (rider.mode === 'riding') rider.mode = 'paused'
    showMode()
  }
  // Wires a mute button, remembers the choice and returns the toggle for its shortcut key.
  function muteButton(id: 'sound' | 'music', key: string, stored: string, apply: (muted: boolean) => void) {
    const button = el(id)
    let muted = false
    try { muted = localStorage.getItem(stored) === 'true' } catch { /* On by default. */ }
    function sync() {
      apply(muted)
      const label = (muted ? 'Unmute ' : 'Mute ') + id
      button.setAttribute('aria-pressed', String(muted))
      button.setAttribute('aria-label', label)
      button.title = label + ' (' + key + ')'
    }
    function toggle() {
      muted = !muted
      sync()
      if (!muted) sound.unlock()
      try { localStorage.setItem(stored, String(muted)) } catch { /* In-memory preference only. */ }
    }
    button.onclick = toggle
    sync()
    return toggle
  }
  const toggleSound = muteButton('sound', 'M', 'ashfall.muted', sound.setMuted)
  const toggleMusic = muteButton('music', 'N', 'ashfall.musicMuted', sound.setMusicMuted)
  const fullscreen = el('fullscreen')
  fullscreen.hidden = !document.fullscreenEnabled
  function toggleScreen() {
    if (!document.fullscreenEnabled) return
    const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    action.catch(() => { notify('Full screen unavailable') })
  }
  document.addEventListener('fullscreenchange', () => {
    const active = !!document.fullscreenElement
    fullscreen.title = active ? 'Exit full screen (F)' : 'Full screen (F)'
    fullscreen.setAttribute('aria-pressed', String(active))
    fullscreen.setAttribute('aria-label', active ? 'Exit full screen' : 'Enter full screen')
  })
  function advance() {
    if (rider.mode === 'paused') pause()
    else restart(false, rider.mode === 'title' || rider.mode === 'won' ? selected : route.level)
  }
  el('prevLevel').onclick = () => choose(selected - 1)
  el('nextLevel').onclick = () => choose(selected + 1)
  el('start').onclick = advance
  el('again').onclick = advance
  el('menu').onclick = () => restart(true)
  el('reset').onclick = () => restart()
  el('pause').onclick = pause
  fullscreen.onclick = toggleScreen
  // Return keyboard input to the game after clicking an icon with the pointer.
  document.querySelectorAll('nav button, #levels button').forEach(button => button.addEventListener('click', event => {
    if ((event as MouseEvent).detail > 0) (button as HTMLElement).blur()
  }))
  if (navigator.maxTouchPoints > 0) document.body.classList.add('touch')
  document.querySelectorAll<HTMLButtonElement>('#touch button').forEach(button => {
    const code = button.dataset.key!
    button.onpointerdown = e => {
      if (rider.mode !== 'riding') return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, code)
      button.classList.add('active')
      if (code === 'Space') jump = true
    }
    button.onlostpointercapture = e => {
      pointers.delete(e.pointerId)
      button.classList.remove('active')
    }
    button.oncontextmenu = e => e.preventDefault()
  })
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !mode || changing) return
    const code = e.code
    if (e.target instanceof HTMLButtonElement && (code === 'Space' || code === 'Enter')) return
    if (actions.includes(code) || ['Escape','KeyP','KeyF','KeyR','KeyM','KeyN','Enter'].includes(code)) e.preventDefault()
    if (e.repeat) return
    if (mode === 'title' && (code === 'ArrowLeft' || code === 'ArrowRight')) choose(selected + (code === 'ArrowLeft' ? -1 : 1))
    else if (code === 'KeyM') toggleSound()
    else if (code === 'KeyN') toggleMusic()
    else if (code === 'KeyF') toggleScreen()
    else if (code === 'Escape' || code === 'KeyP') pause()
    else if (code === 'KeyR' && mode !== 'title') restart()
    else if ((code === 'Enter' || code === 'Space') && mode !== 'riding') advance()
    else if (mode === 'riding') {
      keys.add(code)
      if (jumpKeys.includes(code)) jump = true
    }
  })
  window.addEventListener('keyup', e => keys.delete(e.code))
  function suspend() {
    clear()
    if (rider.mode === 'riding') pause()
  }
  window.addEventListener('blur', suspend)
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend() })

  function held(key: string) {
    if (keys.has(key)) return true
    for (const code of pointers.values()) if (code === key) return true
    return false
  }
  function read(): Controls {
    control.steer = Number(held('KeyD') || held('ArrowRight')) - Number(held('KeyA') || held('ArrowLeft'))
    control.tuck = held('KeyW') || held('ArrowUp')
    control.brake = held('KeyS') || held('ArrowDown')
    control.jump = jump
    jump = false
    return control
  }
  function notify(message: string, duration = .93) {
    el('message').textContent = message
    noteTime = rider.time + duration
  }
  const bar = document.querySelector<HTMLElement>('.meter i')!
  const ui = { remaining: el('remaining'), time: el('clock'), progress: el('progress'), speed: el('speed'), gap: el('gap'), note: el('message'), shock: el('shock') }
  function update() {
    showMode()
    if (rider.mode !== 'riding') {
      ui.shock.style.opacity = '0'
      return
    }
    ui.remaining.textContent = metres(route.length - rider.s)
    ui.time.textContent = clock(rider.time)
    ui.progress.style.width = rider.s / route.length * 100 + '%'
    ui.speed.textContent = String(Math.round(rider.speed * 3.6))
    ui.gap.textContent = String(Math.ceil(rider.ash))
    bar.style.transform = 'scaleX(' + Math.min(1, rider.ash / 60) + ')'
    document.body.classList.toggle('danger', rider.ash < 25)
    ui.shock.style.opacity = String(Math.max(0, rider.invulnerable - .64) * 1.8)
    ui.note.style.opacity = String(Math.max(0, Math.min(1, (noteTime - rider.time) * 4)))
  }
  return { update, read, notify, lookingBack: () => held('KeyQ') }
}
