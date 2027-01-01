import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  DataTexture, DynamicDrawUsage, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter,
  Vector3, Quaternion, CatmullRomCurve3, TubeGeometry, SphereGeometry, Object3D,
  MeshBasicMaterial, PlaneGeometry, CanvasTexture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { createFace, type FaceLook } from './face.ts'
import { heightAt, type Effect, type Rider } from './world.ts'

const cyan = 0x02dfe5, glacier = 0x75fff9, teal = 0x0293b7, deep = 0x074b79
const rubber = 0x0c1128, coal = 0x192442, slate = 0x2d3f66, weave = 0x486188
const frost = 0xe0fbff, brass = 0xf3bd74, steel = 0x89b3ce
const up = new Vector3(0, 1, 0)
const tau = Math.PI * 2
type Point = [number, number, number]
type Ring = [y: number, width: number, depth: number, color: number, z?: number, x?: number]

// Maps a color the parts are built with to the one to use instead.
type Dye = Map<number, number>
const jacketColors = [cyan, teal, deep], trimColors = [glacier, frost], shellColors = [rubber, coal, slate, weave]
const hairColors = [0x803119, 0xd67a42, 0x7d3019, 0x6a2e19, 0xb75c2d, 0x883519, 0xa34821, 0xd57336, 0x82351b, 0xf59852, 0x632616]
const lensColors = [0xff8024, 0xffc532, 0xffed96, 0xff7812, 0xe2330c, 0x9f2141, 0x421f38]

// How one of the other people differs from the heroine. Colors are hex.
export type Look = {
  jacket: number, trim: number, pants: number, hat: number, board: number, lens: number, hair: number
  face: FaceLook
  height: number, girth: number // relative to the heroine
  beanie: boolean, braid: boolean, beard: boolean, pack: boolean
  goofy: boolean // rides and waves mirrored
  tempo: number // waving speed
}

// Repaint a family of shades around `to`, keeping how much lighter or darker each one is than `from`.
function shades(family: number[], from: number, to: number): [number, number][] {
  const brightness = (hex: number) => { const c = new Color(hex); return .3 * c.r + .6 * c.g + .1 * c.b }
  return family.map(hex => [hex, new Color(to).multiplyScalar(Math.min(1.6, brightness(hex) / brightness(from))).getHex()])
}

// Bake each rigid part into a single indexed mesh, including all its trim and hardware.
class Part {
  private p: number[] = []
  private n: number[] = []
  private c: { hex: number, gain: number }[] = []
  private i: number[] = []

  add(g: BufferGeometry, tint: number | ((v: Vector3, i: number) => number), gain = 1) {
    const off = this.p.length / 3
    const v = new Vector3()
    const { position, normal } = g.attributes
    for (let k = 0; k < position.count; k++) {
      v.fromBufferAttribute(position, k)
      this.p.push(v.x, v.y, v.z)
      this.n.push(normal.getX(k), normal.getY(k), normal.getZ(k))
      this.c.push({ hex: typeof tint === 'number' ? tint : tint(v, k), gain })
    }
    const idx = g.index
    for (let k = 0; k < (idx?.count ?? position.count); k++) this.i.push(off + (idx ? idx.getX(k) : k))
    g.dispose()
  }

  oval(color: number, [x, y, z]: Point, [w, h, d]: Point, tilt = 0) {
    this.add(new SphereGeometry(1, 16, 10).scale(w, h, d).rotateX(tilt).translate(x, y, z), color)
  }

  box(color: number, [x, y, z]: Point, [w, h, d]: Point, r = .006, tilt = 0, roll = 0) {
    const g = r <= .006 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, r)
    this.add(g.rotateX(tilt).rotateZ(roll).translate(x, y, z), color)
  }

  cord(color: number, r: number, ...points: Point[]) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    this.add(new TubeGeometry(curve, points.length * 3, r, 5), color)
  }

  // Vary the fabric circumference and level of each fold around the garment.
  loft(rings: Ring[], fold = 0, count = 24, hemRise = 0) {
    const p: number[] = [], idx: number[] = []
    rings.forEach(([y, w, d, , z = 0, x = 0], j) => {
      for (let k = 0; k < count; k++) {
        const a = k * tau / count
        const wave = fold * Math.sin(Math.PI * j / (rings.length - 1))
        const b = 1 + wave * (.045 * Math.sin(5 * a + j * 1.7) + .022 * Math.sin(8 * a - j))
        const rise = hemRise * Math.max(0, (.125 - y) / .226) * (Math.cos(a) ** 4 + 1.62 * Math.max(0, -Math.sin(a)))
        p.push(x + w * Math.cos(a) * b, y + rise + wave * .009 * Math.sin(3 * a + .74 * j), z + d * Math.sin(a) * b)
        if (j) {
          const i = j * count + k, next = j * count + (k + 1) % count
          idx.push(i - count, i, next, i - count, next, next - count)
        }
      }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.add(g, (_, i) => rings[Math.floor(i / count)][3])
  }

  mount(parent: Object3D, material: MeshStandardMaterial, dye?: Dye) {
    const g = new BufferGeometry()
    const color = new Color()
    const colors = this.c.flatMap(({ hex, gain }) => color.setHex(dye?.get(hex) ?? hex).multiplyScalar(gain).toArray())
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new Float32BufferAttribute(colors, 3))
    if (material.map) {
      const uv = []
      for (let k = 0; k < this.p.length; k += 3) {
        const [x, y, z] = [this.p[k], this.p[k + 1], this.p[k + 2]]
        uv.push((x + .71 * z) * 4, (y - .38 * z) * 4)
      }
      g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    }
    g.setIndex(this.i)
    const mesh = new Mesh(g, material)
    parent.add(mesh)
    return mesh
  }
}

function snowboard() {
  const part = new Part()
  // Separate top, edge and running surface preserve sharp metal rails at the sidecut.
  const stations = 96
  for (let face = 0; face < 4; face++) {
    const p: number[] = [], idx: number[] = []
    for (let j = 0; j <= stations; j++) {
      const t = 2 * j / stations - 1
      const end = Math.max(0, (Math.abs(t) - .74) / .26)
      const width = (.128 + .033 * t * t) * Math.sqrt(Math.max(0, 1 - end ** 5))
      const h = .004 + .087 * end ** 2 + .004 * Math.cos(t * Math.PI)
      for (let k = 0; k <= 1; k++) {
        const u = 2 * k - 1
        const v = face === 0 ? u : face === 1 ? -u : face === 2 ? 1 : -1
        const depth = face === 0 ? 1 : face === 1 ? 0 : face === 2 ? (1 - u) / 2 : (1 + u) / 2
        const slash = Math.min(1, (1 - Math.abs(t)) * 6) * .045 * v
        p.push(t * .835 - slash, h + depth * .016, v * width)
        const i = j * 2 + k
        if (j && k) idx.push(i - 3, i - 2, i, i - 3, i, i - 1)
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    part.add(g, (_, i) => {
      if (face === 1) return cyan
      if (face >= 2) return steel
      const a = .835 * Math.abs(2 * Math.floor(i / 2) / stations - 1)
      if (a > .74 || a > .56 && a < .61) return glacier
      if (a > .68 || a > .50 && a < .53) return frost
      if (a < .14) return a < .045 ? cyan : slate
      return rubber
    })
  }
  return part
}

function boot() {
  const b = new Part()
  b.box(coal, [0, .037, 0], [.156, .028, .256], .011)
  b.box(weave, [0, .058, -.005], [.126, .027, .314], .012)
  b.box(rubber, [0, .079, -.006], [.127, .032, .31], .015)
  b.box(coal, [0, .104, -.025], [.12, .074, .26], .03)
  b.oval(coal, [0, .152, .046], [.067, .108, .083], -.2)
  b.box(rubber, [0, .154, .122], [.129, .207, .036], .017, -.19)
  b.box(slate, [0, .18, .139], [.111, .133, .013], .006, -.19)
  b.box(cyan, [0, .225, .142], [.079, .013, .008], .003, -.19)
  b.box(weave, [0, .129, -.112], [.136, .043, .048], .013, .29)
  b.box(slate, [0, .172, -.029], [.15, .043, .08], .018, -.78)
  for (const q of [-1, 1]) {
    b.box(coal, [q * .03, .17, .15], [.016, .07, .009], .004, -.19, q * .17)
    b.box(rubber, [q * .068, .088, .027], [.017, .081, .173], .008, -.33)
    b.box(steel, [q * .075, .144, -.025], [.013, .038, .046], .005, -.61)
    b.box(brass, [q * .082, .148, -.02], [.007, .01, .032], .002, -.61)
  }
  return b
}

// Climbing pack with chest strap, compression webbing, top haul loop and tool loops.
function climbingPack(b: Part) {
  b.cord(weave, .01, [-.116, .352, -.146], [0, .35, -.17], [.116, .352, -.146])
  b.box(rubber, [.02, .35, -.17], [.039, .026, .016])
  b.box(glacier, [.02, .35, -.18], [.013, .018, .006])
  b.box(rubber, [0, .302, .15], [.284, .397, .133], .055, .045)
  b.box(coal, [0, .31, .192], [.255, .36, .144], .062, .046)
  b.box(slate, [0, .298, .236], [.204, .257, .079], .036, .045)
  b.box(coal, [0, .275, .25], [.187, .188, .061], .025, .04)
  b.cord(rubber, .01, [-.045, .474, .185], [-.03, .527, .185], [.03, .527, .185], [.045, .474, .185])
  for (const q of [-1, 1]) {
    b.cord(rubber, .006, [q * .103, .147, .216], [q * .122, .302, .22], [q * .093, .442, .233], [0, .459, .245])
    for (const y of [.205, .35]) {
      b.box(rubber, [q * .129, y, .197], [.027, .03, .131], .009)
      b.box(weave, [q * .115, y, .255], [.048, .032, .014], .005)
      b.box(rubber, [q * .113, y, .264], [.024, .022, .009], .002)
    }
    b.cord(steel, .003, [q * .103, .344, .266], [q * .068, .327, .285], [-q * .076, .252, .286], [q * .071, .205, .282], [q * .099, .201, .264])
    b.box(frost, [q * .012, .396, .275], [.009, .041, .005], .002, 0, q * .61)
    b.box(cyan, [q * .079, .15, .253], [.016, .045, .012], .004, .38, q * .12)
  }
}

function jacket(pack: boolean) {
  const b = new Part()
  b.loft([
    [.126, 0, 0, coal], [-.101, .209, .168, deep], [-.087, .216, .176, teal],
    [-.063, .217, .174, cyan], [.004, .198, .148, cyan], [.028, .197, .149, glacier],
    [.047, .18, .139, teal], [.083, .175, .142, cyan], [.117, .16, .128, teal],
    [.173, .154, .12, cyan], [.223, .169, .131, glacier], [.239, .167, .133, cyan],
    [.31, .189, .151, cyan, -.013], [.39, .196, .143, cyan, -.007], [.449, .199, .124, glacier],
    [.489, .176, .111, frost], [.505, .111, .084, teal], [.51, 0, 0, deep],
  ], 1, 24, .085)
  b.loft([[.125, .165, .132, rubber], [.137, .167, .133, coal], [.178, .165, .131, slate], [.18, .158, .129, rubber]])
  b.cord(deep, .006, [0, .041, -.171], [0, .086, -.152], [0, .21, -.136], [0, .33, -.171], [0, .5, -.107])
  for (const q of [-1, 1]) {
    if (pack) b.cord(coal, .026, [q * .103, .34, .138], [q * .137, .495, .056], [q * .14, .48, -.063], [q * .107, .337, -.143], [q * .147, .169, -.059])
    if (pack) b.box(rubber, [q * .117, .376, -.133], [.056, .085, .022], .009, .13, -q * .17)
    b.cord(deep, .004, [q * .157, .183, .022], [q * .179, .32, .033], [q * .174, .435, .062])
    b.cord(teal, .004, [q * .153, .065, -.094], [q * .145, .092, -.091], [q * .139, .119, -.067])
  }
  b.box(slate, [0, .156, -.132], [.074, .041, .018], .006)
  b.box(steel, [0, .156, -.143], [.044, .017, .007], .003)
  if (pack) climbingPack(b)
  // Gathered hood over the shoulder harness.
  b.loft([[.407, .078, .08, teal, .086], [.445, .13, .112, teal, .082],
    [.471, .163, .135, cyan, .062], [.498, .169, .157, glacier, .03],
    [.523, .145, .144, teal, .035], [.55, .141, .133, cyan, .032], [.56, .125, .124, glacier, .035],
    [.548, .104, .11, deep], [.535, 0, 0, rubber]], .8)
  return b
}

function pushOff(rider: Rider) {
  const t = rider.mode === 'title' || rider.mode === 'won' ? 0 : Math.min(1, rider.time * 2.5)
  return t * t * (3 - 2 * t)
}

export function boardYaw(rider: Rider) {
  if (rider.mode === 'title') return .4
  const heading = Math.atan2(rider.vx, Math.max(rider.speed, 9))
  const speed = Math.min(1, Math.max(0, (rider.speed - 12) / 8))
  const jump = Math.min(1, rider.air * 1.65)
  const spin = -(rider.spin ?? 0) * tau
  return .4 + spin + pushOff(rider) * (.32 + .43 * speed - heading - .13 * rider.lean + .22 * rider.tuck - .33 * jump)
}

// A full beard along the jaw, with a moustache. Leaves the mouth free.
function beard(b: Part) {
  b.oval(0x883519, [0, -.049, -.101], [.064, .036, .046])
  for (const q of [-1, 1]) {
    b.oval(0x803119, [q * .055, -.027, -.083], [.037, .037, .044])
    b.oval(0x6a2e19, [q * .086, .014, -.062], [.02, .05, .032])
    b.cord(0x883519, .008, [q * .004, .016, -.154], [q * .022, .014, -.15], [q * .038, .002, -.137])
  }
}

// Ribbed knit hat with a bobble.
function beanie(b: Part) {
  b.loft([[.086, .104, .117, coal], [.088, .119, .134, glacier], [.108, .124, .139, glacier],
    [.128, .123, .138, glacier], [.131, .117, .132, slate], [.165, .114, .129, slate],
    [.198, .099, .112, slate], [.224, .072, .082, slate], [.243, .036, .042, slate], [.248, 0, 0, slate]], .5, 40)
  b.oval(glacier, [0, .262, 0], [.041, .039, .041])
  b.cord(0x803119, .011, [.07, .09, -.105], [.03, .101, -.13], [-.03, .101, -.13], [-.07, .09, -.105])
}

function helmet(look?: Look) {
  const b = new Part()
  b.oval(coal, [0, -.024, .012], [.089, .119, .084])
  if (look?.beard) beard(b)
  if (look?.beanie) {
    beanie(b)
    return b
  }
  b.oval(rubber, [0, .106, -.013], [.105, .106, .108])
  b.loft([[.098, .099, .11, rubber], [.105, .121, .137, rubber],
    [.11, .125, .142, slate], [.128, .126, .145, coal], [.166, .119, .137, coal],
    [.198, .1, .116, slate], [.219, .07, .08, slate], [.232, .033, .045, slate], [.235, 0, 0, slate]])
  // Strap, shell lip and retaining clip.
  b.loft([[.102, .123, .14, rubber], [.106, .128, .145, glacier], [.11, .129, .146, frost],
    [.126, .13, .149, steel], [.129, .129, .147, rubber]])
  b.box(rubber, [0, .102, .148], [.034, .065, .012], .006)
  b.box(steel, [0, .105, .155], [.02, .012, .006], .002)
  // Side-swept fringe tucked just beneath the helmet.
  b.cord(0x803119, .012, [.05, .121, -.123], [.022, .112, -.14], [-.044, .104, -.131], [-.079, .083, -.103], [-.094, .046, -.078])
  b.cord(0xd67a42, .003, [.035, .115, -.149], [-.033, .104, -.148], [-.069, .089, -.126], [-.092, .057, -.093])
  b.cord(0x7d3019, .012, [.042, .118, -.131], [.07, .097, -.118], [.088, .081, -.095], [.094, .047, -.075])
  b.cord(0xd67a42, .003, [.045, .115, -.141], [.073, .097, -.129], [.089, .08, -.107], [.095, .052, -.089])
  for (const q of [-1, 1]) {
    if (!look || look.braid) {
      b.cord(0x6a2e19, .013, [q * .09, .09, -.074], [q * .094, .039, -.057], [q * .083, -.018, -.039], [q * .106, -.065, -.011])
      b.cord(0xb75c2d, .004, [q * .092, .058, -.075], [q * .086, .022, -.065], [q * .089, -.021, -.048], [q * .099, -.038, -.053])
      b.cord(0x883519, .01, [q * .089, .011, -.064], [q * .102, -.056, -.076], [q * .118, -.101, -.087], [q * .109, -.154, -.105])
      b.cord(0xd67a42, .004, [q * .092, .021, -.066], [q * .105, -.042, -.085], [q * .124, -.105, -.097], [q * .111, -.15, -.113], [q * .117, -.17, -.122])
    }
    b.oval(coal, [.098 * q, .049, .007], [.023, .06, .063])
    b.box(rubber, [q * .126, .1, -.02], [.016, .049, .06], .007)
    b.box(cyan, [q * .136, .1, -.02], [.004, .028, .009], .002, .45)
    for (const z of [-.046, .044]) {
      b.box(rubber, [q * .045, .218, z], [.016, .008, .053], .004, z * 4.5, -q * .33)
    }
    b.cord(rubber, .004, [q * .089, .176, .08], [q * .072, .165, .11], [q * .033, .159, .136])
  }
  return b
}

function goggles() {
  const b = new Part()
  b.oval(rubber, [0, .091, -.081], [.126, .062, .077])
  // Cylindrical mirrored lens. The top rim catches sunset, the bottom reflects snow.
  const p: number[] = [], idx: number[] = []
  const bands = lensColors
  for (let j = 0; j < bands.length; j++) {
    for (let k = 0; k <= 32; k++) {
      const t = (k - 16) / 16, a = t * 1.22
      const u = j / (bands.length - 1)
      p.push(.134 * Math.sin(a), .093 + .051 * (2 * u - 1) * (1 - .46 * t ** 4) + .018 * (1 - u) * Math.exp(-t*t*62),
        -.049 - .131 * Math.cos(a) + .005 * (2*u-1) ** 2)
      const i = j * 33 + k
      if (j && k) idx.push(i - 34, i - 1, i, i - 34, i, i - 33)
    }
  }
  const lens = new BufferGeometry()
  lens.setAttribute('position', new Float32BufferAttribute(p, 3))
  lens.setIndex(idx)
  lens.computeVertexNormals()
  b.add(lens, (_, i) => bands[Math.floor(i / 33)], 2.25)
  return b
}

// Plait the strands once along +Z, then bend them together around a moving spine.
// The fixed distances between successive frames keep the braid from stretching.
function createBraid(head: Mesh, torso: Mesh, dye?: Dye) {
  const part = new Part()
  const plait = .718, length = .868
  const colors = [0xa34821, 0xd57336, 0x82351b]
  for (let strand = 0; strand < 3; strand++) {
    const path = []
    for (let j = 0; j <= 56; j++) {
      const t = j / 56, phase = t * tau * 4.65 + strand * tau / 3
      const taper = 1 - .41 * t
      path.push(new Vector3(.029 * Math.cos(phase) * taper, .015 * Math.sin(2 * phase) * taper, plait * t))
    }
    const curve = new CatmullRomCurve3(path)
    const strandMesh = new TubeGeometry(curve, 100, .021, 7)
    const p = strandMesh.attributes.position
    for (let j = 0; j < p.count; j++) {
      const t = Math.floor(j / 8) / 100
      const v = curve.getPointAt(t)
      const radius = 1 - .39 * t
      p.setXYZ(j, v.x + (p.getX(j) - v.x) * radius, v.y + (p.getY(j) - v.y) * radius, v.z + (p.getZ(j) - v.z) * radius)
    }
    part.add(strandMesh, (_, i) => i % 8 === 3 ? 0xf59852 : colors[strand])
    const q = strand - 1
    part.cord(colors[strand], .009, [q * .009, 0, plait], [q * .013, 0, plait + .05], [q * .02, q * .011, plait + .10], [q * .022 - .008, -.005, length - .013 * Math.abs(q)])
  }
  part.oval(0x632616, [0, 0, .006], [.05, .039, .048])
  part.oval(teal, [0, 0, plait], [.036, .031, .022])
  part.oval(glacier, [0, 0, plait + .009], [.035, .031, .009])
  const hair = part.mount(head, new MeshStandardMaterial({ vertexColors: true, roughness: .55 }), dye)
  hair.position.set(0, .057, .108)
  hair.frustumCulled = false
  const { position, normal } = hair.geometry.attributes
  if (position instanceof Float32BufferAttribute) position.setUsage(DynamicDrawUsage)
  if (normal instanceof Float32BufferAttribute) normal.setUsage(DynamicDrawUsage)
  const rest = position.clone(), normals = normal.clone()
  const steps = 42
  // At rest the plait lies over the shoulder strap, clear of the collar and pack.
  const drape = new CatmullRomCurve3([
    new Vector3(-.045, .607, .054), new Vector3(-.151, .585, .07),
    new Vector3(-.192, .552, -.047), new Vector3(-.165, .491, -.149),
    new Vector3(-.12, .36, -.224), new Vector3(-.131, .226, -.201),
    new Vector3(-.15, .091, -.169), new Vector3(-.178, -.015, -.188),
  ])
  const shoulder = new Quaternion()
  const spine = Array.from({ length: steps + 1 }, (_, j) => ({
    rest: drape.getTangentAt(j / steps),
    origin: new Vector3(), x: new Vector3(), y: new Vector3(), z: new Vector3(),
  }))
  const point = new Vector3(), tangent = new Vector3()
  return (r: Rider, time: number, riding: number) => {
    const wind = Math.min(1, r.speed / 24)
    shoulder.copy(head.quaternion).invert().multiply(torso.quaternion)
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, f = spine[j]
      const sway = .12 * Math.sin(time * 3.2 - 3 * t) + wind * .12 * Math.sin(time * 7.6 - 5 * t)
      const yaw = -.74 + t * (sway - .39 * r.lean)
      const rise = .18 - (.92 - .32 * wind) * Math.min(1, t * 1.65)
        + t * (wind * .16 * Math.sin(time * 11 - 6 * t) - .035 * r.vy)
      tangent.set(Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise))
      f.z.copy(f.rest).applyQuaternion(shoulder)
      f.z.x += t * t * sway * .41
      f.z.lerp(tangent, riding)
      f.z.y += 1.45 * riding * (1 - riding)
      f.z.normalize()
      f.x.crossVectors(j ? spine[j - 1].y : up, f.z).normalize()
      f.y.crossVectors(f.z, f.x)
      if (j) f.origin.copy(spine[j - 1].origin).addScaledVector(f.z, length / steps)
    }
    for (let i = 0; i < position.count; i++) {
      const j = Math.max(0, Math.min(steps, Math.round(rest.getZ(i) * steps / length)))
      const f = spine[j]
      point.copy(f.origin).addScaledVector(f.x, rest.getX(i)).addScaledVector(f.y, rest.getY(i))
        .addScaledVector(f.z, rest.getZ(i) - j * length / steps)
      tangent.copy(f.x).multiplyScalar(normals.getX(i)).addScaledVector(f.y, normals.getY(i)).addScaledVector(f.z, normals.getZ(i))
      position.setXYZ(i, point.x, point.y, point.z)
      normal.setXYZ(i, tangent.x, tangent.y, tangent.z)
    }
    position.needsUpdate = normal.needsUpdate = true
  }
}

function pants(upper: boolean, side: number) {
  const b = new Part()
  if (upper) {
    b.loft([
      [-.052, 0, 0, rubber], [-.022, .081, .085, coal], [.012, .099, .11, slate],
      [.056, .105, .111, slate], [.094, .107, .118, coal], [.119, .115, .121, slate],
      [.16, .111, .126, slate], [.28, .112, .128, slate], [.344, .095, .115, coal],
      [.396, .082, .098, coal], [.414, .066, .085, coal], [.425, 0, 0, rubber],
    ], 1.3, 18)
    b.box(coal, [side * .111, .228, .006], [.041, .174, .149], .018)
    b.box(weave, [side * .133, .287, .006], [.012, .045, .153], .005)
    b.box(steel, [side * .14, .278, .059], [.005, .012, .025], .002)
  } else {
    b.loft([
      [-.045, .079, .09, rubber], [-.04, .098, .112, coal], [-.016, .099, .117, slate],
      [.049, .09, .099, coal], [.072, .102, .115, slate], [.092, .089, .097, coal],
      [.132, .096, .107, slate], [.156, .091, .101, slate], [.223, .096, .107, slate],
      [.274, .089, .103, coal], [.299, .096, .103, weave], [.317, .091, .096, coal],
      [.354, .102, .108, slate], [.387, .101, .103, coal], [.421, .074, .076, coal], [.44, 0, 0, coal],
    ], 1.1, 18)
    b.cord(coal, .004, [side * .096, -.027, .011], [side * .09, .124, .006], [side * .093, .245, .009], [side * .096, .351, .012])
  }
  return b
}

function sleeve(upper: boolean, q: number) {
  const b = new Part()
  if (upper) {
    b.loft([
      [-.061, 0, 0, teal], [-.038, .064, .071, teal], [.021, .085, .087, cyan],
      [.054, .081, .083, teal], [.07, .092, .092, glacier], [.099, .084, .087, cyan],
      [.14, .093, .098, cyan], [.234, .101, .106, cyan], [.264, .101, .105, glacier], [.276, .1, .104, frost], [.291, .1, .103, frost],
      [.334, .084, .084, glacier], [.362, .047, .049, cyan], [.37, 0, 0, teal],
    ], 1, 18)
    b.box(deep, [q * .092, .192, 0], [.018, .129, .093], .009)
    b.box(deep, [q * .102, .206, -.03], [.007, .08, .008], .003)
    b.box(frost, [q * .102, .222, .008], [.006, .012, .037], .002, -.35)
  } else {
    b.loft([
      [-.021, .061, .059, rubber], [.003, .075, .072, teal], [.029, .071, .07, cyan],
      [.046, .066, .068, teal], [.079, .084, .083, glacier], [.099, .078, .077, cyan],
      [.136, .087, .083, cyan], [.197, .088, .085, cyan], [.222, .082, .081, teal],
      [.25, .091, .085, cyan], [.281, .081, .078, cyan], [.315, .059, .053, teal], [.329, 0, 0, teal],
    ], .9, 18)
    b.loft([[-.046, .063, .056, rubber], [-.024, .069, .067, coal], [.009, .074, .074, rubber], [.014, .072, .073, slate]])
    b.oval(coal, [0, -.081, .004], [.054, .102, .061], -.16)
    b.oval(coal, [-q * .033, -.077, -.052], [.027, .054, .03], .57)
    b.oval(rubber, [-q * .035, -.105, -.07], [.024, .027, .026], .42)
    b.oval(rubber, [0, -.134, .017], [.049, .05, .051], -.1)
    b.oval(slate, [q * .043, -.083, .004], [.015, .062, .043], -.16)
    b.box(steel, [q * .058, -.082, .005], [.003, .008, .041], .001, -.23)
    b.box(glacier, [q * .069, -.009, .007], [.009, .015, .034], .003)
  }
  return b
}

function contactShadow(scene: Object3D) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  function blob(x: number, y: number, w: number, h: number, strength: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(w, h)
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    fill.addColorStop(0, 'rgba(0,0,0,' + strength + ')')
    fill.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = fill
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  blob(128, 128, 128, 39, .87)
  blob(70, 128, 59, 38, .72)
  blob(186, 128, 59, 38, .72)
  blob(128, 128, 106, 83, .55)
  const mat = new MeshBasicMaterial({ color: 0x0a1631, map: new CanvasTexture(canvas), transparent: true, depthWrite: false })
  const shadow = new Mesh(new PlaneGeometry(2.07, 1.7).rotateX(-Math.PI / 2), mat)
  scene.add(shadow)
  return shadow
}

// Fine ripstop texture stays attached to each panel as the joints move.
function shellMaterial() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const grid = i % 8 === 0 || Math.floor(i / size) % 8 === 0
    const noise = (Math.imul(i ^ ((i * 43) >> 3), 0x369dea0f) >>> 24) / 255
    const shade = 205 + 50 * noise - (grid ? 23 : 0)
    pixels.set([shade, shade, shade, 255], i * 4)
  }
  const map = new DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return new MeshStandardMaterial({
    vertexColors: true, color: new Color(1.58, 1.44, 1.34), roughness: .78,
    map, bumpMap: map, bumpScale: .002,
  })
}

// Draws the heroine, or someone else when given a look. Others keep waving at the finish.
export function createRider(scene: Object3D, look?: Look): Effect {
  const mirror = look?.goofy ? -1 : 1
  const hair = look && shades(hairColors, 0xa34821, look.hair)
  const dye: Dye | undefined = look && new Map([
    ...shades(jacketColors, cyan, look.jacket), ...trimColors.map(hex => [hex, look.trim] as const), ...hair!,
  ])
  const pantsDye = look && new Map(shades(shellColors, slate, look.pants))
  const hatDye = look && new Map([...dye!, ...shades([slate, coal], slate, look.hat)])
  const boardDye = look && new Map([...shades([cyan], cyan, look.board), [glacier, look.trim] as const])
  const lensDye = look && new Map(shades(lensColors, 0xff7812, look.lens))
  const fabric = shellMaterial()
  const hard = new MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .08 })
  const slope = new Group(), stance = new Group()
  slope.name = 'Snowboarder'
  if (look) slope.scale.set(mirror * look.height, look.height, look.height)
  scene.add(slope)
  slope.add(stance)
  const deck = snowboard().mount(stance, hard, boardDye)
  const torso = jacket(look?.pack ?? true).mount(deck, fabric, dye)
  const head = helmet(look).mount(deck, look?.beanie ? fabric : hard, hatDye)
  // Small people have relatively large heads.
  head.scale.setScalar(look ? 1.015 * look.height ** -.45 : 1.015)
  if (look) torso.scale.set(look.girth, 1, look.girth)
  const blink = createFace(head, look?.face)
  const visor = goggles().mount(head, hard, lensDye)
  const animateBraid = look && !look.braid ? undefined : createBraid(head, torso, dye)
  const shadow = contactShadow(scene)

  const hips = new Part()
  hips.oval(coal, [0, -.024, 0], [.193, .129, .152])
  const pelvis = hips.mount(deck, fabric, pantsDye)
  const limbs = [-1, 1].map(q => {
    const shoe = boot().mount(deck, hard, dye)
    shoe.position.x = q * .264
    shoe.rotation.y = -q * (q > 0 ? .34 : .18)
    const ankle = new Vector3(0, .165, .029).applyQuaternion(shoe.quaternion).add(shoe.position)
    const limb = {
      q, ankle,
      thigh: pants(true, q).mount(deck, fabric, pantsDye),
      shin: pants(false, q).mount(deck, fabric, pantsDye),
      upper: sleeve(true, q).mount(torso, fabric, dye),
      lower: sleeve(false, q).mount(torso, fabric, dye),
    }
    for (const mesh of [limb.upper, limb.lower]) mesh.scale.set(.84, 1, .86)
    for (const mesh of [limb.thigh, limb.shin]) mesh.scale.set(.91, 1, .92)
    return limb
  })

  const normal = new Vector3(), along = new Vector3(), across = new Vector3()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const yawRotation = new Quaternion(), boardRotation = new Quaternion()
  function span(mesh: Mesh, start: Vector3, end: Vector3, length: number) {
    mesh.position.copy(start)
    along.subVectors(end, start)
    mesh.scale.y = along.length() / length
    mesh.quaternion.setFromUnitVectors(up, along.normalize())
  }

  slope.traverse(object => {
    object.castShadow = object !== visor
    object.receiveShadow = object.name !== 'Face'
  })
  let previousAir = 0, landing = 0, lastRun = -1, finishAge = 0
  return {
    update({ rider: r, t, dt, runId, camera }) {
      const { x, s, air, lean, tuck } = r
      const riding = pushOff(r)
      const yaw = boardYaw(r)
      finishAge = r.mode === 'won' ? finishAge + dt : 0
      const jump = Math.min(1, air * 1.65)
      const hit = Math.max(0, (r.invulnerable - .64) * 1.96)
      if (runId !== lastRun) {
        previousAir = landing = 0
        lastRun = runId
      }
      if (previousAir > 0 && !air) landing = 1
      previousAir = air
      landing *= Math.exp(-dt * 9)
      const pulse = Math.sin(t * 2.4)
      const chatter = (1 - riding) * .007 * pulse + riding * (.009 * Math.sin(s * .57) + .008 * Math.cos(s * .81)) * (1 - jump)
      const crouch = Math.min(1.3, .92 * tuck + .47 * Math.abs(lean) + .71 * jump + .87 * landing + .47 * hit)
      const lift = .847 - .102 * riding - .138 * crouch
      const bank = lean * .255 + jump * .16
      const leanOver = .131 + .259 * riding + crouch * .34
      const twist = -.234 + .023 * pulse - .296 * riding - .22 * tuck + .18 * lean + .27 * jump

      normal.set(heightAt(x - .25, s) - heightAt(x + .25, s), .5,
        heightAt(x, s + .25) - heightAt(x, s - .25)).normalize()
      slope.position.set(x, heightAt(x, s), -s)
      slope.quaternion.setFromUnitVectors(up, normal)
      stance.rotation.y = yaw
      deck.rotation.set(bank, 0, jump * (.11 + r.vy * .022))
      shadow.position.copy(slope.position).addScaledVector(normal, .011)
      shadow.quaternion.copy(slope.quaternion).multiply(yawRotation.setFromAxisAngle(up, mirror * yaw))
      // Seat the downhill edge on curved snow. Sample both ends of the running
      // surface and the camber, leaving the upturned tips free above the snow.
      boardRotation.setFromAxisAngle(up, yaw).multiply(deck.quaternion)
      let contact = 0
      if (jump < 1) {
        contact = -Infinity
        for (let i = -1; i <= 1; i++) {
          for (let j = -1; j <= 1; j += 2) {
            a.set(i * .594, i === 0 ? .008 : .0015, j * (i === 0 ? .128 : .145))
              .applyQuaternion(boardRotation)
            a.x *= mirror
            a.applyQuaternion(slope.quaternion).add(slope.position)
            contact = Math.max(contact, heightAt(a.x, -a.z) - a.y)
          }
        }
      }
      deck.position.y = air + (1 - jump) * contact * normal.y
      shadow.material.opacity = .83 / (1 + 1.8 * air)
      shadow.scale.setScalar(1 + .26 * air)

      pelvis.position.set(.073 - .034 * riding - .045 * lean + .048 * tuck, lift + chatter, .069 + .048 * riding + crouch * .058 + .055 * lean)
      pelvis.rotation.y = twist * .45
      torso.position.copy(pelvis.position)
      torso.rotation.set(-leanOver + .11 * lean + .12 * hit, twist, .049 - .127 * riding - .07 * lean + .16 * hit, 'YXZ')
      head.position.set(0, .561 - .009 * riding, -.047).applyQuaternion(torso.quaternion).add(torso.position)
      const gaze = r.mode === 'title' || r.mode === 'won'
        ? -.4 - Math.atan2(mirror * (camera.position.x - x), -s - camera.position.z) + .043 * pulse : -.69
      const glance = (1 - riding) * gaze + riding * (-yaw - Math.atan2(r.vx, Math.max(r.speed, 9)) + .065 * Math.sin(t * 1.7))
      head.rotation.set(-.088 + .141 * riding - .1 * crouch, glance, .09 * (1 - riding) + .043 * pulse - .1 * lean, 'YXZ')

      const angle = .62 * (1 - riding)
      visor.rotation.x = angle
      visor.position.set(0, .102 * (1 - Math.cos(angle)) + .005 - .016 * riding, -.102 * Math.sin(angle))
      blink(t)
      animateBraid?.(r, t, riding)

      for (const { q, ankle, thigh, shin, upper, lower } of limbs) {
        // Solve a two-link leg to keep the feet planted even on landing.
        a.set(q * .106, -.015, 0).applyQuaternion(pelvis.quaternion).add(pelvis.position)
        along.subVectors(a, ankle)
        const d = along.length()
        along.normalize()
        across.set(q * .32 + .115, 0, -1)
        across.addScaledVector(along, -across.dot(along)).normalize()
        const h = (d * d + .382 ** 2 - .416 ** 2) / (2 * d)
        b.copy(ankle).addScaledVector(along, h).addScaledVector(across, Math.sqrt(Math.max(0, .382 ** 2 - h * h)))
        span(shin, ankle, b, .382)
        span(thigh, b, a, .416)

        // Counterbalance the edge pressure with the trailing shoulder and hand.
        const trail = q < 0 ? 1 : 0
        const reach = .38 + .31 * riding + .28 * jump - .49 * tuck + .13 * Math.abs(lean) + .25 * hit
        const sway = .07 * Math.sin(2.9 * t + q) + q * .27 * lean
        const angle = reach + .14 * trail + sway
        a.set(q * .182, .422, .001)
        b.set(q * Math.sin(angle), -Math.cos(angle), .35 * trail - .11 - leanOver * .22 + .59 * tuck)
        c.set(q * (.23 + .66 * reach), -.72 + .52 * reach + sway + .22 * jump, -.93 + .25 * trail - .35 * leanOver + .31 * tuck)
        if (riding < 1) {
          // Rest weight over the leading binding with the back elbow drawn out.
          if (trail) {
            b.lerp(across.set(-.66, -.83, .43 + sway), 1 - riding)
            c.lerp(across.set(-.35, -.76 + sway, -.72), 1 - riding)
          } else {
            b.lerp(across.set(.48, -.82, .24 + sway), 1 - riding)
            c.lerp(across.set(.86, -.24 + sway, -.55), 1 - riding)
            if (finishAge) {
              const raise = Math.min(1, finishAge * 2.8)
              const wave = look ? Math.sin(t * look.tempo) : Math.sin(finishAge * 9) * Math.exp(-.6 * finishAge)
              b.lerp(across.set(.83, .14 + .09 * pulse, -.19), raise)
              c.lerp(across.set(.14 + wave * .63, .93, -.34), raise)
            }
          }
        }
        b.normalize().multiplyScalar(.288).add(a)
        c.normalize().multiplyScalar(.255).add(b)
        span(upper, b, a, .309)
        span(lower, c, b, .275)
      }
    },
  }
}
