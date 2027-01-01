import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { batch, groundPatch } from './impacts.ts'
import { smokeTexture } from './smoke.ts'
import {
  AVALANCHE_DELAY, AVALANCHE_DURATION, CRACK_DELAY, TREE_DELAY, center, hazardX, heightAt,
  type Effect, type Frame, type Hazard, type Kind,
} from './world.ts'

const { smoothstep } = THREE.MathUtils

function noise(seed: number) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
}
const bankOf = (h: Hazard) => Math.sign(h.x - center(h.s))

type Model = { place(h: Hazard): void, update(h: Hazard, frame: Frame): void }

// Lend a few models to whichever hazards of this kind are near the rider.
// `place` runs once when a model moves to another hazard, `update` every frame.
function pool(scene: THREE.Scene, kind: Kind, build: (group: THREE.Group) => Model): Effect {
  function create() {
    const group = new THREE.Group()
    group.visible = false
    scene.add(group)
    return { group, model: build(group), target: undefined as Hazard | undefined }
  }
  const slots = [create()]
  return { update(frame) {
    const near = frame.hazards.filter(h => h.kind === kind
      && h.s > frame.rider.s - 18 && h.s < frame.rider.s + 175)
    while (slots.length < near.length) slots.push(create())
    for (const slot of slots) if (!near.includes(slot.target!)) {
      slot.target = undefined
      slot.group.visible = false
    }
    for (const h of near) {
      let slot = slots.find(slot => slot.target === h)
      if (!slot) {
        slot = slots.find(slot => !slot.target)!
        slot.target = h
        slot.model.place(h)
      }
      slot.group.visible = true
      slot.model.update(h, frame)
    }
  } }
}

function paint(geometry: THREE.BufferGeometry, tint: (x: number, y: number, z: number) => THREE.Color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  const { position } = g.attributes
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    tint(position.getX(i), position.getY(i), position.getZ(i)).toArray(colors, i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

// A scorched pine, twelve metres tall. Embers glow where the trunk gives way.
function pineGeometry() {
  const random = noise(77)
  const bark = new THREE.Color(0x2b1d1a), ember = new THREE.Color(1.6, .28, .02)
  const needles = new THREE.Color(0x2c6a4b), ash = new THREE.Color(0x1d2f2c), snow = new THREE.Color(0xf0f6ff)
  const color = new THREE.Color()
  const parts = [paint(new THREE.CylinderGeometry(.07, .34, 12, 9, 12).translate(0, 6, 0), (_x, y) =>
    color.copy(bark).lerp(ember, y < 1.1 ? random() * (1 - y / 1.3) : 0))]
  for (let tier = 0; tier < 11; tier++) {
    const t = tier / 10, radius = 2 - 1.6 * t, height = 2 - .8 * t
    const cone = new THREE.ConeGeometry(radius, height, 18, 3, true)
    const p = cone.attributes.position
    for (let i = 0; i < p.count; i++) {
      // Alternate long and short boughs, drooping at the tips.
      const reach = Math.hypot(p.getX(i), p.getZ(i)) / radius
      const bough = 1 + reach * (i % 2 ? .16 : -.34) + reach * .14 * Math.sin(i * 7.3 + tier)
      p.setXYZ(i, p.getX(i) * bough, p.getY(i) - reach * (i % 2 ? .42 : 0), p.getZ(i) * bough)
    }
    cone.rotateY(tier * 1.9).translate(0, 2.2 + 9.2 * t, 0)
    // Clumps of snow cling to some of the boughs.
    parts.push(paint(cone, (x, _y, z) => color.copy(needles).lerp(ash, 1 - Math.hypot(x, z) / radius)
      .lerp(snow, smoothstep(Math.sin(Math.atan2(z, x) * 5 + tier * 2.3), .25, .6) * smoothstep(Math.hypot(x, z) / radius, .25, .6))))
  }
  return mergeGeometries(parts)
}

function trees(scene: THREE.Scene) {
  const geometry = pineGeometry()
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
  return pool(scene, 'tree', group => {
    const zone = groundPatch(TREE_DELAY)
    const tree = new THREE.Mesh(geometry, material)
    tree.castShadow = tree.receiveShadow = true
    group.add(zone.mesh, tree)
    let side = 1, rest = 0
    return {
      place(h) {
        zone.place(h)
        side = bankOf(h)
        const root = h.x + side * 6, tip = h.x - side * 6
        const ground = heightAt(root, h.s)
        tree.position.set(root, ground - .1, -h.s)
        rest = Math.atan2(12, heightAt(tip, h.s) + .35 - ground)
        tree.rotation.y = 0
      },
      update(h, { t }) {
        const age = h.age - TREE_DELAY
        zone.age.value = age
        zone.mesh.visible = h.age >= 0 && age < 0
        // It shudders and leans first, then topples and bounces once.
        const warning = Math.max(0, h.age) / TREE_DELAY
        const fall = warning < .4 ? .05 * warning / .4 : .05 + .95 * ((warning - .4) / .6) ** 2.6
        const bounce = age > 0 ? .07 * Math.exp(-5 * age) * Math.abs(Math.sin(age * 9)) : 0
        const shudder = h.age >= 0 && age < 0 ? .012 * Math.sin(t * 47) : .008 * Math.sin(t * 1.3 + h.id)
        tree.rotation.z = side * (rest * Math.min(1, fall) - bounce + shudder)
      },
    }
  })
}

// Each row holds both banks and the middle of the fissure, so the shader can pull it open.
function cracks(scene: THREE.Scene) {
  return pool(scene, 'crack', group => {
    const steps = 72
    const geometry = new THREE.BufferGeometry()
    const position = new THREE.BufferAttribute(new Float32Array((steps + 1) * 4 * 3), 3)
    const middle = new THREE.BufferAttribute(position.array.slice(), 3)
    const edge = new THREE.BufferAttribute(new Float32Array((steps + 1) * 4), 1)
    const index: number[] = []
    for (let i = 0; i < steps; i++) for (let j = 0; j < 3; j++) {
      const a = i * 4 + j
      index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5)
    }
    geometry.setIndex(index)
    geometry.setAttribute('position', position)
    geometry.setAttribute('middle', middle)
    geometry.setAttribute('edge', edge)
    const open = { value: 0 }, heat = { value: 0 }
    const fissure = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { open, heat }, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: `
        attribute vec3 middle;
        attribute float edge;
        uniform float open;
        varying float v;
        varying vec3 at;
        void main() {
          v = edge;
          at = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(middle,position,open),1.);
        }`,
      // The rider looks down at the far wall. It fades from ice at the lip to lava light far below.
      fragmentShader: `
        uniform float heat;
        varying float v;
        varying vec3 at;
        void main() {
          float layers = .8 + .2*sin(v*31. + 2.*sin(at.x*2.3)) + .12*sin(at.x*9.);
          vec3 wall = mix(vec3(.004,.012,.035),vec3(.10,.34,.62)*layers,smoothstep(-.15,.95,v));
          wall += heat*vec3(1.1,.13,.01)*exp(-4.5*abs(v+.45));
          float lip = smoothstep(1.,1.04,abs(v));
          gl_FragColor = vec4(mix(wall,vec3(.80,.92,1.),lip),1.);
          #include <colorspace_fragment>
        }`,
    }))
    fissure.frustumCulled = false
    const zone = groundPatch(CRACK_DELAY)
    group.add(zone.mesh, fissure)
    return {
      place(h) {
        zone.place(h)
        const random = noise(h.id * 97 + 5)
        for (let i = 0; i <= steps; i++) {
          const t = 2 * i / steps - 1
          const x = h.x + t * h.rx
          const s = h.s + .5 * Math.sin(x * 1.1 + h.id) * (1 - t * t)
          const width = h.rs * Math.sqrt(1 - t * t) * (.78 + .3 * random())
          for (let j = 0; j < 4; j++) {
            // The far side is heaved up, so its wall faces the rider.
            const v = [-1.12, -1, 1, 1.5][j]
            const lift = [.1, .05, .1 + .5 * Math.sqrt(1 - t * t) * (.7 + .6 * random()), .03][j]
            position.setXYZ(i * 4 + j, x, heightAt(x, s + v * width) + lift, -(s + v * width))
            middle.setXYZ(i * 4 + j, x, heightAt(x, s) + .06, -s)
            edge.setX(i * 4 + j, v)
          }
        }
        position.needsUpdate = middle.needsUpdate = edge.needsUpdate = true
      },
      update(h, { t }) {
        const age = h.age - CRACK_DELAY
        zone.age.value = age
        zone.mesh.visible = h.age >= 0 && age < 0
        open.value = h.age < 0 ? .05 : .05 + .2 * smoothstep(h.age, 0, .5) + .75 * smoothstep(age, -.35, 0)
        heat.value = .75 + .25 * Math.sin(t * 5 + h.id)
      },
    }
  })
}

// Powder rolls down the bank around tumbling slabs, then settles and thins out.
function avalanches(scene: THREE.Scene) {
  const chunk = new THREE.IcosahedronGeometry(1, 1)
  const { position } = chunk.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const r = .84 + .2 * Math.sin(x * 9 + y * 5) + .14 * Math.cos(z * 11 - x * 4)
    position.setXYZ(i, x * r, y * r * .8, z * r)
  }
  const snow = new THREE.MeshLambertMaterial({ color: 0xe9f2ff, flatShading: true })
  return pool(scene, 'avalanche', group => {
    const zone = groundPatch(AVALANCHE_DELAY)
    const powder = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
      map: smokeTexture(), vertexColors: true, transparent: true, depthWrite: false,
    }), 150)
    const slabs = new THREE.InstancedMesh(chunk, snow, 46)
    slabs.frustumCulled = false
    slabs.castShadow = true
    slabs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    powder.mesh.renderOrder = 3
    group.add(zone.mesh, slabs, powder.mesh)
    const obj = new THREE.Object3D()
    return {
      place: zone.place,
      update(h, { camera, quality }) {
        const age = h.age - AVALANCHE_DELAY
        zone.age.value = age
        zone.mesh.visible = h.age >= 0 && age < 0
        const side = bankOf(h)
        const front = hazardX(h)
        const gather = smoothstep(h.age, 0, AVALANCHE_DELAY)
        const fade = 1 - smoothstep(age, AVALANCHE_DURATION - .3, AVALANCHE_DURATION + .8)
        const rolling = h.age < 0 ? 0 : 1 - smoothstep(age, .6, 1.2)
        slabs.count = 0
        for (let i = 0; i < slabs.instanceMatrix.count; i++) {
          const a = i * 2.4, reach = Math.sqrt((i + .5) / 46)
          const x = front + Math.cos(a) * h.rx * reach * .95
          const s = h.s + Math.sin(a) * h.rs * reach * .95
          const size = (.14 + .42 * Math.sin(i * 71) ** 4) * (age < 0 ? .5 + .5 * gather : 1)
          const hop = rolling * Math.abs(Math.sin(h.age * (5 + i % 4) + i)) * (age < 0 ? .3 * gather : 1.5)
          obj.position.set(x, heightAt(x, s) + size * .35 + hop, -s)
          obj.rotation.set(i + h.age * 2 * rolling, i * 3, side * (i + front * .9))
          obj.scale.set(size * 1.2, size, size * (.8 + .5 * Math.cos(i) ** 2))
          obj.updateMatrix()
          slabs.setMatrixAt(slabs.count++, obj.matrix)
        }
        slabs.instanceMatrix.needsUpdate = true
        if (h.age >= 0 && fade) {
          const count = Math.round(90 + 60 * quality)
          for (let i = 0; i < count; i++) {
            const a = i * 2.4, reach = Math.sqrt((i + .5) / count)
            const churn = (h.age * (.7 + .3 * Math.sin(i)) + i * .618) % 1
            // The cloud trails up the bank behind the front while it moves.
            const x = front + Math.cos(a) * h.rx * reach + side * rolling * churn * 5
            const s = h.s + Math.sin(a) * h.rs * reach
            const height = (age < 0 ? 1.3 * gather : 1.2 + 2.6 * rolling) * (1 - .55 * reach) * (.35 + churn)
            obj.position.set(x, heightAt(x, s) + .35 + height, -s)
            obj.quaternion.copy(camera.quaternion)
            obj.rotateZ(i * 1.9 + h.age * .8)
            obj.scale.setScalar((1.9 + 2.9 * churn) * (age < 0 ? .5 + .5 * gather : 1.2))
            const shade = .74 + .26 * Math.sin(i * 5.3) ** 2
            const alpha = Math.sin(Math.PI * churn) * fade * (age < 0 ? .7 * gather : .8)
            powder.add(obj, shade * .93, shade * .97, shade, alpha)
          }
        }
        powder.finish()
      },
    }
  })
}

// Cyan means safe to ride. The chevrons run uphill to downhill, over the lip.
function rampTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0c2740'
  ctx.fillRect(0, 0, 256, 256)
  ctx.lineWidth = 26
  ctx.lineJoin = 'miter'
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = ['#a5f7ff', '#42e1f4', '#1fb4d6'][i]
    ctx.beginPath()
    ctx.moveTo(44, 104 + i * 66)
    ctx.lineTo(128, 48 + i * 66)
    ctx.lineTo(212, 104 + i * 66)
    ctx.stroke()
  }
  ctx.fillStyle = '#e9fdff'
  ctx.fillRect(0, 0, 256, 14)
  ctx.fillRect(0, 0, 12, 256)
  ctx.fillRect(244, 0, 12, 256)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

function ramps(scene: THREE.Scene) {
  const deckMaterial = new THREE.MeshBasicMaterial({ map: rampTexture(), side: THREE.DoubleSide })
  const sideMaterial = new THREE.MeshLambertMaterial({ color: 0xcfe9ff, side: THREE.DoubleSide, flatShading: true })
  const flagMaterial = new THREE.MeshBasicMaterial({ color: 0x42e1f4, side: THREE.DoubleSide })
  const pole = new THREE.CylinderGeometry(.045, .045, 2.6, 8).translate(0, 1.3, 0)
  const flag = new THREE.BufferGeometry()
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.6, 0, 0, 1.85, 0, .95, 2.22, 0], 3))
  return pool(scene, 'ramp', group => {
    const rows = 8
    const deck = new THREE.PlaneGeometry(1, 1, 1, rows)
    const walls = new THREE.BufferGeometry()
    const wallPosition = new THREE.BufferAttribute(new Float32Array(rows * 3 * 6 * 3), 3)
    walls.setAttribute('position', wallPosition)
    const wall = new THREE.Mesh(walls, sideMaterial)
    wall.castShadow = true
    const flags = [-1, 1].map(side => {
      const mast = new THREE.Group()
      mast.add(new THREE.Mesh(pole, sideMaterial), new THREE.Mesh(flag, flagMaterial))
      mast.userData.side = side
      return mast
    })
    group.add(new THREE.Mesh(deck, deckMaterial), wall, ...flags)
    return {
      place(h) {
        // Follows the takeoff at full speed, so the board stays on the face.
        const rise = (f: number) => 1.45 * f * (1.25 - .25 * f)
        const at = (side: number, f: number, top: boolean) => {
          const x = h.x + side * h.rx, s = h.s + (2 * f - 1) * h.rs
          return [x, heightAt(x, s) + (top ? .04 + rise(f) : -.4), -s]
        }
        const { position } = deck.attributes
        for (let j = 0; j <= rows; j++) for (let i = 0; i < 2; i++) {
          const [x, y, z] = at(i * 2 - 1, 1 - j / rows, true)
          position.setXYZ(j * 2 + i, x, y, z)
        }
        position.needsUpdate = true
        deck.computeBoundingSphere()
        const quads: number[] = []
        const quad = (a: number[], b: number[], c: number[], d: number[]) => quads.push(...a, ...b, ...c, ...b, ...d, ...c)
        for (let j = 0; j < rows; j++) for (const side of [-1, 1]) {
          const f = j / rows, g = (j + 1) / rows
          quad(at(side, f, true), at(side, g, true), at(side, f, false), at(side, g, false))
        }
        quad(at(-1, 1, true), at(1, 1, true), at(-1, 1, false), at(1, 1, false))
        wallPosition.array.fill(0)
        wallPosition.array.set(quads)
        wallPosition.needsUpdate = true
        walls.computeVertexNormals()
        walls.computeBoundingSphere()
        for (const mast of flags) {
          const x = h.x + mast.userData.side * (h.rx + .3), s = h.s + h.rs
          mast.position.set(x, heightAt(x, s), -s)
        }
      },
      update(_h, { t }) {
        for (const mast of flags) mast.rotation.y = .25 * Math.sin(t * 5 + mast.userData.side)
      },
    }
  })
}

// Everything on the trail besides lava, vents, falling rocks and people.
export function createObstacles(scene: THREE.Scene): Effect {
  const effects = [trees(scene), cracks(scene), avalanches(scene), ramps(scene)]
  return { update(frame) { for (const effect of effects) effect.update(frame) } }
}
