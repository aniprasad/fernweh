import * as THREE from 'three'

export interface CoastField {
  readonly texture: THREE.DataTexture
  readonly bounds: THREE.Vector4
  readonly elevation: (x: number, z: number) => number
  shoreDistance(x: number, z: number): number
  nudgeOffshore(x: number, z: number, minClearance: number): [number, number] | null
}

const GRID = 320
const MIN_X = -4600
const MIN_Z = -5400
const SPAN = 8800
const CELL = SPAN / (GRID - 1)
const INF = 1e9

// Felzenszwalb-Huttenlocher 1D squared Euclidean distance transform.
function edt1d(
  input: Float32Array,
  output: Float32Array,
  n: number,
  v: Int32Array,
  z: Float32Array,
) {
  let k = 0
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  for (let q = 1; q < n; q++) {
    let s = ((input[q] + q * q) - (input[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = ((input[q] + q * q) - (input[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const d = q - v[k]
    output[q] = d * d + input[v[k]]
  }
}

function computeDistanceMetres(heights: Float32Array): Float32Array {
  const n = GRID
  const tmp = new Float32Array(n * n)
  const out = new Float32Array(n * n)
  const colIn = new Float32Array(n)
  const colOut = new Float32Array(n)
  const v = new Int32Array(n)
  const z = new Float32Array(n + 1)

  // Distance to nearest land cell (elevation > 0.05 m).
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      colIn[y] = heights[y * n + x] > 0.05 ? 0 : INF
    }
    edt1d(colIn, colOut, n, v, z)
    for (let y = 0; y < n; y++) tmp[y * n + x] = colOut[y]
  }
  for (let y = 0; y < n; y++) {
    const row = tmp.subarray(y * n, (y + 1) * n)
    edt1d(row, colOut, n, v, z)
    for (let x = 0; x < n; x++) {
      out[y * n + x] = Math.sqrt(colOut[x]) * CELL
    }
  }
  return out
}

// Compute smoothed nearby land height (cliff/headland proximity) via separable box blur.
function computeCliffField(heights: Float32Array): Float32Array {
  const n = GRID
  const pos = new Float32Array(n * n)
  for (let i = 0; i < pos.length; i++) pos[i] = Math.max(0, heights[i])
  const horiz = new Float32Array(n * n)
  const out = new Float32Array(n * n)
  const r = 6 // ~165 m radius
  const win = 2 * r + 1

  for (let y = 0; y < n; y++) {
    const row = y * n
    let sum = pos[row] * (r + 1)
    for (let x = 1; x <= r; x++) sum += pos[row + Math.min(n - 1, x)]
    for (let x = 0; x < n; x++) {
      horiz[row + x] = sum / win
      const addIdx = Math.min(n - 1, x + r + 1)
      const subIdx = Math.max(0, x - r)
      sum += pos[row + addIdx] - pos[row + subIdx]
    }
  }
  for (let x = 0; x < n; x++) {
    let sum = horiz[x] * (r + 1)
    for (let y = 1; y <= r; y++) sum += horiz[Math.min(n - 1, y) * n + x]
    for (let y = 0; y < n; y++) {
      out[y * n + x] = sum / win
      const addIdx = Math.min(n - 1, y + r + 1)
      const subIdx = Math.max(0, y - r)
      sum += horiz[addIdx * n + x] - horiz[subIdx * n + x]
    }
  }
  return out
}

function sampleGrid(grid: Float32Array, gx: number, gz: number): number {
  const cx = THREE.MathUtils.clamp(gx, 0, GRID - 1.001)
  const cz = THREE.MathUtils.clamp(gz, 0, GRID - 1.001)
  const x0 = Math.floor(cx)
  const z0 = Math.floor(cz)
  const fx = cx - x0
  const fz = cz - z0
  const i00 = z0 * GRID + x0
  const i10 = i00 + 1
  const i01 = i00 + GRID
  const i11 = i01 + 1
  const a = grid[i00] + (grid[i10] - grid[i00]) * fx
  const b = grid[i01] + (grid[i11] - grid[i01]) * fx
  return a + (b - a) * fz
}

export function buildCoastField(
  elevation: (x: number, z: number) => number,
  sunDir: THREE.Vector3,
): CoastField {
  const heights = new Float32Array(GRID * GRID)
  let hasBathymetry = false
  for (let iz = 0; iz < GRID; iz++) {
    const wz = MIN_Z + iz * CELL
    for (let ix = 0; ix < GRID; ix++) {
      const wx = MIN_X + ix * CELL
      const h = elevation(wx, wz)
      if (!Number.isFinite(h)) throw new Error(`Invalid Rio elevation at ${wx}, ${wz}.`)
      heights[iz * GRID + ix] = h
      if (h < -2.5) hasBathymetry = true
    }
  }

  const distMetres = computeDistanceMetres(heights)
  const cliffField = computeCliffField(heights)

  // Ray-march soft late-afternoon mountain shadows onto sea level along sunDir.
  const sunHoriz = Math.hypot(sunDir.x, sunDir.z)
  const stepDist = 52
  const stepGX = (sunDir.x / Math.max(1e-4, sunHoriz)) * (stepDist / CELL)
  const stepGZ = (sunDir.z / Math.max(1e-4, sunHoriz)) * (stepDist / CELL)
  const stepRise = (Math.max(0.08, sunDir.y) / Math.max(1e-4, sunHoriz)) * stepDist
  const steps = 28

  const rgba = new Uint8Array(GRID * GRID * 4)
  for (let iz = 0; iz < GRID; iz++) {
    for (let ix = 0; ix < GRID; ix++) {
      const idx = iz * GRID + ix
      const h = heights[idx]
      const d = distMetres[idx]
      const rNorm = THREE.MathUtils.clamp(d / 520, 0, 1)

      // Depth proxy: combine distance shelf with actual bathymetry when provided.
      const shelfDepth = THREE.MathUtils.clamp(d / 340, 0, 1)
      let depthNorm = shelfDepth
      if (hasBathymetry && h <= 0) {
        const bathy = THREE.MathUtils.clamp(-h / 18, 0, 1)
        depthNorm = THREE.MathUtils.clamp(shelfDepth * 0.55 + bathy * 0.45, 0, 1)
      }

      const cliffNorm = THREE.MathUtils.clamp(cliffField[idx] / 125, 0, 1)

      // Soft terrain shadow on water surface.
      let shade = 1
      if (h <= 2 && d < 1600) {
        let maxOcclusion = 0
        for (let s = 1; s <= steps; s++) {
          const sx = ix + stepGX * s
          const sz = iz + stepGZ * s
          if (sx < 0 || sx >= GRID - 1 || sz < 0 || sz >= GRID - 1) break
          const rayY = stepRise * s
          const sampleH = sampleGrid(heights, sx, sz)
          const excess = sampleH - rayY
          if (excess > -18) {
            const occ = THREE.MathUtils.smoothstep(excess, -18, 28)
            if (occ > maxOcclusion) maxOcclusion = occ
            if (maxOcclusion >= 0.99) break
          }
        }
        shade = 1 - maxOcclusion * 0.85
      }

      const o = idx * 4
      rgba[o] = Math.round(rNorm * 255)
      rgba[o + 1] = Math.round(depthNorm * 255)
      rgba[o + 2] = Math.round(cliffNorm * 255)
      rgba[o + 3] = Math.round(THREE.MathUtils.clamp(shade, 0, 1) * 255)
    }
  }

  const texture = new THREE.DataTexture(rgba, GRID, GRID, THREE.RGBAFormat, THREE.UnsignedByteType)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true

  const bounds = new THREE.Vector4(MIN_X, MIN_Z, 1 / SPAN, 1 / SPAN)

  function shoreDistance(x: number, z: number): number {
    const gx = (x - MIN_X) / CELL
    const gz = (z - MIN_Z) / CELL
    if (gx < 1 || gx > GRID - 2 || gz < 1 || gz > GRID - 2) {
      return elevation(x, z) > 0.05 ? 0 : 900
    }
    const d = sampleGrid(distMetres, gx, gz)
    return elevation(x, z) > 0.05 ? 0 : d
  }

  function nudgeOffshore(x: number, z: number, minClearance: number): [number, number] | null {
    let cx = x
    let cz = z
    for (let iter = 0; iter < 18; iter++) {
      const d = shoreDistance(cx, cz)
      if (d >= minClearance && elevation(cx, cz) <= 0.02) {
        return [cx, cz]
      }
      const step = 32
      const dx = shoreDistance(cx + step, cz) - shoreDistance(cx - step, cz)
      const dz = shoreDistance(cx, cz + step) - shoreDistance(cx, cz - step)
      const mag = Math.hypot(dx, dz)
      if (mag < 1e-3) {
        // Fallback: probe 8 directions at increasing radii to escape flat land interiors.
        let bestX = cx
        let bestZ = cz
        let bestD = d
        for (const radius of [120, 260, 460]) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2
            const px = cx + Math.cos(ang) * radius
            const pz = cz + Math.sin(ang) * radius
            const pd = shoreDistance(px, pz)
            if (pd > bestD) {
              bestD = pd
              bestX = px
              bestZ = pz
            }
          }
          if (bestD > d + 20) break
        }
        if (bestD <= d + 1) return null
        cx = bestX
        cz = bestZ
      } else {
        const push = Math.max(24, Math.min(95, (minClearance - d) * 0.85 + 22))
        cx += (dx / mag) * push
        cz += (dz / mag) * push
      }
    }
    return shoreDistance(cx, cz) >= minClearance && elevation(cx, cz) <= 0.02 ? [cx, cz] : null
  }

  return { texture, bounds, elevation, shoreDistance, nudgeOffshore }
}
