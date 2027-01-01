import * as THREE from 'three'
import { smokeTexture } from './smoke.ts'
import { center, heightAt, LENGTH, route, type Effect, type Hazard } from './world.ts'

let crust: THREE.DataTexture | undefined

// Tileable distances to the nearest two cooling plates, plus grain and plate temperature.
function faultMap() {
  const size = 256
  const pixels = new Uint8ClampedArray(size * size * 4)
  let seed = 1778
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const cells = Array.from({ length: 64 }, () => [random(), random(), random()])
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) / 32
    const y = Math.floor(i / size) / 32
    let first = Infinity, second = Infinity, heat = 0
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
      for (let k = Math.floor(x) - 1; k <= Math.floor(x) + 1; k++) {
        const cell = cells[(j & 7) * 8 + (k & 7)]
        const d = (x - k - cell[0]) ** 2 + (y - j - cell[1]) ** 2
        if (d < first) {
          second = first
          first = d
          heat = cell[2]
        } else if (d < second) second = d
      }
    }
    pixels[i * 4] = Math.sqrt(first) * 255
    pixels[i * 4 + 1] = (Math.sqrt(second) - Math.sqrt(first)) * 255
    pixels[i * 4 + 2] = heat * 255
    pixels[i * 4 + 3] = random() * 255
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export function lavaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 }, faults: { value: crust ??= faultMap() }
    },
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 ground;
      varying float rim;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.);
        ground = world.xz;
        rim = 0.;
        #ifdef BANKS
          rim = abs(uv.x);
        #endif
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform sampler2D faults;
      varying vec2 ground;
      varying float rim;
      void main() {
        vec2 p = ground * vec2(.236,.157);
        vec2 flow = vec2(0., uTime * .082);
        vec2 eddy = texture2D(faults, p*.39 + flow*.22).rg - .4;
        vec4 ripples = texture2D(faults, p*2.36 + flow*1.94 + .24*eddy);
        vec2 q = p + flow + .121*eddy + .041*(ripples.rg-.4);
        vec4 plate = texture2D(faults, q);
        vec4 grit = texture2D(faults, q*4.21 + eddy*.17);
        vec4 slag = texture2D(faults, p*7.7);
        float seam = 1. - smoothstep(.015,.149,plate.g);
        float crack = 1. - smoothstep(.0,.091,grit.g);
        float bank = smoothstep(.66,1.08,rim + (slag.r-.4)*.36 + (ripples.r-.4)*.2);
        float heat = .115 + .52*plate.b + .275*grit.b + .22*ripples.r + .22*eddy.x
                    + .39*seam + .225*crack + .21*(grit.a-.5) - .514*bank;
        float glint = smoothstep(.48,.83,slag.r*.45+grit.r*.38+slag.a*.17);
        vec3 basalt = vec3(.011,.009,.011) + vec3(.17,.18,.22)*glint
                    + vec3(.11,.009,.002)*smoothstep(.285,.424,heat);
        vec3 col = mix(basalt,vec3(.76,.013,.001),smoothstep(.405,.532,heat));
        col = mix(col,vec3(1.,.181,.002),smoothstep(.51,.735,heat));
        col = mix(col,vec3(1.,.74,.082),smoothstep(.708,1.04,heat));
        col += vec3(.0,.16,.32)*smoothstep(1.,1.19,heat);
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
}

// Store short downhill sections consecutively, allowing one draw per material.
function strip() {
  const positions: number[] = [], uv: number[] = []
  const sections: number[][] = []
  function point(x: number, s: number, lift: number, u: number, v = 0) {
    uv.push(u, v)
    return positions.push(x, heightAt(x, s) + lift, -s) / 3 - 1
  }
  function quad(a: number, b: number, c: number, d: number) {
    const i = Math.max(0, Math.floor(-positions[3*a+2] / 20))
    ;(sections[i] ??= []).push(a,b,c, c,b,d)
  }
  function bake() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    const offsets = [0]
    for (const section of sections) offsets.push(offsets.at(-1)! + (section?.length ?? 0))
    const indices = new Uint32Array(offsets.at(-1)!)
    sections.forEach((section, i) => indices.set(section, offsets[i]))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    return {
      geometry,
      range(s: number, lookBack: boolean) {
        const from = offsets[Math.max(0, Math.floor((s - (lookBack ? 84 : 24)) / 20))] ?? offsets.at(-1)!
        const end = offsets[Math.ceil((s + (lookBack ? 20 : 184)) / 20)] ?? offsets.at(-1)!
        geometry.setDrawRange(from, end - from)
      }
    }
  }
  return { point, quad, bake }
}

function build(hazards: Hazard[]) {
  const rock = strip(), light = strip()
  const sources: number[] = []
  const { sin, cos, PI } = Math
  function plume(x: number, s: number) {
    const y = heightAt(x,s)+.13
    for (let i = 0; i < 4; i++) sources.push(x, y, -s)
  }
  function halo(x: number, s: number, dx: number, ds: number, connected: boolean) {
    for (let j = 0; j <= 5; j++) {
      const t = j / 5
      const k = light.point(x + t*dx, s + t*ds, .024, (1-t)**2.4)
      if (j && connected) light.quad(k-7,k-6,k-1,k)
    }
  }

  // Two streams trail out of the ash above the starting ledge.
  const lakes: Pick<Hazard, 'x' | 's' | 'rx' | 'rs'>[] = hazards.filter(h => h.kind === 'lava')
  for (const side of [-1,1]) {
    for (let s = side > 0 ? -9 : -6.5; s > -70; s -= 8) {
      const x = center(s) + side * (6.2 + 2.4*sin(s * .21 + side))
      lakes.push({ x, s, rx: 2.35 + .55 * sin(s), rs: 5.85 })
    }
  }
  for (const lake of lakes) {
    const {x,s,rx,rs} = lake
    const neighbors = lakes.filter(h => h !== lake &&
      Math.abs(h.s-s) < 1.15*(rs+h.rs) && Math.abs(h.x-x) < 1.15*(rx+h.rx))
    const n = Math.max(48, Math.ceil(17*Math.max(rx,rs)))
    const rings = Math.max(10, Math.ceil(2.5*Math.max(rx,rs)))
    for (let i = 0; i <= n; i++) {
      const a = i * 2 * PI / n
      const r = 1 + .044*sin(a*5+s) + .038*cos(a*8+x) + .028*sin(a*17+s) + .018*cos(a*29)
      const dx = rx*r*cos(a), ds = rs*r*sin(a)
      for (let j = 0; j <= rings; j++) {
        const f = j / rings
        const px = x+f*dx, ps = s+f*ds
        let rim = f
        for (const h of neighbors) {
          rim = Math.min(rim, Math.hypot((px-h.x)/h.rx, (ps-h.s)/h.rs))
        }
        const ridge = .026 + .019*sin(px*5+ps)*cos(ps*4) - .032*rim**9
        const k = rock.point(px, ps, .028+ridge, rim)
        if (i && j) rock.quad(k-rings-2,k-rings-1,k-1,k)
      }
      halo(x+.97*dx, s+.97*ds, 3.1*cos(a), 3.1*sin(a), i > 0)
      if (i % 5 === 0) plume(x+.71*dx,s+.71*ds)
    }
  }

  for (const side of [1,-1]) {
    for (let start = side > 0 ? -8 : 87; start < LENGTH+140; start += 235) {
      const length = 150 + 19*sin(start)
      const rows = Math.ceil(length*2.5)
      const cols = 12
      for (let i = 0; i <= rows; i++) {
        const t = i/rows, s = start + length*t
        const inner = 14.54 + .47*sin(s*.21) + .24*cos(s*.81) + .13*sin(s*3)
        const width = (4.38 + 1.14*sin(s*.135) + .39*cos(s*.52) + .24*sin(s*1.7))
                    * Math.min(1, Math.sqrt(9*Math.min(t,1-t)))
        const x = center(s) + side*inner
        for (let j = 0; j <= cols; j++) {
          const u = j/cols
          const ridge = .021*sin(s*4+j)*cos(s+j*2) - .049*(2*u-1)**8
          const k = rock.point(x+side*width*u, s, .066+ridge, 2*u-1)
          if (i && j) rock.quad(k-cols-2,k-cols-1,k-1,k)
        }
        halo(x+side*.12,s,-side*3.85,0,i > 0)
        if (i % 5 === 0) plume(x+side*width*(.46+.33*sin(i)),s)
      }
    }
  }
  const vents = new THREE.BufferGeometry()
  vents.setAttribute('position',new THREE.Float32BufferAttribute(sources,3))
  return { rock: rock.bake(), light: light.bake(), vents }
}

export function createLava(scene: THREE.Scene): Effect {
  const magma = lavaMaterial()
  magma.defines = { BANKS: 1 }
  const time = magma.uniforms.uTime
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: time },
    vertexShader: `
      varying float strength;
      uniform float uTime;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * mv;
        strength = uv.x * (1.-smoothstep(42.,135.,-mv.z))
                 * (.72+.09*sin(position.z*1.6+uTime*4.)+.08*cos(position.x*3.-uTime*2.));
      }`,
    fragmentShader: `
      varying float strength;
      void main() {
        gl_FragColor = vec4(1.,.113,.009,.77);
        #include <colorspace_fragment>
        gl_FragColor *= strength;
      }`
  })
  const spray = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: time, vapor: { value: smokeTexture() } },
    vertexShader: `
      uniform float uTime;
      varying vec4 tint;
      varying float steam;
      void main() {
        if (abs(position.z - cameraPosition.z) > 102.) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        float id = float(gl_VertexID);
        steam = 1.-step(.5,mod(id,4.));
        float r = fract(id*.618034);
        float age = fract(id*.75487 + uTime*(.84+.54*r-.62*steam));
        float drift = age*(.8+1.6*steam);
        vec3 p = position;
        p.x += drift*(sin(id*17.)+.62);
        p.z += drift*cos(id*5.);
        p.y += age*(1.+r*2.)*(1.-age*(1.-steam));
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        float fade = 1.-smoothstep(36.,98.,-mv.z);
        float size = mix(48.,970.+age*1520.,steam);
        gl_PointSize = clamp(size/max(1.,-mv.z),1.6,154.);
        vec3 smoke = mix(vec3(1.,.23,.035), vec3(.59,.62,.68),smoothstep(.06,.61,age));
        tint = mix(vec4(1.,.36,.017,1.),vec4(smoke,.46),steam);
        tint.a *= fade * sin(3.14159*age);
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying float steam;
      uniform sampler2D vapor;
      void main() {
        vec2 p = gl_PointCoord-.5;
        gl_FragColor = tint * mix(vec4(1.,1.,1.,1.-smoothstep(.02,.25,dot(p,p))),
                                  texture2D(vapor,gl_PointCoord),steam);
        #include <colorspace_fragment>
      }`
  })

  let course: ReturnType<typeof build> | undefined
  let built: typeof route | undefined
  const surface = new THREE.Mesh(new THREE.BufferGeometry(), magma)
  const reflection = new THREE.Mesh(new THREE.BufferGeometry(), glow)
  const particles = new THREE.Points(new THREE.BufferGeometry(), spray)
  scene.add(surface, reflection, particles)
  return {
    update({ t, rider, hazards, lookBack }) {
      time.value = t
      if (!course || built !== route) {
        built = route
        surface.geometry.dispose()
        reflection.geometry.dispose()
        particles.geometry.dispose()
        course = build(hazards)
        surface.geometry = course.rock.geometry
        reflection.geometry = course.light.geometry
        particles.geometry = course.vents
      }
      course.rock.range(rider.s, lookBack)
      course.light.range(rider.s, lookBack)
    }
  }
}
