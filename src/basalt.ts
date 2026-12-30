import * as THREE from 'three'
import { center, heightAt, LENGTH, route, type Effect } from './world.ts'

// Tileable roughness at several scales, with a second channel for fractures.
function stoneMap(random: () => number) {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  const noise = Float32Array.from({ length: size * size }, random)
  function sample(x: number, y: number, n: number) {
    const i = Math.floor(x), j = Math.floor(y)
    const at = (u: number, v: number) => noise[(u & (n - 1)) + size * (v & (n - 1))]
    const a = THREE.MathUtils.lerp(at(i,j), at(i+1,j), x-i)
    const b = THREE.MathUtils.lerp(at(i,j+1), at(i+1,j+1), x-i)
    return THREE.MathUtils.lerp(a, b, y-j)
  }
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size, v = Math.floor(i / size) / size
    let grain = 0
    for (let n = 4; n <= size; n *= 2) grain += sample(u*n, v*n, n) / 6
    const x = u * 4 + grain * .46, y = v * 4 + grain * .27
    let first = Infinity, second = Infinity
    for (let j = Math.floor(y)-1; j <= Math.floor(y)+1; j++) {
      for (let k = Math.floor(x)-1; k <= Math.floor(x)+1; k++) {
        const id = (j & 3) * 4 + (k & 3)
        const d = (x-k-noise[id])**2 + (y-j-noise[16+id])**2
        if (d < first) { second = first; first = d }
        else second = Math.min(second, d)
      }
    }
    pixels[i*4] = THREE.MathUtils.clamp((grain-.5)*640+128, 0, 255)
    pixels[i*4+1] = Math.min(255, (second-first)*5300)
    pixels[i*4+3] = 255
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

type Rock = { x: number, s: number, r: number, depth: number, h: number, lean: number }

export function createBasalt(scene: THREE.Object3D): Effect {
  let seed = route.level === 1 ? 3911 : route.seed
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
  const range = (a: number, b: number) => a + random() * (b-a)
  const rocks: Rock[] = []
  for (const side of [-1,1]) {
    for (let s = side < 0 ? 23 : 48; s < LENGTH + 130;) {
      const canyon = s > 530 && s < 960 || s > 1700 && Math.sin(s * .007 + route.mood) > .53
      const scale = canyon ? range(6.5,12) : range(3,6.8)
      const offset = canyon ? range(18,23) : range(20,22)
      const lean = range(-.14,.14)
      const count = canyon ? 10 : 6
      for (let i = 0; i < count; i++) {
        const d = range(-1,1)
        const t = s + d * (canyon ? 10 : 7)
        const r = range(1.5,4.2)
        const x = center(t) + side * (offset + range(-1.5,1.5))
        rocks.push({ x, s:t, r, depth:r*range(.94,1.65), h:Math.min(r*2.15,scale*(1-.49*Math.abs(d))*range(.65,1.18)), lean })
      }
      // Blocks broken from the column bases, grading into small scree fans.
      for (let i = 0; i < 28; i++) {
        const t = s + range(-11,11)
        const r = .065 + random()**4 * 1.15
        const edge = side === 1 && t < 100 ? 19.8 : 14.8
        const x = center(t) + side * (edge + range(0,3.8) + r)
        rocks.push({ x, s:t, r, depth:r*range(.5,1.5), h:r*range(.4,1.65), lean:0 })
      }
      s += canyon ? range(12,26) : s < 320 ? range(54,85) : range(30,65)
    }
  }
  // Scattered chips sit nearly flush where the board can reach them.
  for (const side of [-1,1]) {
    for (let s = side < 0 ? 13 : 18; s < LENGTH + 90; s += range(11,28)) {
      for (let i=0; i<14; i++) {
        const d = i < 3 ? range(12.85,13.55) : range(10.3,13.4)
        const t = s + (i < 3 ? range(-1.6,1.6) : range(-5,5))
        const r = i < 3 ? range(.24,.64) : range(.035,.18)
        const h = Math.min(d < 12.6 ? .055 : .28, r*range(.3,.65))
        rocks.push({x:center(t)+side*d, s:t, r, depth:r*range(.65,1.5), h, lean:0})
      }
    }
  }
  rocks.sort((a,b) => a.s-b.s)

  const material = new THREE.MeshLambertMaterial({ map:stoneMap(random), vertexColors:true })
  // Each face carries its exposure and snow retention in the color attribute.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      // Hide outcrops in the valley floor before recycling them in the distance.
      float ahead = cameraPosition.z - position.z;
      transformed.y -= smoothstep(97.,174.,ahead) * 22.;
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 surface = texture2D(map, vMapUv).rg;
      float detail = texture2D(map, vMapUv * 4.7).r;
      vec2 strata = texture2D(map, vec2(vMapUv.x * 0.72, vColor.b + surface.r * 0.14)).rg;
      float fissure = (0.28 + surface.g * 0.72) * (0.38 + strata.g * 0.62);
      float tone = (0.18 + surface.r * 0.9 + detail * 0.64) * (0.32 + strata.r * 1.4);
      vec3 stone = mix(vec3(0.035,0.041,0.057), vec3(0.132,0.105,0.084), strata.r * strata.r) * tone * fissure;
      float snow = smoothstep(0.63, 0.79, vColor.g + (surface.r - 0.5) * 0.7 + (strata.r - 0.5) * 0.38);
      diffuseColor.rgb = vColor.r * mix(stone, vec3(0.69, 0.81, 0.96) * (0.86 + detail * 0.25), snow);
    `).replace('#include <color_fragment>', '')
  }

  const sides = (r: number) => r < .2 ? 4 : r < 1.3 ? 6 : 11
  // Height and radius of each shelf, as fractions of the overall size.
  const chip = [[0,1.16]]
  const block = [...chip,[.78,.63]]
  const crag = [...chip,[.36,1],[.53,.97],[.61,.77],[.8,.73],[.955,.47]]
  const shelves = (r: number) => r < .2 ? chip : r < 1.3 ? block : crag
  const tris = (r: number) => sides(r) * (2*shelves(r).length-1)
  const vertices = new Float32Array(rocks.reduce((n, rock) => n + tris(rock.r), 0) * 3 * 11)
  const shadows = new Float32Array(rocks.filter(rock => rock.r > .18).length * 10 * 3 * 7)
  const normal = new THREE.Vector3(), edge = new THREE.Vector3()
  let vi = 0, si = 0, snowBias = 0
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, exposure: number) {
    normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
    const useX = Math.abs(normal.z) > Math.abs(normal.x)
    const cap = normal.y > .72
    for (const p of [a,b,c]) {
      p.toArray(vertices,vi)
      normal.toArray(vertices,vi+3)
      vertices[vi+6] = (useX ? p.x : p.z) * .28
      vertices[vi+7] = (cap ? (useX ? p.z : p.x) : p.y) * .28
      vertices[vi+8] = exposure
      vertices[vi+9] = normal.y + snowBias
      vertices[vi+10] = (p.y + .16*p.z + p.x*.08) * 1.35
      vi += 11
    }
  }
  const starts: number[] = [], shadeStarts: number[] = []
  for (const {x,s,r,depth,h,lean} of rocks) {
    starts.push(vi/11)
    shadeStarts.push(si/7)
    const n = sides(r), angle = range(0,Math.PI)
    const y = heightAt(x,s), side = Math.sign(x-center(s))
    const chips = Math.abs(x-center(s)) < 14
    snowBias = chips ? -.52 : range(-.18,.06)
    const tilt = range(-.18,.18)
    const exposure = range(.65,1.08)
    const bank = (px: number, t: number) => {
      if (chips) return px
      const min = side > 0 && t < 100 ? 19.4 : 14.65
      const mid = center(t)
      return mid + side * Math.max(min,side*(px-mid))
    }
    const top = new THREE.Vector3(bank(x+h*lean,s),y+h,-s)
    const profiles = Array.from({length:n}, (_,i) => {
      const theta = angle + (i+range(-.17,.17))*Math.PI*2/n
      const radius = range(.78,1.13)
      return [Math.cos(theta)*radius*r,-Math.sin(theta)*radius*depth]
    })
    let last: THREE.Vector3[] = []
    for (const [level,radius] of shelves(r)) {
      const ring = profiles.map(([dx,dz]) => {
        const f = radius * range(.84,1.13)
        const z = -s + dz*f
        const px = bank(x+dx*f+h*lean*level,-z)
        const floor = heightAt(px,-z)
        const py = level === 0 ? (chips ? floor-r*.09 : Math.min(y,floor)-r*.22)
          : (chips ? floor : y) + h*(level + tilt*dx*f/r*level + range(-.033,.033))
        const edgeHeight = .055 + .4 * Math.max(0, Math.abs(px-center(-z))-12.5)
        return new THREE.Vector3(px,chips ? Math.min(py,floor+edgeHeight) : py,z)
      })
      for (let i=0; i<n && last.length; i++) {
        const j = (i+1)%n
        const light = exposure * (.44 + .56*level)
        face(last[i],last[j],ring[i],light)
        face(ring[i],last[j],ring[j],light)
      }
      last = ring
    }
    for (let i=0; i<n; i++) face(top,last[i],last[(i+1)%n],exposure)

    if (r <= .18) continue
    // Fade a cool contact shadow toward the snow, biased away from the sun.
    function shade(dx: number, ds: number, alpha: number) {
      const t = s + ds*depth*1.55 - .34*r, mid = center(t)
      const px = THREE.MathUtils.clamp(x + dx*r*1.72 - .49*r, mid-23.9, mid+23.9)
      shadows[si++] = px
      shadows[si++] = heightAt(px,t)+.025
      shadows[si++] = -t
      shadows[si++] = .022
      shadows[si++] = .039
      shadows[si++] = .075
      shadows[si++] = alpha
    }
    for (let i=0; i<10; i++) {
      const a = i*Math.PI/5, b = (i+1)*Math.PI/5
      shade(0,0,.52)
      shade(Math.cos(a),Math.sin(a),0)
      shade(Math.cos(b),Math.sin(b),0)
    }
  }
  starts.push(vi/11)
  shadeStarts.push(si/7)
  const geometry = new THREE.BufferGeometry()
  const data = new THREE.InterleavedBuffer(vertices,11)
  geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(data,3,0))
  geometry.setAttribute('normal',new THREE.InterleavedBufferAttribute(data,3,3))
  geometry.setAttribute('uv',new THREE.InterleavedBufferAttribute(data,2,6))
  geometry.setAttribute('color',new THREE.InterleavedBufferAttribute(data,3,8))
  const shadowGeometry = new THREE.BufferGeometry()
  const shadowData = new THREE.InterleavedBuffer(shadows,7)
  shadowGeometry.setAttribute('position',new THREE.InterleavedBufferAttribute(shadowData,3,0))
  shadowGeometry.setAttribute('color',new THREE.InterleavedBufferAttribute(shadowData,4,3))
  const outcrops = new THREE.Mesh(geometry,material)
  outcrops.castShadow = outcrops.receiveShadow = true
  scene.add(outcrops,new THREE.Mesh(shadowGeometry,
    new THREE.MeshBasicMaterial({ vertexColors:true, transparent:true, depthWrite:false })))

  // Both batches follow the rider with no per-frame buffer uploads.
  let start = 0, end = 0
  return { update({rider,lookBack}) {
    const near = rider.s - (lookBack ? 84 : 25)
    const far = rider.s + (lookBack ? 25 : 185)
    while (start && rocks[start-1].s >= near) start--
    while (end && rocks[end-1].s >= far) end--
    while (start < rocks.length && rocks[start].s < near) start++
    while (end < rocks.length && rocks[end].s < far) end++
    geometry.setDrawRange(starts[start],starts[end]-starts[start])
    shadowGeometry.setDrawRange(shadeStarts[start],shadeStarts[end]-shadeStarts[start])
  } }
}
