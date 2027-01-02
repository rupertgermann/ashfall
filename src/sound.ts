import { BOMB_DELAY, VENT_DELAY, type Emit, type Frame } from './world.ts'

const unit = (v: number) => Math.min(1, Math.max(0, v))
// Each run plays the next one.
// Match the previous soundtrack levels after encoding the WAV masters as Opus.
const tracks = [
  { url: 'redline.opus', level: .753 },
  { url: 'slipstream.opus', level: .971 },
  { url: 'faultline.opus', level: .970 },
]
const pan = (dx: number) => Math.tanh(dx / 8)

async function playLoop(ctx: AudioContext, output: AudioNode, url: string, crossfade = 0) {
  const response = await fetch(url)
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
  // Only the eruption needs a crossfade. The music is already cut to the beat.
  const fade = Math.floor(Math.min(buffer.sampleRate * crossfade, buffer.length / 4))
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < fade; i++) {
      const t = Math.PI * .5 * i / fade
      const end = data.length - fade + i
      data[end] = Math.cos(t) * data[end] + Math.sin(t) * data[i]
    }
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopStart = fade / buffer.sampleRate
  source.connect(output)
  source.start(0)
}

function buildMix(ctx: AudioContext) {
  function gain(out: AudioNode) {
    const node = ctx.createGain()
    node.gain.value = 0
    node.connect(out)
    return node
  }
  const master = gain(ctx.destination)
  const bus = gain(master)
  const volcano = gain(bus)
  const music = tracks.map(track => ({ ...track, output: gain(bus), loaded: false }))
  void playLoop(ctx, volcano, 'eruption.mp3', 1.5).catch(() => { /* Keep the synthesized rumble. */ })

  const noise = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = noise.getChannelData(ch)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }

  function voice(hz: number, q: number, type: BiquadFilterType = 'bandpass') {
    const source = ctx.createBufferSource()
    source.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    const stereo = ctx.createStereoPanner()
    const level = gain(bus)
    source.connect(filter).connect(stereo).connect(level)
    return { source, frequency: filter.frequency, position: stereo.pan, volume: level.gain }
  }

  function bed(hz: number, q: number, type?: BiquadFilterType) {
    const v = voice(hz, q, type)
    v.source.loop = true
    v.source.start(0, Math.random() * noise.duration)
    return (level: number, frequency = hz, position = 0) => {
      const now = ctx.currentTime
      v.volume.setTargetAtTime(level, now, .045)
      v.frequency.setTargetAtTime(frequency, now, .06)
      v.position.setTargetAtTime(position, now, .055)
    }
  }

  const wind = bed(400, .75)
  const snow = bed(1100, 1)
  const spray = bed(4400, 1.4)
  const ash = bed(125, 3, 'lowpass')
  const whistle = bed(1600, 24)
  const steam = bed(3300, 3)
  let x = 0
  let s = 0
  let run = -1
  let track = -1

  // `volume` is the music volume from 0 to 1. `preview` plays it outside a run while the player adjusts it.
  function update({ rider, hazards, t, lookBack, runId }: Frame, volume: number, preview: boolean) {
    x = rider.x
    s = rider.s
    const riding = rider.mode === 'riding'
    const speed = riding ? unit(rider.speed / 34) : 0
    const ground = speed * unit(1 - rider.air * 8)
    const edge = Math.abs(rider.lean)
    const danger = riding ? unit(1 - rider.ash / 45) : 0
    const gust = .9 + .1 * Math.sin(t * 3 + Math.sin(t))
    const now = ctx.currentTime
    bus.gain.setTargetAtTime(rider.mode === 'paused' && !preview ? .09 : 1, now, .055)
    if (riding && run !== runId) {
      run = runId
      track = (track + 1) % music.length
    }
    music.forEach((song, i) => {
      const playing = (riding || preview) && volume > 0 && i === Math.max(0, track)
      if (playing && !song.loaded) {
        song.loaded = true
        // Keep the game effects when the connection drops and try again a little later.
        void playLoop(ctx, song.output, song.url).catch(() => { setTimeout(() => { song.loaded = false }, 5000) })
      }
      // Squared, because loudness is heard that way. The default of .8 leaves room to go louder.
      song.output.gain.setTargetAtTime(playing ? song.level * 1.1 * volume ** 2 : 0, now, riding || preview ? .12 : .35)
    })
    volcano.gain.setTargetAtTime(.55 + .17 * danger, now, .3)
    ash(.16 + danger * .48 + (lookBack ? .28 : 0), 105 + danger * 45 + (lookBack ? 65 : 0))
    wind((.06 + speed * speed * .29) * gust, 250 + speed * 380, -.18 * rider.lean)
    snow(ground * (.09 + edge * .19), 820 + speed * 620 + edge * 510, .3 * rider.lean)
    spray(ground * edge * .12 * gust, 3700 + 1300 * speed, -.5 * rider.lean)

    let rock = 0, rockPan = 0, hiss = 0, hissPan = 0
    if (riding) {
      for (const h of hazards) {
        if (h.age < 0 || h.hit || h.s < s - h.rs || h.kind !== 'bomb' && h.kind !== 'vent') continue
        const delay = h.kind === 'bomb' ? BOMB_DELAY : VENT_DELAY
        if (h.age >= delay) continue
        const intensity = (.1 + .9 * h.age / delay) / (1 + Math.abs(h.x - x) * .045)
        if (h.kind === 'bomb' && intensity > rock) {
          rock = intensity
          rockPan = pan(h.x - x)
        } else if (h.kind === 'vent' && intensity > hiss) {
          hiss = intensity
          hissPan = pan(h.x - x)
        }
      }
    }
    whistle(rock * 1.5, 2100 - rock * 1480, rockPan)
    steam(hiss * .43, 2100 + hiss * 2600, hissPan)
  }

  function burst(from: number, to: number, peak: number, duration: number, position: number, delay = 0) {
    const v = voice(from, 1.2)
    const start = ctx.currentTime + delay
    v.position.value = position
    v.frequency.setValueAtTime(from, start)
    v.frequency.exponentialRampToValueAtTime(to, start + duration)
    v.volume.setValueAtTime(0, start)
    v.volume.linearRampToValueAtTime(peak, start + .012)
    v.volume.exponentialRampToValueAtTime(.0001, start + duration)
    v.source.start(start, Math.random())
    v.source.stop(start + duration)
  }

  const event: Emit = (name, h) => {
    const p = h ? pan(h.x - x) : 0
    const near = h ? 1 / (1 + Math.hypot(h.x - x, h.s - s) * .04) : 1
    switch (name) {
      case 'start':
      case 'jump':
        burst(1300, 5400, .35, .48, 0)
        burst(380, 130, .45, .26, 0)
        break
      case 'land':
      case 'hit':
      case 'bomb':
        burst(280, 46, (name === 'land' ? .85 : 1.65) * near, 1.1, p)
        burst(4700, 580, .49 * near, .58, p)
        if (name !== 'land') {
          for (let i = 1; i <= 5; i++) {
            burst(640 + Math.random() * 800, 140, .54 * near / i, .35, p, .055 * i ** 1.5)
          }
        }
        break
      case 'vent':
        burst(440, 1650, near, 1.65, p)
        burst(5400, 2100, .5 * near, 1.85, p)
        break
      case 'eruption':
        // The crack reaches the rider after the flash. Rumble echoes off the valley walls.
        burst(760, 92, .74, .83, .1, .32)
        burst(188, 42, 2.7, 2.6, .05, .37)
        burst(320, 52, 1.25, 2.3, -.66, .72)
        burst(230, 68, 1, 2.1, .64, .89)
        break
      case 'warn':
        // Wood creaks, ice splinters or the bank starts to rumble.
        if (h!.kind === 'tree') for (let i = 0; i < 4; i++) burst(900 - i * 90, 420, .5 * near, .16, p, i * .26)
        else if (h!.kind === 'crack') for (let i = 0; i < 5; i++) burst(3800, 900, .4 * near, .09, p, i * .15)
        else if (h!.kind === 'avalanche') burst(70, 190, 1.9 * near, 1.9, p)
        break
      case 'tree':
      case 'crack':
        burst(420, 60, 1.3 * near, .7, p)
        burst(2600, 500, .5 * near, .35, p)
        break
      case 'avalanche':
        burst(240, 75, 2.2 * near, 2.1, p)
        burst(1500, 380, .8 * near, 1.8, p)
        break
      case 'ramp':
        burst(500, 3200, .6, .55, 0)
        break
      case 'trick':
        burst(900, 6200, .5, .5, 0)
        burst(1400, 7600, .4, .45, 0, .13)
        break
      case 'saved':
        for (let i = 0; i < 3; i++) burst(1200 * 1.3 ** i, 1500 * 1.3 ** i, .45, .22, p, i * .11)
        break
      case 'bail':
        burst(1800, 240, .7, .6, 0)
        break
      case 'near':
        burst(1900, 220, .38, .52, p)
        break
      case 'lose':
        burst(300, 58, 1.5, 1.95, 0)
        break
      case 'win':
        burst(750, 4700, .43, 1.65, 0)
    }
  }
  return { update, event, master }
}

// The silent switch on iPhones mutes Web Audio unless the page counts as media playback.
// Call the result with true while the game is audible. Claiming it stops music from other apps.
export function createPlayback() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) return (on: boolean) => { session.type = on ? 'playback' : 'auto' }
  if (!navigator.maxTouchPoints || !navigator.vendor.startsWith('Apple')) return () => {}
  // Before iOS 16.4 only a playing media element lifts the mute.
  const silence = new Audio('silence.mp3')
  silence.loop = true
  return (on: boolean) => {
    if (on) void silence.play().catch(() => { /* The next tap on start or resume retries. */ })
    else silence.pause()
  }
}

export function createSound() {
  const setPlayback = createPlayback()
  let ctx: AudioContext | undefined
  let mix: ReturnType<typeof buildMix> | undefined
  let muted = false, musicVolume = 0, previewUntil = 0
  function sync() {
    if (!ctx || !mix) return
    const audible = !muted && !document.hidden
    setPlayback(audible)
    mix.master.gain.setTargetAtTime(audible ? .62 : 0, ctx.currentTime, .02)
  }
  function unlock() {
    if (!window.AudioContext) return
    if (!ctx) {
      ctx = new AudioContext()
      mix = buildMix(ctx)
      document.addEventListener('visibilitychange', sync)
    }
    sync()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }
  const event: Emit = (name, hazard) => {
    if (!muted && !document.hidden) mix?.event(name, hazard)
  }
  return {
    unlock, event,
    setMuted(value: boolean) { muted = value; sync() },
    setMusicVolume(value: number) { musicVolume = value },
    previewMusic() { previewUntil = performance.now() + 2000 },
    update(frame: Frame) { mix?.update(frame, muted ? 0 : musicVolume, performance.now() < previewUntil) },
  }
}
