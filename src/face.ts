import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Float32BufferAttribute, Mesh,
  MeshStandardMaterial, SRGBColorSpace, Vector3, type Object3D,
} from 'three'

export type FaceLook = { shade: string, light: string, brow: string, iris: [string, string], lashes: boolean }
const heroine: FaceLook = {
  shade: '#db865f', light: '#ffca9f', brow: '#6d3025', iris: ['#72e0ce', '#167b83'], lashes: true,
}

// Coordinates on the face are in millimetres, measured up from the mouth.
// Three expressions share one atlas, so blinking never uploads a new texture.
function faceAtlas(look: FaceLook) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 384 * 3
  const ctx = canvas.getContext('2d')!
  const dot = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  function tint(x: number, y: number, w: number, h: number, color: string) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(w, h)
    const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    wash.addColorStop(0, color)
    wash.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = wash
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  function fill(color: string, path: string) {
    ctx.fillStyle = color
    ctx.fill(new Path2D(path))
  }

  for (const [frame, open] of [1, .53, 0].entries()) {
    ctx.setTransform(1.6, 0, 0, -1.6, 256, frame * 384 + 288)
    ctx.fillStyle = look.shade
    ctx.fillRect(-160, -60, 320, 240)
    tint(0, 45, 154, 179, look.light + 'ff')
    tint(0, 13, 104, 85, look === heroine ? '#ffd1abcc' : look.light + 'cc')
    tint(0, 24, 21, 14, '#ec6f5bad')
    tint(0, 31, 8, 4, look === heroine ? '#fff0d6df' : '#fff0d640')
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.scale(side, 1)
      tint(57, 25, 43, 26, look === heroine ? '#f3545f98' : '#e0485050')
      if (look === heroine) tint(57, 32, 24, 9, '#ffa088af')
      tint(43, 71, 41, 28, '#a4423b66')
      if (look === heroine) for (const [x, y, r] of [[37, 29, 1.35], [52, 23, 1.55], [47, 32, 1.1], [66, 25, 1.2], [60, 32, 1.7], [74, 31, 1.25]]) {
        dot(x, y, r, '#9c4939ac')
      }
      tint(8, 21, 5, 2.5, '#a54932ca')
      fill(look.brow, 'M15 87 Q43 106 73 85 Q46 95 19 81 Q15 81 15 87')
      ctx.translate(42, 56)
      if (open) {
        ctx.scale(1, open)
        ctx.save()
        const eye = new Path2D('M-25 -5 C-23 23 14 29 27 9 C23 -16 -6 -24 -25 -5')
        ctx.clip(eye)
        ctx.fillStyle = '#fffbef'
        ctx.fillRect(-28, -25, 57, 57)
        dot(-2, 1, 18, '#2b1923')
        const iris = ctx.createLinearGradient(0, -15, 0, 13)
        iris.addColorStop(0, look.iris[0])
        iris.addColorStop(.4, look.iris[1])
        iris.addColorStop(1, '#1a2336')
        ctx.fillStyle = iris
        ctx.beginPath()
        ctx.arc(-2, 1, 15, 0, Math.PI * 2)
        ctx.fill()
        dot(-2, 3, 10.6, '#160f1f')
        dot(-2 + side * 6, 10, 4.7, '#fffef3')
        dot(-2 - side * 7, -5, 2.2, '#cfffff')
        ctx.restore()
        fill('#301627', look.lashes ? 'M-26 -6 C-24 13 -15 23 1 24 Q17 25 26 15 L34 20 Q33 14 28 9 L33 10 Q28 5 24 4 C16 22 -17 22 -26 -6'
          : 'M-26 -6 C-24 13 -15 22 1 22 Q17 22 28 7 C16 18 -17 18 -26 -6')
        fill('#9c4a49', 'M-19 -10 Q4 -25 22 -3 Q9 -23 -19 -10')
      } else {
        fill('#361823', 'M-25 3 Q-3 -13 31 5 Q26 -1 19 -3 Q-9 -16 -25 3')
      }
      ctx.restore()
    }
    tint(0, -11, 24, 6, '#b14b4870')
    fill('#bc4448', 'M-33 9 Q-13 3 0 5 Q15 3 33 9 Q2 -34 -33 9')
    fill('#551c2d', 'M-33 9 Q0 -2 33 9 Q0 -26 -33 9')
    fill('#fffbec', 'M-25 7 Q0 0 26 7 Q9 -8 -20 2 Z')
    fill('#ff9b94', 'M-9 -9 Q0 -11 11 -8 Q1 -14 -9 -9')
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.repeat.y = 1 / 3
  return map
}

export function createFace(parent: Object3D, look = heroine) {
  // The profile runs from chin to hairline. Sculpt the bridge, nose, cheeks
  // and sockets directly into the surface, so highlights follow head motion.
  const profile = new CatmullRomCurve3([
    new Vector3(0, -.048, 0), new Vector3(.039, -.042, .038),
    new Vector3(.07, -.022, .064), new Vector3(.092, .01, .083),
    new Vector3(.102, .042, .096), new Vector3(.101, .078, .1),
    new Vector3(.095, .116, .092), new Vector3(.078, .143, .075),
    new Vector3(0, .163, 0),
  ])
  const position: number[] = [], uv: number[] = [], index: number[] = []
  const spot = (x: number, y: number) => Math.exp(-x*x - y*y)
  const columns = 72, rows = 48
  for (let j = 0; j <= rows; j++) {
    const { x: width, y, z: depth } = profile.getPoint(j / rows)
    for (let i = 0; i <= columns; i++) {
      const a = (2 * i / columns - 1) * Math.PI
      const nose = .012 * spot(a / .136, (y - .026) / .011) + .006 * spot(a / .115, (y - .043) / .024)
      const cheek = .005 * spot((Math.abs(a)-.55) / .30, (y - .023) / .024)
      const socket = .003 * spot((Math.abs(a)-.42) / .24, (y - .057) / .019)
      const z = -.047 - .047 * Math.exp(-((y + .052) ** 2) / .0027)
      position.push(width * Math.sin(a), y, z - depth * Math.cos(a) - nose - cheek + socket)
      uv.push(.5 + a / 3.2, (y + .06) / .24)
      if (i && j) {
        const k = j * (columns + 1) + i
        index.push(k - columns - 2, k - 1, k, k - columns - 2, k, k - columns - 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const map = faceAtlas(look)
  const skin = new MeshStandardMaterial({
    map, roughness: .78, emissive: 0xffe6dc, emissiveMap: map, emissiveIntensity: .34,
  })
  const face = new Mesh(geometry, skin)
  face.name = 'Face'
  parent.add(face)
  return (time: number) => {
    const age = (time + 1.48) % 8.3
    const blink = Math.min(Math.abs(age - 3.9), Math.abs(age - 7.24))
    map.offset.y = blink < .046 ? 0 : blink < .09 ? 1/3 : 2/3
  }
}
