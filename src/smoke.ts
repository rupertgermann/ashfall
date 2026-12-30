import * as THREE from 'three'

let cached: THREE.DataTexture | undefined

export function smokeTexture(): THREE.Texture {
  if (cached) return cached

  const size = 256
  const depth = new Float32Array(size * size)
  const pixels = new Uint8Array(size * size * 4)
  let seed = 8135
  const grid = Float32Array.from({ length: 65536 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  })

  function noise(x: number, y: number) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const i = (ix + 256 * iy) & 65535
    const a = grid[i] * (1 - u) + grid[(i + 1) & 65535] * u
    const b = grid[(i + 256) & 65535] * (1 - u) + grid[(i + 257) & 65535] * u
    return a * (1 - v) + b * v
  }

  for (let i = 0; i < depth.length; i++) {
    const x = (i % size + .5) / size * 2 - 1
    const y = (Math.floor(i / size) + .5) / size * 2 - 1
    const r2 = x * x + y * y
    if (r2 >= 1) continue

    // Warp the noise lattice, then rotate each octave to avoid aligned ridges.
    let u = 4 * x + .35 * noise(3 * x, 3 * y)
    let v = 4 * y + .35 * noise(3 * x + 17, 3 * y)
    let billows = 0
    for (let gain = .24; gain > .009; gain *= .56) {
      billows += gain * noise(u, v)
      const next = 1.6 * u - 1.23 * v + 31
      v = 1.23 * u + 1.6 * v
      u = next
    }
    depth[i] = Math.max(0, .61 - r2 + billows) * Math.min(1, (1 - r2) * 4)
  }

  // Sample toward the upper-right light at two scales for folds and broad shadows.
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i]
    const slope = d - (depth[i + 2 * size + 2] ?? 0)
    const relief = d - (depth[i + 10 * size + 8] ?? 0)
    const light = THREE.MathUtils.clamp(.89 - .62 * d + .95 * slope + .77 * relief, .21, 1)
    pixels[4 * i] = pixels[4 * i + 1] = pixels[4 * i + 2] = Math.round(255 * light)
    pixels[4 * i + 3] = Math.round(255 * (1 - Math.exp(-6 * d * d - 2 * d)))
  }

  cached = new THREE.DataTexture(pixels, size, size)
  cached.generateMipmaps = true
  cached.minFilter = THREE.LinearMipmapLinearFilter
  cached.magFilter = THREE.LinearFilter
  cached.needsUpdate = true
  return cached
}
