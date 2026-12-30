import * as THREE from 'three'
import { center, heightAt, route, type Effect } from './world.ts'
import { snowTextures } from './snowtexture.ts'

const stripLength = 32
const rows = 48
const columns = 96
const stride = columns + 1
const { smoothstep } = THREE.MathUtils

function hash(x: number, y: number) {
  let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 2246822519)
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296
}

function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1)
  const a = hash(i, j) * (1 - u) + hash(i + 1, j) * u
  const b = hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u
  return a * (1 - v) + b * v
}

function stripGeometry() {
  const geometry = new THREE.BufferGeometry()
  const count = stride * (rows + 1)
  for (const name of ['position', 'normal', 'color', 'uv']) {
    const size = name === 'uv' ? 2 : 3
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size))
  }
  const indices = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * stride + i, b = a + stride
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  geometry.setIndex(indices)
  return geometry
}

function shapeStrip(geometry: THREE.BufferGeometry, strip: number) {
  const { position, normal, color, uv } = geometry.attributes
  for (let j = 0; j <= rows; j++) {
    const s = strip * stripLength + j * stripLength / rows
    const mid = center(s)
    for (let i = 0; i <= columns; i++) {
      const k = j * stride + i
      const d = (i - columns / 2) * .5
      const x = mid + d
      position.setXYZ(k, x, heightAt(x, s), -s)

      // Sample across strip boundaries so adjacent strips share exactly the same normals.
      const nx = heightAt(x - .25, s) - heightAt(x + .25, s)
      const nz = heightAt(x, s + .25) - heightAt(x, s - .25)
      const scale = 1 / Math.sqrt(nx * nx + .25 + nz * nz)
      normal.setXYZ(k, nx * scale, .5 * scale, nz * scale)

      const drift = noise(x * .11, s * .075) - .5
      const wind = x + s * .23 + drift * 2.4
      uv.setXY(k, (x + drift * 1.6) / 7, (s + .45 * Math.sin(wind * .43)) / 7)

      // Ash settles in streaks along the banks. Broken shade extends from the sunward rim.
      const streak = noise(wind * .9, s * .16)
      const bank = smoothstep(Math.abs(d) + drift * 5 + streak, 9, 20)
      const shade = smoothstep(d + 9 * drift + streak, 6, 14)
      const light = (1 + drift * .15 + (streak - .5) * .09) * (1 - bank * (.28 + .51 * streak))
      color.setXYZ(k, light * (.88 - .48 * shade), light * (.96 - .36 * shade), light * (1 - .16 * shade))
    }
  }
  for (const attribute of Object.values(geometry.attributes)) attribute.needsUpdate = true
  geometry.computeBoundingSphere()
}

export function createTerrain(scene: THREE.Scene): Effect {
  const { color, normal } = snowTextures()
  const material = new THREE.MeshPhongMaterial({
    map: color, normalMap: normal, vertexColors: true,
    specular: 0x474852, shininess: 42,
  })
  const ashZ = { value: 55 }
  material.onBeforeCompile = shader => {
    shader.uniforms.ashZ = ashZ
    shader.vertexShader = 'uniform float ashZ;\n' + shader.vertexShader.replace('#include <color_vertex>', `
      #include <color_vertex>
      float shadow = smoothstep(-18., -1., position.z - ashZ + 1.8*sin(position.x*.53));
      vColor.rgb *= mix(vec3(1.), vec3(.16,.18,.23), shadow);
    `)
  }

  // Recycle only the strip behind the camera as the rider advances.
  const strips = Array.from({ length: 10 }, () => {
    const mesh = new THREE.Mesh(stripGeometry(), material)
    mesh.receiveShadow = true
    scene.add(mesh)
    return { geometry: mesh.geometry, index: NaN }
  })
  let first = NaN, level = route.level
  function place(s: number) {
    if (level !== route.level) {
      level = route.level
      first = NaN
      for (const strip of strips) strip.index = NaN
    }
    const start = Math.floor((s - 84) / stripLength)
    if (start === first) return
    first = start
    for (let i = start; i < start + strips.length; i++) {
      const strip = strips[THREE.MathUtils.euclideanModulo(i, strips.length)]
      if (strip.index === i) continue
      shapeStrip(strip.geometry, i)
      strip.index = i
    }
  }
  place(0)
  return { update({ rider }) {
    ashZ.value = rider.ash - rider.s
    place(rider.s)
  } }
}
