import * as THREE from 'three'
import { smokeTexture } from './smoke.ts'
import type { Effect } from './world.ts'

export function createAsh(scene: THREE.Scene): Effect {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  const poses = new THREE.InstancedBufferAttribute(new Float32Array(128 * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const shades = new THREE.InstancedBufferAttribute(new Float32Array(128 * 4), 4).setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('pose', poses)
  geo.setAttribute('shade', shades)
  const cloud = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { plume: { value: smokeTexture() } },
    vertexShader: `
      attribute vec4 pose, shade;
      varying vec2 p;
      varying vec3 tint;
      void main() {
        p = position.xy;
        tint = shade.yzw;
        float c = cos(shade.x), s = sin(shade.x);
        vec2 stretch = shade.w > 0. ? vec2(1.) : vec2(.21, 1.);
        vec2 offset = mat2(c,s,-s,c) * (p * stretch);
        gl_Position = projectionMatrix * vec4(pose.xyz + vec3(offset * pose.w, 0.), 1.);
      }`,
    fragmentShader: `
      uniform sampler2D plume;
      varying vec2 p;
      varying vec3 tint;
      void main() {
        if (tint.z > 0.) {
          vec4 ash = texture2D(plume, .5 + .5 * p);
          float light = ash.r * ash.r;
          vec3 coal = vec3(.009,.009,.014) + vec3(.25,.234,.25) * light * tint.z;
          vec3 fire = vec3(.57,.084,.013) * tint.y * max(0., .18 - p.y) * light;
          gl_FragColor = vec4(coal + fire, ash.a * tint.x);
        } else {
          float falloff = max(0., 1. - dot(p,p));
          gl_FragColor = vec4(1., .11 + .57 * falloff, .035, tint.x * falloff);
        }
        #include <colorspace_fragment>
      }`,
  }))
  cloud.frustumCulled = false
  cloud.renderOrder = 8
  scene.add(cloud)

  let caught = 0
  const { smoothstep } = THREE.MathUtils
  return { update({ camera, rider, t, dt, quality }) {
    caught = rider.mode === 'lost' ? caught + dt : 0
    const danger = rider.mode === 'lost' ? 1 : THREE.MathUtils.clamp(1 - rider.ash / 45, 0, 1)
    cloud.visible = rider.mode !== 'title' && rider.mode !== 'won'
    if (!cloud.visible) return

    // The front is uphill, behind the chase camera. Its outrunners wrap around
    // both shoulders. Keep a little dust in the slipstream even at a safe lead.
    const half = 1 / camera.projectionMatrix.elements[5]
    const aspect = camera.aspect
    const surge = smoothstep(caught, 0, .68)
    let count = 0
    function add(x: number, y: number, depth: number, radius: number, angle: number, alpha: number, heat: number, light: number) {
      const unit = half * depth
      poses.setXYZW(count, x * unit, y * unit, -depth, radius * unit)
      shades.setXYZW(count++, angle, alpha, heat, light)
    }

    for (let layer = 0; layer < 3; layer++) {
      const n = layer === 1 && quality < .5 ? 4 : 7
      for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
        const seed = i * 7.61 + side * 4.12 + layer * 17.6
        const age = (t * (.26 + .061 * layer) + (i + .5) / n + seed * .002 + 1) % 1
        const roll = seed + t * (1.7 + .25 * layer)
        const y = -1.65 + age * (2.55 + danger * .97) + .09 * Math.cos(roll)
        const r = (.88 - layer * .16) * (.93 + .22 * Math.sin(seed) + .14 * Math.cos(roll))
        const reach = (.14 + .32 * danger + .08 * Math.sin(roll) - .1 * y - layer * .056)
        const x = side * (aspect * (1 - reach) + (.61 + .15 * (1 - danger)) * r) - rider.lean * .073
        const fade = (.19 + .81 * smoothstep(danger, 0, .55)) * Math.sin(Math.PI * age)
        add(x, y, 7.4 - layer * 3, r, side * (age * 2.7 - 1.5) + .45 * Math.sin(seed),
          fade * (1 - surge * .75), .6 + .5 * Math.sin(roll), 1.15 - .39 * layer)
      }
    }

    if (surge > 0) {
      for (let i = 0; i < 9; i++) {
        const x = (i % 3 - 1) * aspect * .79
        const y = .8 - Math.floor(i / 3) * .79 - (1 - surge) * 2.3
        add(x, y, 1.1 - i * .06, (1.13 + .24 * aspect) * (.6 + .4 * surge),
          Math.sin(i * 3.7 + t * .89), .95 * surge, 1 - surge, .54)
      }
    }

    for (let i = 0; i < 63; i++) {
      const side = i % 2 ? -1 : 1
      const age = (t * (1.3 + .47 * Math.cos(i)) + i * .618) % 1
      const x = side * aspect * (1.14 - (.2 + .29 * danger + surge) * age - .18 * Math.sin(i * 4))
      const y = -.83 + .8 * Math.sin(i * 7.2) + age * (1.47 + .5 * Math.cos(i))
      add(x, y, .49, .009 + .018 * age, side * .38, (.18 + .82 * danger) * Math.sin(age * Math.PI) *
        (1 - smoothstep(caught, .54, 1.28)), 0, -1)
    }
    geo.instanceCount = count
    poses.needsUpdate = shades.needsUpdate = true
  } }
}
