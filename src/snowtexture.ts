import * as THREE from 'three'

const size = 512

export function snowTextures(): { color: THREE.Texture, normal: THREE.Texture, drifts: THREE.Texture } {
  let seed = 89129
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // Wrap the lattice itself so warped ridges also continue across tile edges.
  function noise(width: number, height: number) {
    const grid = Float32Array.from({ length: width * height }, () => random() * 2 - 1)
    return (u: number, v: number) => {
      const x = u * width, y = v * height
      const i = Math.floor(x), j = Math.floor(y)
      const left = i & (width - 1), right = (i + 1) & (width - 1)
      const a = (j & (height - 1)) * width, b = ((j + 1) & (height - 1)) * width
      const fx = x - i, fy = y - j
      const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy)
      const top = grid[a + left] * (1 - tx) + grid[a + right] * tx
      const bottom = grid[b + left] * (1 - tx) + grid[b + right] * tx
      return top * (1 - ty) + bottom * ty
    }
  }

  const drift = noise(4, 4), gust = noise(16, 8)
  const powder = noise(16, 4), ripple = noise(64, 16), grooves = noise(256, 16)
  const crust = noise(128, 128)
  const heights = new Float32Array(size * size)
  const albedo = new Uint8ClampedArray(size * size * 4)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = y * size + x
      const wind = drift(u, v)
      const across = u + .027 * wind + .005 * gust(u, v)
      const bank = powder(across, v)
      const wave = ripple(across, v)
      const crest = Math.max(0, 1 - 2 * Math.abs(wave))
      const streak = grooves(u + .007 * wind, v)
      const ice = crust(u, v)
      const grain = random() - .5
      const ash = Math.max(0, random() - .993) * 14500

      // Heights in texels, with sharper crests where the wind packs the snow.
      heights[i] = 1.65 * bank + .29 * wave + .19 * crest * crest
        + .10 * streak + .14 * ice + .24 * grain
      const light = 5 * bank + 4 * wave + 3 * crest + 5 * streak + 5 * ice + 14 * grain - ash
      albedo[4 * i] = 240 + light
      albedo[4 * i + 1] = 244 + light
      albedo[4 * i + 2] = 247 + light * .85
      albedo[4 * i + 3] = 255
    }
  }

  const mask = size - 1
  // Heights are in texels, so the slopes stay the same at any tile size.
  function relief(heights: Float32Array) {
    const normals = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = 4 * (y * size + x)
        const dx = heights[y * size + ((x - 1) & mask)] - heights[y * size + ((x + 1) & mask)]
        const dy = heights[((y - 1) & mask) * size + x] - heights[((y + 1) & mask) * size + x]
        const scale = 127.5 / Math.sqrt(dx * dx + dy * dy + 4)
        normals[i] = Math.round(127.5 + dx * scale)
        normals[i + 1] = Math.round(127.5 + dy * scale)
        normals[i + 2] = Math.round(127.5 + 2 * scale)
        normals[i + 3] = 255
      }
    }
    return texture(normals)
  }

  // Large soft drifts. Sliding each crest downwind by its own height leaves a long
  // ramp on the windward side and a steep face in the lee.
  const mound = noise(8, 8), swell = noise(16, 16)
  const rise = (u: number, v: number) => mound(u, v) + .45 * swell(u, v)
  const drifts = new Float32Array(size * size)
  for (let i = 0; i < drifts.length; i++) {
    const u = i % size / size, v = Math.floor(i / size) / size
    drifts[i] = 10 * rise(u - .035 * rise(u, v) + 1, v)
  }

  function texture(bytes: Uint8Array) {
    const map = new THREE.DataTexture(bytes, size, size)
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 8
    map.needsUpdate = true
    return map
  }

  const color = texture(new Uint8Array(albedo.buffer))
  color.colorSpace = THREE.SRGBColorSpace
  return { color, normal: relief(heights), drifts: relief(drifts) }
}
