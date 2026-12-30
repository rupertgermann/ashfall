import * as THREE from 'three'
import { center, heightAt, route, type Effect } from './world.ts'
import { smokeTexture } from './smoke.ts'

const weather = [
  { density: 1, wind: 1, snow: 0, ember: .813, spindrift: .14 },
  { density: 1, wind: 1.4, snow: .56, ember: .91, spindrift: .21 },
  { density: .56, wind: .75, snow: .18, ember: .86, spindrift: .09 },
  { density: 1, wind: 1.22, snow: 0, ember: .735, spindrift: .11 },
  { density: .84, wind: .67, snow: .42, ember: .83, spindrift: .13 },
]

export function createWeather(scene: THREE.Scene): Effect {
  const count = 550
  const quad = new THREE.PlaneGeometry()
  const flakes = new THREE.InstancedBufferGeometry()
  flakes.setIndex(quad.index)
  flakes.setAttribute('position', quad.attributes.position)
  let state = 72613
  const seeds = Float32Array.from({ length: count * 4 }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  })
  flakes.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  const time = { value: 0 }
  const motion = { value: new THREE.Vector3() }
  const conditions = { value: new THREE.Vector3() }
  const air = new THREE.Mesh(flakes, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time, motion, conditions },
    vertexShader: `
      uniform float time;
      uniform vec3 motion, conditions;
      attribute vec4 seed;
      varying vec2 uvLocal;
      varying float heat, snow, opacity;
      void main() {
        heat = step(conditions.z, seed.w);
        snow = 1.-step(conditions.y, seed.w);
        float phase = time * (1.4 + seed.x) + 32. * seed.y;
        vec3 wind = vec3(-2.2 - seed.z * 2., mix(-.65, 1.1, heat), -1.2);
        wind.x *= conditions.x;
        wind.y -= snow*.65;
        // Wrap in world space so turning the camera never rotates the particle field.
        vec3 span = vec3(32., 13., 26.);
        vec3 origin = cameraPosition - vec3(16., 6., viewMatrix[2][2] > 0. ? 25. : 1.);
        origin.y -= .265 * cameraPosition.z;
        vec3 p = seed.xyz * span + wind * time + vec3(.6*sin(phase), .3*cos(phase), 0.);
        vec3 offset = mod(p - origin, span);
        p = origin + offset;
        p.y += .265 * p.z;
        vec3 eye = (viewMatrix * vec4(p, 1.)).xyz;
        vec3 border = min(offset, span-offset);
        float fade = smoothstep(0., 1.6, min(border.x, min(border.y, border.z)));
        opacity = fade * smoothstep(1.2, 3.8, -eye.z) * (1.-smoothstep(13., 25., -eye.z));
        opacity *= mix(.29 + .15*cos(phase), .78 + .22*sin(phase*3.), heat);
        // Project the relative velocity onto the image plane for short motion trails.
        vec3 v = mat3(viewMatrix) * (wind - motion + vec3(1.2*cos(phase), -.6*sin(phase), 0.));
        vec2 trail = v.xy + eye.xy * v.z / max(1., -eye.z);
        vec2 along = normalize(trail + vec2(.0001));
        float width = (.028 + .039*seed.y) * (1. + heat*.98);
        float extent = width*1.25 + min(.21, length(trail)*mix(.003, .011, heat));
        eye.xy += along * position.x * extent + vec2(-along.y, along.x) * position.y * width;
        uvLocal = position.xy * 2.;
        gl_Position = projectionMatrix * vec4(eye, 1.);
      }`,
    fragmentShader: `
      varying vec2 uvLocal;
      varying float heat, snow, opacity;
      void main() {
        float r2 = dot(uvLocal, uvLocal);
        float core = exp(-12.*r2);
        vec3 ember = vec3(1., .086+.4*core, .008);
        float shape = mix(1.-smoothstep(.12, .9, r2), .27*exp(-3.*r2)+core, heat);
        vec3 fleck = mix(vec3(.045,.037,.044),vec3(.76,.87,1.),snow);
        gl_FragColor = vec4(mix(fleck, ember, heat), opacity*shape);
        #include <colorspace_fragment>
      }`
  }))
  air.frustumCulled = false
  air.renderOrder = 5
  scene.add(air)

  const drift = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({
    map: smokeTexture(), color: 0xc3deff, transparent: true, opacity: .14,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }), 18)
  drift.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  drift.frustumCulled = false
  scene.add(drift)
  const puff = new THREE.Object3D()
  const wrap = THREE.MathUtils.euclideanModulo

  return {
    update({ t, camera, rider, quality }) {
      time.value = t
      const climate = weather[route.mood]
      conditions.value.set(climate.wind, climate.snow, climate.ember)
      drift.material.opacity = climate.spindrift
      const speed = rider.mode === 'riding' ? rider.speed : 0
      motion.value.set(rider.vx, -.265 * speed, -speed)
      flakes.instanceCount = Math.round(count * (.55 + .45 * quality) * climate.density)
      for (let i = 0; i < drift.count; i++) {
        const d = wrap(53 * seeds[4*i] + 1.5*t - rider.s, 53) - 5
        const s = rider.s + d
        const f = wrap(seeds[4*i+1] - t*climate.wind*(.14 + .09*seeds[4*i+2]), 1)
        const x = center(s) + 30*f - 15
        const size = Math.sin(Math.PI*f) * THREE.MathUtils.smoothstep(d, -5, 0)
          * (1 - THREE.MathUtils.smoothstep(d, 36, 48))
        puff.position.set(x, heightAt(x,s) + .21 + .12*Math.sin(i+t*2), -s)
        puff.quaternion.copy(camera.quaternion)
        puff.rotateZ(.055 * Math.sin(i*4+t))
        puff.scale.set((5+4*seeds[4*i+3])*size, (.48+.33*seeds[4*i])*size, 1)
        puff.updateMatrix()
        drift.setMatrixAt(i, puff.matrix)
      }
      drift.instanceMatrix.needsUpdate = true
    },
  }
}
