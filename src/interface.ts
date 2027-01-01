import { describeDaily, describeLevel, randomSeed, route, today, type Route, type Controls, type Danger, type Rider, type Mode } from './world.ts'
import type { createSound } from './sound.ts'
import { runId, type createProgress } from './progress.ts'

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
const heading = ({ day, level }: Route) => day ? 'Daily' : 'Level ' + level
const date = (day: number) => new Date(day * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const metres = (distance: number) => Math.round(distance).toLocaleString('en-US')

export function createInterface(rider: Rider, sound: ReturnType<typeof createSound>,
  progress: ReturnType<typeof createProgress>, stranded: () => number,
  reset: (menu: boolean, next?: Route) => void) {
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
    const rescues = progress.records(selected).mostSaved
    el('rescues').textContent = rescues ? 'Most saved ' + rescues : ''
    el('prevLevel').toggleAttribute('disabled', selected === 1)
    el('nextLevel').toggleAttribute('disabled', selected === highest)
    el('start').querySelector('span')!.textContent = highest === 1 ? 'Start run' : 'Ride level ' + selected
  }
  function showDaily() {
    const day = today()
    const { best, mostSaved } = progress.records(runId(describeDaily(day)))
    el('daily').querySelector('span')!.textContent = 'Daily route · ' + date(day)
    el('daily').querySelector('small')!.textContent = best
      ? 'Best ' + clock(best) + (mostSaved ? ' · ' + mostSaved + ' saved' : '') : 'Same for everyone'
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
    const label = heading(route) + ' · ' + route.name
    if (mode === 'title' || mode === 'riding') {
      if (mode === 'title') {
        choose(selected)
        showDaily()
      } else el('trailLabel').textContent = label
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
      const { record, best, savedRecord, mostSaved } = progress.finish(runId(route), rider.time, rider.saved)
      const gap = Math.ceil(rider.ash) + ' m ahead of the ash'
      const rescues = savedRecord ? ' · Rescue\u00a0record' : mostSaved ? ' · Most\u00a0saved\u00a0' + mostSaved : ''
      el('advice').textContent = (record ? 'Personal best · ' + gap : 'Fastest run ' + clock(best)) + rescues
      if (route.day) el('upNext').textContent = 'Next daily route in ' + Math.ceil(24 - Date.now() / 36e5 % 24) + ' h'
      else {
        const next = describeLevel(route.level + 1)
        selected = next.level
        el('upNext').textContent = heading(next) + ' · ' + next.name + ' · ' + metres(next.length) + ' m'
      }
    } else {
      el('advice').textContent = paused ? 'Red means danger. Cyan ramps and beacons are yours to take.' : tip
    }
    el('distance').textContent = metres(rider.s) + ' m'
    el('finishTime').textContent = clock(rider.time)
    el('hits').textContent = String(rider.hits)
    el('saved').textContent = rider.saved + '/' + stranded()
    el('again').querySelector('span')!.textContent = paused ? 'Resume' : !won ? 'Try again' : route.day ? 'Ride again' : 'Next level'
    el('reset').textContent = won ? 'Replay' : 'Restart'
    el('reset').hidden = won && route.day > 0
    el('share').hidden = !el('reset').hidden
    el('share').textContent = 'Share'
  }
  // Phones open their share menu. Computers copy the text, ready to paste into a post.
  async function share() {
    const text = 'Ashfall daily route · ' + date(route.day) + ' 🌋\n'
      + 'Escaped in ' + clock(rider.time) + ' with ' + rider.saved + ' of ' + stranded() + ' people saved\n'
      + 'https://rupertgermann.github.io/ashfall/'
    try {
      if (document.body.classList.contains('touch') && navigator.share) return await navigator.share({ text })
      await navigator.clipboard.writeText(text)
      el('share').textContent = 'Copied'
    } catch (error) {
      // Closing the share menu is not a failure.
      if ((error as Error).name !== 'AbortError') el('share').textContent = 'Sharing failed'
    }
  }
  function restart(menu = false, level = route.level, day = route.day) {
    if (changing) return
    if (!menu) sound.unlock()
    if (!menu && !day) selected = level
    // Every run of a level gets a new route. The title screen already shows a fresh one.
    const newRoute = day ? day !== route.day : rider.mode !== 'title' || level !== route.level
    const next = day ? describeDaily(day) : describeLevel(level, randomSeed())
    function start() {
      changing = false
      reset(menu, newRoute ? next : undefined)
      mode = undefined
      showMode()
    }
    if (!newRoute) return start()

    // Let the browser paint the route name before baking the next mountain.
    changing = true
    clear()
    const loading = el('loading')
    loading.classList.add('switching')
    loading.querySelector('span')!.textContent = next.name
    loading.querySelector('small')!.textContent = heading(next) + ' · ' + metres(next.length) + ' m'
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
  // The slider shows 0 while the music is muted. Unmuting brings back the last volume it was left at.
  const volume = document.querySelector<HTMLInputElement>('#volume input')!
  let musicVolume = .8
  try { musicVolume = Number(localStorage.getItem('ashfall.musicVolume')) || musicVolume } catch { /* Use the default. */ }
  function setVolume(value: number) {
    volume.value = String(value)
    sound.setMusicVolume(value)
  }
  const toggleMusic = muteButton('music', 'N', 'ashfall.musicMuted', muted => setVolume(muted ? 0 : musicVolume))
  volume.oninput = () => {
    const value = Number(volume.value)
    if ((value === 0) !== (el('music').getAttribute('aria-pressed') === 'true')) toggleMusic()
    setVolume(value)
    sound.previewMusic()
  }
  // Runs when the player lets go, which is also when phones allow sound to start.
  volume.onchange = () => {
    sound.unlock()
    sound.previewMusic()
    if (!Number(volume.value)) return
    musicVolume = Number(volume.value)
    try { localStorage.setItem('ashfall.musicVolume', volume.value) } catch { /* In-memory preference only. */ }
  }
  // Return keyboard input to the game after dragging.
  volume.onpointerup = () => volume.blur()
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
    else if (rider.mode === 'title' || rider.mode === 'won' && !route.day) restart(false, selected, 0)
    else restart()
  }
  el('prevLevel').onclick = () => choose(selected - 1)
  el('nextLevel').onclick = () => choose(selected + 1)
  el('start').onclick = advance
  el('again').onclick = advance
  el('menu').onclick = () => restart(true, selected, 0)
  el('daily').onclick = () => restart(false, 0, today())
  el('reset').onclick = () => restart()
  el('share').onclick = share
  el('pause').onclick = pause
  fullscreen.onclick = toggleScreen
  // Return keyboard input to the game after clicking one of these with the pointer.
  document.querySelectorAll('nav button, #levels button, #share').forEach(button => button.addEventListener('click', event => {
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
    if (e.target === volume && code.startsWith('Arrow')) return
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
