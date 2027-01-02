import * as THREE from 'three'
import { boardYaw } from './rider.ts'
import { smokeTexture } from './smoke.ts'
import { heightAt, type Effect } from './world.ts'

export function createSpray(scene: THREE.Scene): Effect {
  const pool = Array.from({ length: 420 }, () => ({
    age: 0, life: 0, x: 0, s: 0, vx: 0, vs: 0, lift: 0,
    diameter: 0, alpha: 0, spin: 0, mist: false,
  }))
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(pool.length * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const style = new THREE.BufferAttribute(new Float32Array(pool.length * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('style', style)
  const resolution = new THREE.Vector2()
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { resolution: { value: resolution }, powder: { value: smokeTexture() } },
    vertexShader: `
      uniform vec2 resolution;
      attribute vec3 style;
      varying vec4 appearance;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        float px = .5 * resolution.y * projectionMatrix[1][1] * style.x / max(1., -eye.z);
        gl_PointSize = max(1.5, px);
        float fade = smoothstep(1., 2.85, -eye.z) * min(1., px / 1.5);
        appearance = vec4(cos(style.z),sin(style.z),fade * style.y,step(.1,style.x));
      }`,
    fragmentShader: `
      uniform sampler2D powder;
      varying vec4 appearance;
      void main() {
        vec2 r = appearance.xy;
        vec2 uv = mat2(r, -r.y, r.x) * (gl_PointCoord - .5) + .5;
        vec4 cloud = texture2D(powder, uv);
        // Backlight the windward rim. The underside stays cool against bright snow.
        float light = smoothstep(.26,.86,cloud.r + .74 * (.5-gl_PointCoord.y));
        vec3 ice = mix(vec3(.16,.29,.49),vec3(1.,1.,1.),mix(1.,light,appearance.w));
        gl_FragColor = vec4(ice, appearance.z * cloud.a);
        #include <colorspace_fragment>
      }`
  }))
  points.frustumCulled = false
  points.onBeforeRender = renderer => { renderer.getDrawingBufferSize(resolution) }
  scene.add(points)

  const random = Math.random
  let cursor = 0, carry = 0, run = -1, airborne = false
  return { update({ rider, runId, dt, quality, t }) {
    const { x, s, air, vx, speed, lean, mode } = rider
    const reset = run !== runId
    if (reset) {
      run = runId
      for (const p of pool) p.life = 0
      carry = 0
      airborne = false
    }
    if (dt === 0 && !reset) return
    const idle = mode === 'title'
    const riding = mode === 'riding' && speed > 1
    const contact = riding && air <= 0
    const landing = contact && airborne
    airborne = air > 0
    const turn = Math.abs(lean)
    const energy = Math.min(1, speed / 31) * (.46 + .54 * turn)
    const gust = .75 + .25 * Math.sin(t * 3.8)
    const rate = idle ? 145 * gust : contact ? 460 + 550 * energy : 0
    carry += rate * (idle && reset ? .45 : dt) * (.7 + .3 * quality)
    const continuous = Math.floor(carry)
    carry -= continuous
    const burst = landing ? Math.round(65 + 60 * quality) : 0
    const yaw = boardYaw(rider)
    const across = Math.cos(yaw), downhill = Math.sin(yaw)

    // Interpolate emission along this frame's path to avoid gaps at high speed.
    for (let i = 0; i < continuous + burst; i++) {
      const p = pool[cursor]
      cursor = (cursor + 1) % pool.length
      const impact = i >= continuous
      const side = random() < (impact || idle ? .5 : .5 + .44 * lean) ? -1 : 1
      const tail = impact || idle ? 1.5 * (random() - .5) : .43 + random() * .32
      const scatter = side * (.11 + .12 * random())
      const force = impact ? 1.35 : idle ? .13 : energy
      p.age = idle || impact ? 0 : dt * (i + random()) / continuous
      p.x = x - vx * p.age - tail * across + scatter * downhill
      p.s = s - speed * p.age - tail * downhill - scatter * across
      p.mist = random() < (idle ? .23 : impact ? .15 : .31)
      if (idle && reset) p.age = random() * .45
      p.life = (.36 + random() * .27) * (idle ? 1.6 : 1)
      p.vx = idle ? gust * (1.2 + 1.6 * random()) : .46 * vx + side * (1.2 + force * (2 + random() * 6))
      p.vs = idle ? -.31 : speed * (.38 + .32 * random())
      p.lift = idle ? gust * (.55 + random()) : 1 + force * (1.25 + 3.8 * random())
      p.diameter = p.mist ? (.51 + .49 * force) * (.7 + random() * .6) : .012 + .039 * random() ** 2
      p.alpha = p.mist ? (idle ? .29 : impact ? .35 : .61) : (idle ? .72 : 1)
      p.spin = random() * Math.PI * 2
    }

    let count = 0
    for (const p of pool) {
      if (p.age >= p.life) continue
      const age = p.age, phase = age / p.life
      p.age += dt
      // Powder loses sideways momentum as it curls, crystals follow a ballistic arc.
      const glide = age * (p.mist ? 1 - .46 * phase : 1)
      const px = p.x + p.vx * glide
      const ps = p.s + p.vs * glide
      const h = .045 + age * (p.lift - (p.mist ? 1.7 : 5.2) * age)
      if (h < 0 && !p.mist) {
        p.life = 0
        continue
      }
      const size = p.mist ? p.diameter * (.55 + 1.55 * phase) : p.diameter
      position.setXYZ(count, px, heightAt(px, ps) + Math.max(.035, h), -ps)
      style.setXYZ(count++, size, p.alpha * (1 - phase), p.spin + Math.sign(p.vx) * phase * 2)
    }
    position.needsUpdate = style.needsUpdate = true
    geometry.setDrawRange(0, count)
  } }
}
