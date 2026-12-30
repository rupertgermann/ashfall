import * as THREE from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { center, heightAt, LENGTH, route, type Effect } from './world.ts'

const step = 4 / 3
const columns = 48
const indicesPerRow = columns * 2 * 6
const start = -88

function mountains() {
  const noise = new ImprovedNoise()
  const rows = Math.ceil((LENGTH + 200 - start) / step)
  const stride = 2 * (columns + 1)
  const count = (rows + 1) * stride
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2)
  const indices = new Uint32Array(rows * indicesPerRow)
  let cursor = 0

  for (let j = 0; j <= rows; ++j) {
    const s = start + step * j
    const mid = center(s)
    for (const side of [-1, 1]) {
      const edge = heightAt(mid + side * 24, s)
      const seed = side * 9.35 + (route.level === 1 ? 0 : (route.seed % 1024) * .17)
      const summit = 44 + 19 * noise.noise(s / 80, 0, seed)
      const relief = 27 + 22 * noise.noise(s / 68, 6, seed)
      for (let i = 0; i <= columns; ++i) {
        const k = j * stride + (side < 0 ? 0 : columns + 1) + i
        const d = i === 0 ? -.5 : i * 1.5 - 1.25
        const x = mid + side * (24 + d)
        // Slanted spurs lead from the alpine crest into the snow banks.
        const u = s + .32 * d + 6 * noise.noise(s / 34, d / 28, seed)
        const spur = 13 * noise.noise(u / 16, d / 30, seed)
          + 10 * (.21 - Math.abs(noise.noise(u / 7, d / 14, seed)))
          + 4 * (.21 - Math.abs(noise.noise(u / 2.8, d / 4, seed)))
        const rise = Math.min(d / summit, 1) * relief - Math.max(0, d - summit) * 1.25
        const t = THREE.MathUtils.smoothstep(d, 0, 20)
        const base = THREE.MathUtils.lerp(edge, -s * .265 + 5, t)
        // Bury the inner lip, then cross the terrain just inside its last column.
        const y = i === 0 ? edge - 1 : base + THREE.MathUtils.lerp(d * .8 + .6, rise + spur, t)
        positions.setXYZ(k, x, y, -s)
        uv.setXY(k, u, .55 * d + .45 * y)

        if (j === rows || i === columns) continue
        const a = side > 0 ? k : k + 1, b = a + side
        indices[cursor++] = a
        indices[cursor++] = b
        indices[cursor++] = a + stride
        indices[cursor++] = b
        indices[cursor++] = b + stride
        indices[cursor++] = a + stride
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('uv', uv)
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  return geometry
}

function rockAndSnow() {
  let seed = 1261
  const values = Uint8Array.from({ length: 256 * 256 }, () =>
    (seed = Math.imul(seed, 1664525) + 1013904223) >>> 24)
  const map = new THREE.DataTexture(values, 256, 256, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  const material = new THREE.MeshLambertMaterial({ map })
  material.onBeforeCompile = shader => {
    // Drop the far end of the strip below the valley before recycling its rows.
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float ahead = cameraPosition.z - position.z;
      float relief = max(0., position.y - position.z * .265 - 8.);
      transformed.y -= smoothstep(116., 192., ahead) * (relief + 8.);
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '')
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        float slope = inverseTransformDirection(normal, viewMatrix).y;
        vec2 p = vMapUv / 256.;
        float gully = texture2D(map, p * vec2(.39, .16)).r;
        float fissure = texture2D(map, p * vec2(1.7, .52) + .008 * gully).r;
        float strata = texture2D(map, p * vec2(.8, 4.) + .009 * fissure).r;
        float grit = texture2D(map, p * 9.).r;
        float drift = .26 * (gully - .5) + .40 * (fissure - .5)
                    + .27 * (strata - .5) + .21 * (grit - .5);
        float snow = smoothstep(.68, .79, slope + drift);
        vec3 rock = vec3(.048, .052, .078) * (.12 + fissure * .66 + strata * .96 + grit * .45);
        diffuseColor.rgb = mix(rock, vec3(.57, .68, .86) * (.88 + grit * .24), snow)
                         * (.64 + .57 * gully);
      `)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float distanceFog = smoothstep(34., 204., vFogDepth);
          float valleyMist = smoothstep(137., 192., vFogDepth);
          vec3 haze = mix(vec3(.34, .41, .52), fogColor, valleyMist);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, .52 * distanceFog + .46 * valleyMist);
        #endif
      `)
  }
  return material
}

export function createRidges(scene: THREE.Object3D): Effect {
  const geometry = mountains()
  const mesh = new THREE.Mesh(geometry, rockAndSnow())
  mesh.name = 'Valley ridges'
  scene.add(mesh)
  function show(s: number, lookBack = false) {
    const row = Math.max(0, Math.floor((s - (lookBack ? 84 : 20) - start) / step))
    geometry.setDrawRange(row * indicesPerRow, Math.ceil((lookBack ? 98 : 210) / step) * indicesPerRow)
  }
  show(0)
  return { update: ({ rider, lookBack }) => show(rider.s, lookBack) }
}
