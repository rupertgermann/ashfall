import * as THREE from 'three'
import { createPlayer } from './physics.ts'
import { createRider, type Look } from './rider.ts'
import { heightAt, type Effect, type Frame, type Hazard } from './world.ts'

// Nobody wears the heroine's turquoise. Neighbours in the list differ the most.
const looks: Look[] = [
  { // Broad, bearded, knit hat
    jacket: 0xe8651a, trim: 0xffe2b0, pants: 0x5a4a35, hat: 0x2f5d8a, board: 0x2c3440, lens: 0x3aa0ff, hair: 0x4a2a18,
    face: { shade: '#cf7f5c', light: '#f5bd96', brow: '#3a2014', iris: ['#a9cbe8', '#3f6f9c'], lashes: false },
    height: 1.07, girth: 1.17, beanie: true, braid: false, beard: true, pack: false, goofy: true, tempo: 6.1,
  },
  { // Child, blond, yellow
    jacket: 0xffc61a, trim: 0xe23b2e, pants: 0x2b4f9e, hat: 0xe23b2e, board: 0xe23b2e, lens: 0x52d66b, hair: 0xe0a94a,
    face: { shade: '#e59a78', light: '#ffdcc0', brow: '#b07f38', iris: ['#9fe08a', '#3d8a3a'], lashes: false },
    height: .76, girth: 1.02, beanie: true, braid: false, beard: false, pack: false, goofy: false, tempo: 11.3,
  },
  { // Dark skin, black braid, white helmet
    jacket: 0xd92b73, trim: 0xffd9ea, pants: 0xb9c0cc, hat: 0xe9edf2, board: 0xffc02e, lens: 0xb06bff, hair: 0x1d1412,
    face: { shade: '#4a2617', light: '#8a5233', brow: '#150c0a', iris: ['#b0743a', '#5a3212'], lashes: true },
    height: 1.02, girth: .95, beanie: false, braid: true, beard: false, pack: true, goofy: true, tempo: 8.2,
  },
  { // Older, lean, grey beard
    jacket: 0x6d4bc4, trim: 0xf3c04b, pants: 0x3a3a42, hat: 0x25272d, board: 0x8d5a2b, lens: 0xffb52e, hair: 0xb9bcc2,
    face: { shade: '#c67e62', light: '#eeb999', brow: '#9a9ca1', iris: ['#b8c4cf', '#64788a'], lashes: false },
    height: .97, girth: .92, beanie: false, braid: false, beard: true, pack: true, goofy: false, tempo: 5.2,
  },
  { // Blonde braid, mustard hat
    jacket: 0x4f9a35, trim: 0xf4f0dc, pants: 0x6a3b26, hat: 0xd59a22, board: 0xf0ead8, lens: 0xff5f8f, hair: 0xd9a552,
    face: { shade: '#e39a7d', light: '#ffdfc8', brow: '#a67735', iris: ['#a3d4ff', '#2f6fc0'], lashes: true },
    height: .92, girth: .98, beanie: true, braid: true, beard: false, pack: false, goofy: false, tempo: 9.4,
  },
  { // Brown skin, short black hair, red helmet
    jacket: 0xe6e9ee, trim: 0xd8332a, pants: 0x1f2a44, hat: 0xc92a22, board: 0xd8332a, lens: 0x35d0c0, hair: 0x17110f,
    face: { shade: '#8a5233', light: '#c98a5c', brow: '#1a100c', iris: ['#a5713f', '#4c2a12'], lashes: false },
    height: 1.04, girth: 1.06, beanie: false, braid: false, beard: false, pack: true, goofy: true, tempo: 7.3,
  },
]

// A tall cyan light marks someone to save. Its foot is the reach of the rider's hand.
function createBeacon() {
  const time = { value: 0 }
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({
    uniforms: { time }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main(){ p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `
      uniform float time;
      varying vec2 p;
      void main() {
        float ring = smoothstep(.05,0.,abs(p.y-fract(time*.6)*.8));
        float fade = (1.-p.y)*(1.-p.y);
        float a = .7*exp(-14.*p.y) + .13*fade + .25*ring*fade;
        gl_FragColor = vec4(vec3(.1,.85,1.)*a,1.);
      }`,
  }))
  mesh.scale.set(1.9, 5.5, 1.9)
  mesh.renderOrder = 2
  return { mesh, time }
}

// Draws skiers fleeing down the trail, people waiting for help and the saved crew,
// who follow in the rider's tracks and wave with her at the finish.
export function createPeople(scene: THREE.Scene): Effect {
  function create(index: number) {
    const host = new THREE.Group()
    const look = looks[index % looks.length]
    const model = createRider(host, look)
    // The saved crew also shows up in the rear-view mirror.
    host.traverse(object => object.layers.enable(1))
    const beacon = createBeacon()
    host.add(beacon.mesh)
    host.visible = false
    scene.add(host)
    return { host, model, beacon, look, rider: createPlayer(), hidden: false, used: false, who: undefined as Hazard | undefined }
  }
  // Build a few before the first run, so the trail does not stutter when they appear.
  const people = looks.map((_, i) => create(i))
  // Her line down the trail, one sample per metre, for the crew to follow.
  let track: { x: number, air: number, lean: number }[] = [], run = -1

  function show(h: Hazard, frame: Frame, pose: Partial<typeof people[0]['rider']>, beacon = false) {
    let person = people.find(p => p.who === h) ?? people.find(p => !p.used && !p.who)
    if (!person) people.push(person = create(people.length))
    person.who = h
    person.used = person.host.visible = true
    person.beacon.mesh.visible = beacon
    person.beacon.time.value = frame.t
    Object.assign(person.rider, { air: 0, lean: 0, vx: 0, tuck: 0, speed: 12 }, pose)
    if (person.look.goofy) person.rider.lean *= -1
    const { x, s } = person.rider
    person.beacon.mesh.position.set(x, heightAt(x, s), -s)
    // Never draw anyone between the chase camera and the heroine. The saved crew would swing
    // into view in every turn, so only the mirror and the view uphill show them.
    const behind = s < frame.rider.s - .5 && (h.hit || Math.abs(x - frame.rider.x) < 1.5)
    const hidden = behind && !frame.lookBack
    if (hidden !== person.hidden) {
      person.hidden = hidden
      person.host.traverse(object => { hidden ? object.layers.disable(0) : object.layers.enable(0) })
    }
    person.model.update({ ...frame, rider: person.rider })
  }

  return { update(frame) {
    const { rider, hazards, runId, t } = frame
    if (run !== runId) {
      run = runId
      track = []
    }
    for (let s = track.length; s <= rider.s; s++) track[s] = { x: rider.x, air: rider.air, lean: rider.lean }
    for (const person of people) {
      person.used = false
      if (!hazards.includes(person.who!)) person.who = undefined
    }

    let crew = 0
    for (const h of hazards) {
      if (h.kind === 'stranded' && h.hit) {
        // Only the last few fit on the trail behind her.
        if (rider.saved - crew++ > 5) continue
        const s = rider.s - 6.5 - 2.3 * (rider.saved - crew)
        const a = track[Math.max(0, Math.floor(s))], b = track[Math.max(0, Math.ceil(s))] ?? a
        if (!a) continue
        const x = THREE.MathUtils.lerp(a.x, b.x, s - Math.floor(s)) + (crew % 2 ? .9 : -.9)
        const won = rider.mode === 'won'
        show(h, frame, {
          x, s, air: won ? 0 : a.air, speed: rider.speed, lean: won ? 0 : a.lean, tuck: rider.tuck,
          time: 9, mode: won ? 'won' : 'riding',
        })
      } else if (h.s > rider.s - 14 && h.s < rider.s + 110) {
        if (h.kind === 'stranded') show(h, frame, { x: h.x, s: h.s, mode: 'won' }, true)
        else if (h.kind === 'skier') show(h, frame, {
          x: h.x, s: h.s, lean: h.age < 0 ? 0 : .5 * Math.sin(t * 3 + h.id), tuck: .4,
          time: Math.max(0, h.age), mode: 'riding',
        })
      }
    }
    for (const person of people) if (!person.used) {
      person.who = undefined
      person.host.visible = false
    }
  } }
}
