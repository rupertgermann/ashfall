import * as THREE from 'three'
import { heightAt, route, VENT_DELAY, VENT_DURATION, type Effect, type Hazard } from './world.ts'
import { lavaMaterial } from './lava.ts'
import { smokeTexture } from './smoke.ts'

const tau = Math.PI * 2
const { smoothstep } = THREE.MathUtils

function basaltMaterial(faults: THREE.Texture) {
  const stone = new THREE.MeshLambertMaterial({ map: faults, vertexColors: true, flatShading: true })
  stone.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 chip = texture2D(map, vMapUv * 2.8);
      vec2 uvRock = vMapUv + .018 * (chip.rg - .45);
      vec4 plate = texture2D(map, uvRock);
      vec4 bedding = texture2D(map, uvRock * vec2(.76, 4.7));
      float strata = smoothstep(.06, .25, bedding.g);
      float breaks = smoothstep(.012, .12, plate.g + .05 * (chip.a - .5));
      float grain = .47 + .77 * chip.a + .59 * plate.b + .52 * bedding.b;
      diffuseColor.rgb *= grain * (.58 + .42 * strata) * (.22 + .78 * breaks);
      diffuseColor.rgb += vec3(.12,.13,.16) * smoothstep(.68,.92,chip.r) * strata * breaks;
    `)
  }
  return stone
}

// Both surfaces follow the slope. The pool recedes through the solidified crust as it cools.
function makeCrater(h: Hazard, rock: THREE.Material, lava: THREE.Material) {
  let seed = h.id + 19
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const segments = 100
  const spokes = Array.from({ length: segments }, (_, i) => {
    const angle = tau * (i + .45 * rand()) / segments
    const radius = .965 + .06 * rand() + .04 * Math.sin(7 * angle) + .03 * Math.cos(11 * angle)
    return {
      x: h.rx * radius * Math.cos(angle), s: h.rs * radius * Math.sin(angle),
      lip: .09 + .10 * rand() ** 2 + .035 * Math.cos(13 * angle)
    }
  })
  function surface(pool: boolean) {
    const vertices: number[] = [], colors: number[] = [], indices: number[] = []
    const rings = pool ? 6 : 10
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segments; i++) {
        const { x, s, lip } = spokes[i]
        let radius = j * .17
        let lift = pool ? .096 + (j ? rand() * .035 : 0) : .044
        let tint = 0x251e23
        if (!pool) {
          if (j === 5) { radius = .73 + .06 * rand(); lift = .07; tint = 0x9e3010 }
          if (j === 6) { radius = .80 + .05 * rand(); lift = .10 + lip; tint = 0x512723 }
          if (j === 7) { radius = .89 + .08 * rand(); lift = .07 + lip * rand(); tint = 0x343038 }
          if (j === 8) { radius = .97 + .08 * rand(); lift = .018 + .035 * rand(); tint = 0x403b49 }
          if (j === 9) { radius = 1.06 + .08 * rand(); lift = -.04; tint = 0x8e8997 }
          new THREE.Color(tint).multiplyScalar(.45 + .65 * rand()).toArray(colors, colors.length)
        }
        const px = h.x + x * radius, ps = h.s + s * radius
        vertices.push(px, heightAt(px, ps) + lift, -ps)
        if (j > 0) {
          const a = (j - 1) * segments + i, b = (j - 1) * segments + (i + 1) % segments
          indices.push(a, a + segments, b + segments, a, b + segments, b)
        }
      }
    }
    // Overlapping fractured blocks at the lip grade into scree embedded in the snow.
    // Bake them into the same mesh so the whole rim still takes one draw.
    if (!pool) {
      const tint = new THREE.Color()
      for (let k = 0; k < 156; k++) {
        const inner = k < 56
        const a = (k + rand() * .65) * tau / (inner ? 56 : 100)
        const distance = inner ? .82 + rand() * .12 : .97 + rand() ** 2 * .25
        const x = h.x + h.rx * Math.cos(a) * distance
        const s = h.s + h.rs * Math.sin(a) * distance
        const radius = inner ? .2 + rand() * .29 : .035 + .19 * rand() ** 2
        const height = radius * (.39 + rand() * .91)
        const lean = (rand() - .5) * .66
        const sides = 5 + Math.floor(3 * rand())
        const base = vertices.length / 3
        const albedo = .54 + rand() * .85
        const tilt = rand() * .38
        for (let i = 0; i < sides; i++) {
          const angle = a + (i + .4 * rand()) * tau / sides
          const dx = Math.cos(angle) * radius * (.78 + .38 * rand())
          const ds = Math.sin(angle) * radius * (.74 + .28 * rand())
          const lift = height * (1 + tilt * Math.cos(angle) - .21 * rand())
          for (let j = 0; j < 3; j++) {
            const scale = j === 0 ? 1.27 : j === 1 ? 1 : .51 + .32 * rand()
            const px = x + dx * scale + j * lean * height * .5
            const ps = s + ds * scale
            vertices.push(px, heightAt(px, ps) + lift * [-.26, .56, 1][j], -ps)
            tint.setHex(j === 0 ? 0x110e14 : j === 1 ? 0x342d32 : 0x514954)
              .multiplyScalar(albedo * (.79 + .38 * rand())).toArray(colors, colors.length)
          }
          const p = base + 3 * i, q = base + 3 * ((i + 1) % sides)
          for (let j = 0; j < 2; j++) {
            indices.push(p+j, q+j, q+j+1, p+j, q+j+1, p+j+1)
          }
          if (i > 0 && i < sides - 1) indices.push(base+2, p+2, q+2)
        }
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setIndex(indices)
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    if (!pool) {
      const uv = []
      for (let i = 0; i < vertices.length; i += 3) {
        const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2]
        uv.push(x * .45 + z * .15, y * .74 - z * .34 + x * .08)
      }
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    }
    geo.computeVertexNormals()
    return new THREE.Mesh(geo, pool ? lava : rock)
  }
  return { rim: surface(false), pool: surface(true) }
}

// A negative opacity adds light without obscuring the scenery behind the glow.
function makeClouds(scene: THREE.Scene, time: THREE.IUniform<number>) {
  const capacity = 320
  let seed = 1985
  const noise = new THREE.DataTexture(Uint8Array.from({ length: 128 * 128 }, () =>
    (seed = Math.imul(seed, 1664525) + 1013904223) >>> 24), 128, 128, THREE.RedFormat)
  noise.minFilter = noise.magFilter = THREE.LinearFilter
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.needsUpdate = true
  const plane = new THREE.PlaneGeometry()
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
  plane.setAttribute('tint', tint)
  const mesh = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { smoke: { value: smokeTexture() }, noiseMap: { value: noise }, time },
    vertexShader: `
      attribute vec4 tint;
      varying vec4 colorAlpha;
      varying vec2 coord;
      void main() {
        vec4 p = modelViewMatrix * instanceMatrix[3];
        p.xy += mat2(instanceMatrix) * position.xy;
        coord = uv;
        colorAlpha = vec4(tint.rgb, tint.a * (1. - smoothstep(48., 157., -p.z)));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform sampler2D smoke;
      uniform sampler2D noiseMap;
      uniform float time;
      varying vec4 colorAlpha;
      varying vec2 coord;
      float billow(vec2 p) {
        return .54 * texture2D(noiseMap, p).r + .28 * texture2D(noiseMap, p*2.35).r
             + .13 * texture2D(noiseMap, p*5.2).r + .05 * texture2D(noiseMap, p*12.7).r;
      }
      void main() {
        if (colorAlpha.r < 0.) {
          // Advect the turbulent edge faster than the interior, stretching it into wisps.
          vec2 uv = coord * vec2(.036,.056) + vec2(colorAlpha.g, -time*.107);
          float drift = billow(.71*uv + vec2(.29, -time*.033)) - .5;
          float heat = billow(uv + vec2(.022*drift, .011*drift));
          float dist = abs(coord.x-.5 + drift*.33*coord.y);
          float fuel = heat + .42 - dist*1.35 - .69*coord.y;
          float mask = smoothstep(.16,.39,fuel) * smoothstep(0.,.16,coord.y)
                     * (1.-smoothstep(.72,1.,coord.y)) * (1.-smoothstep(.37,.5,abs(coord.x-.5)));
          vec3 flame = mix(vec3(.69,.065,.012), vec3(1.,.43,.017), smoothstep(.18,.48,fuel));
          flame = mix(flame, vec3(1.,.96,.6), smoothstep(.48,.81,fuel));
          float alpha = mask*colorAlpha.a;
          gl_FragColor = vec4(flame * alpha, alpha * .96);
        } else if (colorAlpha.a < 0.) {
          vec2 d = coord - .5;
          gl_FragColor = vec4(colorAlpha.rgb * -colorAlpha.a * exp(-23. * dot(d,d)), 0.);
        } else {
          vec4 puff = texture2D(smoke, coord);
          gl_FragColor = vec4(colorAlpha.rgb * puff.rgb, colorAlpha.a * puff.a);
          #include <colorspace_fragment>
          gl_FragColor.rgb *= gl_FragColor.a;
        }
      }`
  }), capacity)
  const matrix = new THREE.Matrix4()
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  scene.add(mesh)
  function add(x: number, y: number, z: number, size: number, angle: number,
               r: number, g: number, b: number, opacity: number, aspect = 1) {
    if (mesh.count >= capacity || !opacity) return
    const c = size * Math.cos(angle), s = size * Math.sin(angle)
    matrix.set(c, -s * aspect, 0, x, s, c * aspect, 0, y, 0, 0, 1, z, 0, 0, 0, 1)
    mesh.setMatrixAt(mesh.count, matrix)
    tint.setXYZW(mesh.count++, r, g, b, opacity)
  }
  return { mesh, tint, add }
}

function makeEjecta(faults: THREE.Texture) {
  const material = new THREE.ShaderMaterial({
    uniforms: { faults: { value: faults } },
    vertexShader: `
      varying vec3 vShard, molten;
      varying float facing;
      void main() {
        vec3 p = position;
        float seed = instanceColor.g * 23. + instanceColor.r * 6.;
        float scale = .94 + .14 * sin(dot(p, vec3(5.,3.,7.)) + seed)
                          + .095 * sin(dot(p, vec3(-6.,9.,4.)) - seed);
        vShard = p + vec3(seed*.13,0.,0.);
        molten = instanceColor;
        mat4 mv = modelViewMatrix * instanceMatrix;
        vec4 eye = mv * vec4(p * scale,1.);
        facing = max(0., dot(normalize(mat3(mv) * p),normalize(-eye.xyz)));
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform sampler2D faults;
      varying vec3 vShard, molten;
      varying float facing;
      void main() {
        vec2 st = vShard.xy * .31 + vShard.z * vec2(.11,-.21);
        vec4 grit = texture2D(faults,st*2.7);
        vec4 crust = texture2D(faults,st+.026*grit.rg);
        float cracks = 1.-smoothstep(.01,.19,crust.g);
        float heat = .16 + .53*crust.b + .35*grit.a + .66*cracks + .32*facing;
        float exposed = smoothstep(.25,.65,heat + molten.g*.57);
        vec3 fire = molten * heat * (.67 + .52*facing);
        fire.g += cracks * molten.r * .15;
        gl_FragColor = vec4(mix(vec3(.016,.01,.014),fire,exposed),1.);
        #include <colorspace_fragment>
      }`
  })
  return new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, 1800)
}

export function createVents(scene: THREE.Scene): Effect {
  const lava = lavaMaterial()
  const rock = basaltMaterial(lava.uniforms.faults.value)
  const craters = new Map<number, ReturnType<typeof makeCrater>>()
  let cachedLevel = route.level
  const clouds = makeClouds(scene, lava.uniforms.uTime)
  const drops = makeEjecta(lava.uniforms.faults.value)
  drops.setColorAt(0, new THREE.Color())
  const dynamic = [drops.instanceMatrix, drops.instanceColor!, clouds.mesh.instanceMatrix, clouds.tint]
  for (const attr of dynamic) attr.setUsage(THREE.DynamicDrawUsage)
  drops.frustumCulled = false
  scene.add(drops)

  const particle = new THREE.Object3D(), velocity = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0), color = new THREE.Color()
  function blob(x: number, y: number, z: number, vx: number, vy: number, vz: number,
                radius: number, stretch: number, heat: number) {
    if (drops.count >= drops.instanceMatrix.count || radius < .002) return
    particle.position.set(x, y, z)
    velocity.set(vx, vy, vz)
    particle.scale.set(radius, radius + velocity.length() * stretch, radius)
    particle.quaternion.setFromUnitVectors(up, velocity.normalize())
    particle.updateMatrix()
    drops.setMatrixAt(drops.count, particle.matrix)
    drops.setColorAt(drops.count++, color.setRGB(.16 + heat * 1.9, heat ** 3 * .66, .006 + heat ** 6 * .16))
  }

  return { update({ hazards, rider, t, quality }) {
    // Hazard IDs are stable across retries but can refer to new positions on another level.
    if (cachedLevel !== route.level) {
      for (const { rim, pool } of craters.values()) {
        scene.remove(rim, pool)
        rim.geometry.dispose()
        pool.geometry.dispose()
      }
      craters.clear()
      cachedLevel = route.level
    }
    lava.uniforms.uTime.value = t
    drops.count = clouds.mesh.count = 0
    for (const { rim, pool } of craters.values()) rim.visible = pool.visible = false
    for (const h of hazards) {
      if (h.kind !== 'vent' || h.s < rider.s - 18 || h.s > rider.s + 175) continue
      let crater = craters.get(h.id)
      if (!crater) {
        crater = makeCrater(h, rock, lava)
        scene.add(crater.rim, crater.pool)
        craters.set(h.id, crater)
      }
      const elapsed = h.age - VENT_DELAY
      const pressure = smoothstep(h.age, 0, VENT_DELAY)
      const eruption = elapsed < 0 ? 0 : 1 - smoothstep(elapsed, VENT_DURATION - .22, VENT_DURATION)
      const cool = smoothstep(elapsed, VENT_DURATION, VENT_DURATION + .7)
      crater.rim.visible = true
      crater.rim.castShadow = crater.rim.receiveShadow = h.s - rider.s < 23
      crater.pool.visible = cool < 1
      crater.pool.position.y = -.13 * cool
      if (h.s > rider.s + 150 || cool === 1) continue

      const { x, s } = h
      const y = heightAt(x, s) + .13
      const clock = t + h.id * 12.35
      const glow = (.12 + pressure * .12) * (1 - cool) * (1 + .14 * Math.sin(clock * 21))
      const rising = smoothstep(elapsed, -.07, .16)
      const smoke = rising * (1 - cool)
      const count = 10 + Math.floor(quality * 5 + pressure * 6)
      for (let i = 0; i < count; i++) {
        const angle = i * 2.4 + h.id
        const age = (clock * (.58 + .08 * Math.sin(i)) + i * .618) % 1
        const dist = .18 + .35 * Math.sin(i * 83) ** 2 + .17 * age
        const px = x + h.rx * dist * Math.cos(angle) + age * age * (1 + 2 * smoke)
        const ps = s + h.rs * dist * Math.sin(angle)
        const lift = age * (5.3 + 1.8 * pressure + 4 * smoke)
        const opacity = (.36 + .17 * pressure) * (1 - cool) * Math.sin(age * Math.PI)
        clouds.add(px, heightAt(px, ps) + lift + .28, -ps, 2.3 + age * (3 + 3 * smoke),
          angle + age, .83 - .76 * smoke, .87 - .82 * smoke, .96 - .91 * smoke, opacity)
      }
      clouds.add(x, y + .33, -s, h.rx * 2.3, 0, 1, .17, .018, -glow, .52)
      if (h.age < 0) continue

      // Pressure vents through narrow fissures ahead of the main blast.
      const surge = smoothstep(elapsed, -.32, 0) * (1 - cool)
      if (surge) {
        const flash = Math.exp(-Math.max(0, elapsed) * 7) * eruption
        const strength = .28 * surge + .72 * eruption
        for (let i = 0; i < 10; i++) {
          const a = i * 2.4 + h.id
          const lean = .36 * Math.sin(a)
          const width = (.94 + .83 * Math.cos(a) ** 2) * (.64 + .36 * strength)
          const length = (4 + 4.5 * Math.sin(i * 73.1) ** 2 + Math.sin(clock * 12 + i))
            * (.2 * surge + .8 * rising * eruption + .15 * flash)
          const px = x + Math.cos(a) * h.rx * .31
          const ps = s + Math.sin(a) * h.rs * .29
          clouds.add(px - .45 * length * Math.sin(lean), heightAt(px, ps) + length * .39, -ps,
            width, lean, -1, a, 0, .94 * surge, length / width)
        }
        clouds.add(x, y + 1.4, -s, 7, 0, 1, .17, .017, -(.13 + flash * .18) * strength)
      }

      if (eruption) {
        // The expanding front kicks loose powder off the surrounding snow.
        const wave = 1 - Math.exp(-elapsed * 5)
        for (let i = 0; i < 18; i++) {
          const a = i * tau / 18 + h.id
          const radius = .72 + wave * (.65 + .16 * Math.sin(i * 31))
          const px = x + Math.cos(a) * h.rx * radius
          const ps = s + Math.sin(a) * h.rs * radius
          const ground = heightAt(px, ps)
          if (wave < .99) clouds.add(px, ground + .17 + wave * .39, -ps, 1.5 + wave * 2,
            a + wave, .94, .64 + wave * .21, .46 + wave * .47, .46 * (1 - wave), .68)
          const lipX = x + Math.cos(a) * h.rx, lipS = s + Math.sin(a) * h.rs
          clouds.add(lipX, heightAt(lipX, lipS) + .09, -lipS, 3.5, 0, 1, .20, .018,
            -.13 * eruption * (.86 + .14 * Math.sin(i + 16 * clock)), .34)
        }

        // A fan of fast finite bursts precedes the sustained fountain.
        for (let i = 0; i < 15; i++) {
          const a = i * 2.4 + h.id
          const speed = 16 + 17 * Math.cos(i * 64) ** 2
          const side = 3 + 8 * Math.sin(i * 13.2) ** 2
          for (let j = 0; j < 17; j++) {
            const age = elapsed - .007 * j + .05
            if (age < 0) break
            if (age > .79) continue
            const angle = a + .25 * Math.sin(i + j * 43.1)
            const vx = Math.cos(angle) * side, vz = Math.sin(angle) * side
            const vy = speed * (.76 + .31 * Math.cos(j * 6.9 + i) ** 2)
            const radius = (.017 + .056 * Math.sin(j * 38 + i) ** 8) * (1 - age)
            const heat = (.6 + .4 * Math.sin(i + j * 72) ** 2) * (1 - age * .93)
            blob(x + vx * (age + .05), y + age * (vy - 17 * age), -s + vz * (age + .05),
              vx, vy - 34 * age, vz, radius, .006 * (1 - age), heat)
          }
        }
      }

      const density = Math.floor((.45 + quality * .55) * (34 + pressure * 84 + eruption * 374))
      for (let i = 0; i < density; i++) {
        const a = i * 2.4 + h.id
        const jet = elapsed >= 0
        const speed = jet ? 8 + 14 * Math.sin(i * 45.37) ** 2 : 2 + (1 + 6 * pressure) * (.31 + .69 * Math.cos(i * 32.375) ** 2)
        const age = ((clock * 9 / speed + i * .618 + .44*Math.cos(i*79.312)) % 1) * speed / 9
        if (jet && (age > elapsed + .13 || elapsed - age > VENT_DURATION)) continue
        const side = jet ? 1 + 3.7 * Math.cos(i * 94.2) ** 2 : .63 + 1.4 * Math.cos(i*62.72) ** 2
        const vx = Math.cos(a) * side, vz = Math.sin(a) * side
        const radius = jet ? .012 + .06 * Math.cos(i * 72) ** 8 : .014 + .022 * pressure
        const spread = (jet ? .2 : .65) + age
        const heat = (1 - .92 * age * 9 / speed) * (.59 + .41 * Math.cos(i * 48) ** 2)
        const px = x + vx * spread, py = y + age * (speed - 9 * age), pz = -s + vz * spread
        blob(px, py, pz, vx, speed - 18 * age, vz, radius * (1 - cool), .007, heat)
        if (jet && radius > .068) clouds.add(px, py, pz, .9, 0, 1, .18, .018, -.21 * heat * (1 - cool))
      }
    }
    for (const attr of dynamic) {
      const count = attr === clouds.tint || attr === clouds.mesh.instanceMatrix ? clouds.mesh.count : drops.count
      if (!count) continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, count * attr.itemSize)
      attr.needsUpdate = true
    }
  } }
}
