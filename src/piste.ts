import * as THREE from 'three'
import { center, HALF_WIDTH, heightAt, LENGTH, type Effect } from './world.ts'

const spacing = 250
// The top row holds the banner. The other three hold 20 distances and one pennant.
const atlasHeight = 1024
function tile(index: number) {
  return { x: index % 7 * 288, y: (1 + Math.floor(index / 7)) * 256 }
}
const pennant = tile(20)

function fabric() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = atlasHeight
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#28d7ef'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#142635'
  for (const y of [6, 236]) ctx.fillRect(0, y, 2048, 14)
  ctx.fillStyle = '#081b2a'
  ctx.textAlign = 'center'
  ctx.font = '900 202px Arial, sans-serif'
  ctx.fillText('FINISH', 1024, 201)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(1024, 128)
    ctx.scale(side, 1)
    for (let x = 485; x < 800; x += 118) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 65, -77)
      ctx.lineTo(x + 122, -77)
      ctx.lineTo(x + 57, 0)
      ctx.lineTo(x + 122, 77)
      ctx.lineTo(x + 65, 77)
      ctx.fill()
    }
    for (let row = 0; row < 6; row++) {
      ctx.fillRect(873 + (row % 2) * 35, -105 + row * 35, 35, 35)
      ctx.fillRect(943 + (row % 2) * 35, -105 + row * 35, 35, 35)
    }
    ctx.restore()
  }

  for (let i = 0; i < Math.floor(LENGTH / spacing); i++) {
    const { x, y } = tile(i)
    ctx.fillStyle = '#232730'
    ctx.fillRect(x, y + 24, 288, 204)
    ctx.fillStyle = '#d7fbff'
    ctx.font = '900 108px Arial, sans-serif'
    ctx.fillText(String((i + 1) * spacing), x + 144, y + 166, 248)
  }
  ctx.fillStyle = '#303137'
  ctx.fillRect(pennant.x + 36, pennant.y, 21, 256)
  ctx.fillStyle = '#c1f8ff'
  ctx.fillRect(pennant.x + 62, pennant.y, 11, 256)
  for (let i = 0; i < 32000; i++) {
    ctx.fillStyle = i % 2 ? '#f5e1bb2e' : '#281e222c'
    ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 8, 1)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function flareTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  glow.addColorStop(0, '#ffffed')
  glow.addColorStop(.045, '#fff0a7')
  glow.addColorStop(.1, '#ff5618d0')
  glow.addColorStop(.32, '#ff331165')
  glow.addColorStop(1, '#ff190000')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 128, 128)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function createPiste(scene: THREE.Object3D): Effect {
  const edge = HALF_WIDTH + .65
  const finish = LENGTH
  const markers: { s: number, x: number, y: number, height: number, gate: boolean }[] = []
  function mark(s: number, side: number, gate = false) {
    const x = center(s) + side * edge
    const y = heightAt(x, s)
    const height = s === finish ? heightAt(center(s), s) + 10 - y : gate ? 3.65 : 2.45
    markers.push({ s, x, y, height, gate })
  }
  for (let s = 0; s < finish; s += spacing) {
    if (s) for (const side of [-1, 1]) mark(s, side, true)
    for (const offset of [49, 122, 189]) {
      if (s + offset < LENGTH - 35) mark(s + offset, offset === 122 ? -1 : 1)
    }
  }
  for (const side of [-1, 1]) mark(finish, side, finish % spacing === 0)

  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.96, 1, 1, 10),
    new THREE.MeshLambertMaterial(), markers.length * 6)
  poles.frustumCulled = false
  const matrix = new THREE.Matrix4()
  const color = new THREE.Color()
  function tube(x: number, y: number, s: number, radius: number, height: number, tint: number) {
    matrix.makeScale(radius, height, radius).setPosition(x, y + height / 2, -s)
    poles.setMatrixAt(poles.count, matrix)
    poles.setColorAt(poles.count++, color.setHex(tint))
  }

  const cloth = new THREE.BufferGeometry()
  const capacity = markers.length * 36 + 122
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
  const uv = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2)
  cloth.setAttribute('position', positions)
  cloth.setAttribute('color', colors)
  cloth.setAttribute('uv', uv)
  const indices: number[] = []
  const flags: { start: number, x: number, top: number, s: number }[] = []
  let vertex = 0
  function panel(x: number, top: number, s: number, width: number, height: number,
    segments: number, u: number, v: number, w: number, h: number, sag = 0) {
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const fold = Math.sin(i * 1.7)
      const light = .94 + .1 * fold
      const y = top - sag * Math.sin(Math.PI * t)
      if (i) indices.push(vertex - 2, vertex - 1, vertex, vertex, vertex - 1, vertex + 1)
      for (let row = 0; row <= 1; row++) {
        positions.setXYZ(vertex, x + width * t, y - height * row, -s + .1 + .045 * fold)
        colors.setXYZ(vertex, light, light, light)
        uv.setXY(vertex++, (u + w * t) / 2048, 1 - (v + h * row) / atlasHeight)
      }
    }
  }

  const spans = markers.map(({ x, y, height, s, gate }) => {
    const start = indices.length
    if (s === finish) {
      if (x < center(s)) panel(x, y + height - .14, s, edge * 2, 2.55, 60, 2, 2, 2044, 252, .59)
    } else {
      flags.push({ start: vertex, x, top: y + height - .08, s })
      panel(x, y + height, s, 1.6, .69, 12, pennant.x + 4, pennant.y + 4, 280, 248)
    }
    if (gate) {
      const label = tile(s / spacing - 1)
      panel(x - .87, y + 2.69, s - .11, 1.74, 1.38, 4, label.x + 3, label.y + 4, 282, 244)
    }
    return { start, end: indices.length }
  })
  cloth.setIndex(indices)
  const mesh = new THREE.Mesh(cloth, new THREE.MeshBasicMaterial({
    map: fabric(), vertexColors: true, side: THREE.DoubleSide,
  }))
  mesh.frustumCulled = false
  scene.add(poles, mesh)

  const glow = new THREE.SpriteMaterial({
    map: flareTexture(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  })
  const flares = [-1, 1].map(side => {
    const flare = new THREE.Sprite(glow)
    const x = center(finish) + side * edge
    flare.position.set(x, heightAt(x, finish) + 1.1, -finish + .38)
    scene.add(flare)
    return flare
  })

  let first = -1, last = -1
  function place(s: number) {
    const a = markers.findIndex(m => m.s >= s - 20)
    let b = markers.length - 1
    while (b >= 0 && markers[b].s > s + 185) b--
    if (a === first && b === last) return
    first = a
    last = b
    poles.count = 0
    if (a < 0 || b < a) {
      cloth.setDrawRange(0, 0)
      return
    }
    cloth.setDrawRange(spans[a].start, spans[b].end - spans[a].start)
    for (let i = a; i <= b; i++) {
      const { x, y, s, height } = markers[i]
      const radius = s === finish ? .145 : .055
      tube(x, y - .35, s, radius, height + .35, 0x1ecae9)
      for (const h of [.3, .56, .88]) tube(x, y + h * height, s, radius * 1.04, height * .083, 0x292a30)
      tube(x, y + height * .38, s, radius * 1.05, height * .053, 0xe1e0cf)
      if (s === finish) tube(x, y - .15, s - .38, .076, 1.25, 0x393e42)
    }
    poles.instanceMatrix.needsUpdate = true
    poles.instanceColor!.needsUpdate = true
  }
  place(0)
  return { update({ rider, t }) {
    place(rider.s)
    positions.clearUpdateRanges()
    for (const { start, x, top, s } of flags) {
      if (s < rider.s - 20 || s > rider.s + 185) continue
      positions.addUpdateRange(start * 3, 26 * 3)
      for (let i = 0; i <= 12; i++) {
        const f = i / 12
        const phase = i * .82 - t * 9 + s
        const y = top + f * (.09 * Math.sin(phase) - .17)
        const z = -s + f * (.2 * Math.cos(phase) - .4)
        const k = start + i * 2
        positions.setXYZ(k, x + f * 1.65, y, z)
        positions.setXYZ(k + 1, x + f * 1.65, y - .7 + .57 * f, z + .08 * f)
      }
    }
    if (positions.updateRanges.length) positions.needsUpdate = true
    glow.opacity = THREE.MathUtils.smoothstep(rider.s, finish - 155, finish - 58)
    flares.forEach((flare, i) => {
      flare.visible = glow.opacity > 0
      const size = 6 + .57 * Math.sin(t * 37 + i * 3)
      flare.scale.set(size, size * 1.35, 1)
    })
  } }
}
