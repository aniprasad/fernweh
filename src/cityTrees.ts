import * as THREE from 'three'
import { streetSpill, type StreetLighting } from './lamps'

const TAU = Math.PI * 2
const GOLDEN = 2.399963229728653

// London plane, honey locust, red/pin oak, red maple / linden
interface SpeciesSpec {
  readonly albedo: readonly [number, number, number]
  readonly warmTip: readonly [number, number, number]
  readonly spread: number
  readonly forkFrac: number
  readonly trunkTap: number
  readonly translucency: number
  readonly crownShape: number
}

const SPECIES: readonly SpeciesSpec[] = [
  { albedo: [0.205, 0.318, 0.145], warmTip: [0.298, 0.398, 0.162], spread: 0.41, forkFrac: 0.27, trunkTap: 0.0225, translucency: 0.80, crownShape: 0 },
  { albedo: [0.242, 0.352, 0.152], warmTip: [0.332, 0.425, 0.168], spread: 0.45, forkFrac: 0.29, trunkTap: 0.0195, translucency: 1.00, crownShape: 1 },
  { albedo: [0.152, 0.272, 0.138], warmTip: [0.228, 0.342, 0.152], spread: 0.38, forkFrac: 0.25, trunkTap: 0.0235, translucency: 0.64, crownShape: 2 },
  { albedo: [0.182, 0.302, 0.144], warmTip: [0.285, 0.368, 0.158], spread: 0.36, forkFrac: 0.26, trunkTap: 0.0205, translucency: 0.76, crownShape: 3 },
]

// Keep-out AABBs [x0,x1,y0,y1,z0,z1] for boardwalk, pier, terminals, tram corridor, bridge pier, 2nd Ave
const KEEP_OUT: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [-27.5, -21.3, 4.0, 15.5, 859.5, 953.0],
  [-32.4, -16.4, 4.0, 15.5, 844.5, 862.0],
  [-28.8, 10.4, 4.5, 18.0, 950.8, 967.5],
  [-28.8, 10.6, 18.5, 36.5, -11.2, 8.8],
  [-9.2, 9.2, 10.5, 68.0, 0.0, 957.0],
  [-69.0, -43.6, 0.0, 48.0, 865.0, 875.5],
  [-60.0, 40.0, 19.0, 26.5, 12.8, 28.0],
]

function makeRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(x: number, z: number, salt: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123
  return h - Math.floor(h)
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function blockPatch(x: number, z: number): number {
  const a = Math.sin(x * 0.017 + z * 0.013 + 0.9) * Math.cos(x * 0.011 - z * 0.019 + 1.7)
  const b = Math.sin(x * 0.039 - z * 0.027 - 0.5) * 0.45
  return clamp(0.5 + 0.36 * a + 0.18 * b, 0, 1)
}

function distToBox2D(x: number, z: number, x0: number, x1: number, z0: number, z1: number): number {
  const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0
  const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0
  return Math.hypot(dx, dz)
}

function clearPoint(
  px: number, py: number, pz: number, margin: number,
  rootX: number, rootZ: number,
): [number, number, number] {
  let x = px, y = py, z = pz
  for (let pass = 0; pass < 3; pass++) {
    for (const [x0, x1, y0, y1, z0, z1] of KEEP_OUT) {
      const bx0 = x0 - margin, bx1 = x1 + margin
      const by0 = y0 - margin * 0.4, by1 = y1 + margin * 0.4
      const bz0 = z0 - margin, bz1 = z1 + margin
      if (x <= bx0 || x >= bx1 || y <= by0 || y >= by1 || z <= bz0 || z >= bz1) continue
      const dxLo = x - bx0, dxHi = bx1 - x
      const dzLo = z - bz0, dzHi = bz1 - z
      if (Math.min(dxLo, dxHi) <= Math.min(dzLo, dzHi)) {
        x = rootX < (x0 + x1) * 0.5 ? bx0 - 0.05 : bx1 + 0.05
      } else {
        z = rootZ < (z0 + z1) * 0.5 ? bz0 - 0.05 : bz1 + 0.05
      }
    }
  }
  return [x, y, z]
}

// Fast 2-pass Chamfer nearest-neighbor dilation eliminates transparent RGB=0 black halos at all mip levels.
function dilateTile(
  lum: Float32Array, nx: Float32Array, ny: Float32Array, alp: Float32Array,
  tile: number, fallbackLum: number,
): void {
  const n = tile * tile
  const dist = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (alp[i] > 0.20) dist[i] = 0
    else {
      dist[i] = 1e6
      lum[i] = fallbackLum
      nx[i] = 0
      ny[i] = 0
    }
  }
  const relax = (dst: number, src: number, step: number) => {
    const d = dist[src] + step
    if (d < dist[dst]) {
      dist[dst] = d
      // Gently damp dilated border luminance so mip edges never form bright or black fringes
      lum[dst] = dist[src] === 0 ? lum[src] * 0.94 : lum[src]
      nx[dst] = nx[src]
      ny[dst] = ny[src]
    }
  }
  for (let y = 0; y < tile; y++) {
    const row = y * tile
    for (let x = 0; x < tile; x++) {
      const i = row + x
      if (x > 0) relax(i, i - 1, 1)
      if (y > 0) {
        relax(i, i - tile, 1)
        if (x > 0) relax(i, i - tile - 1, 1.414)
        if (x < tile - 1) relax(i, i - tile + 1, 1.414)
      }
    }
  }
  for (let y = tile - 1; y >= 0; y--) {
    const row = y * tile
    for (let x = tile - 1; x >= 0; x--) {
      const i = row + x
      if (x < tile - 1) relax(i, i + 1, 1)
      if (y < tile - 1) {
        relax(i, i + tile, 1)
        if (x < tile - 1) relax(i, i + tile + 1, 1.414)
        if (x > 0) relax(i, i + tile - 1, 1.414)
      }
    }
  }
}

function blendPixel(
  lum: Float32Array, nx: Float32Array, ny: Float32Array, alp: Float32Array,
  idx: number, a: number, l: number, gx: number, gy: number,
): void {
  const da = alp[idx]
  const oa = a + da * (1 - a)
  if (oa <= 1e-5) return
  const keep = da * (1 - a)
  const inv = 1 / oa
  lum[idx] = (l * a + lum[idx] * keep) * inv
  nx[idx] = (gx * a + nx[idx] * keep) * inv
  ny[idx] = (gy * a + ny[idx] * keep) * inv
  alp[idx] = oa
}

function paintTwig(
  lum: Float32Array, nx: Float32Array, ny: Float32Array, alp: Float32Array, tile: number,
  x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, twigLum: number,
): void {
  const dx = x1 - x0, dy = y1 - y0
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-4) return
  const invLen = 1 / Math.sqrt(len2)
  const pxn = -dy * invLen, pyn = dx * invLen
  const pad = Math.max(r0, r1) + 2
  const minX = Math.max(1, Math.floor(Math.min(x0, x1) - pad))
  const maxX = Math.min(tile - 2, Math.ceil(Math.max(x0, x1) + pad))
  const minY = Math.max(1, Math.floor(Math.min(y0, y1) - pad))
  const maxY = Math.min(tile - 2, Math.ceil(Math.max(y0, y1) + pad))
  for (let py = minY; py <= maxY; py++) {
    const row = py * tile
    for (let px = minX; px <= maxX; px++) {
      const t = clamp(((px - x0) * dx + (py - y0) * dy) / len2, 0, 1)
      const cx = x0 + dx * t, cy = y0 + dy * t
      const across = (px - cx) * pxn + (py - cy) * pyn
      const rad = r0 + (r1 - r0) * t
      const d = Math.hypot(px - cx, py - cy)
      if (d > rad + 1.2) continue
      const cov = clamp((rad + 0.9 - d) * 0.72, 0, 1)
      const side = clamp(across / Math.max(rad, 0.5), -1, 1)
      const l = twigLum * (1.0 - 0.18 * side * side)
      blendPixel(lum, nx, ny, alp, row + px, cov * 0.96, l, pxn * side * 0.65, pyn * side * 0.65)
    }
  }
}

// Precomputed polar/profile leaf contours keep botanical sprig generation under ~80 ms.
const LUT_N = 128
const PLANE_LUT = new Float32Array(LUT_N + 1)
const MAPLE_LUT = new Float32Array(LUT_N + 1)
const OAK_LUT = new Float32Array(LUT_N + 1)
for (let i = 0; i <= LUT_N; i++) {
  const aa = (i / LUT_N) * Math.PI
  const l0 = Math.exp(-Math.pow(aa / 0.40, 2)) * 0.98
  const l1 = Math.exp(-Math.pow((aa - 0.95) / 0.34, 2)) * 0.86
  const l2 = Math.exp(-Math.pow((aa - 1.78) / 0.30, 2)) * 0.56
  const serrP = 0.045 * Math.sin(aa * 28.0) * (1 - clamp((aa - 2.1) * 1.4, 0, 1))
  PLANE_LUT[i] = Math.max(0.20, Math.max(l0, l1, l2) + 0.15 * Math.cos(aa * 1.4) + serrP) * (aa > 2.45 ? 0.50 : 1.0)

  const tip = Math.exp(-Math.pow(aa / 0.50, 2)) * 0.98
  const sh = Math.exp(-Math.pow((aa - 1.10) / 0.52, 2)) * 0.78
  const notch = aa > 2.35 ? 1 - 0.58 * clamp((aa - 2.35) / 0.75, 0, 1) : 1
  MAPLE_LUT[i] = (Math.max(tip, sh, 0.53) + 0.04 * Math.sin(aa * 26.0)) * notch

  const t = i / LUT_N
  const env = Math.sin(t * Math.PI)
  const lobes = 0.48 + 0.52 * Math.pow(0.5 + 0.5 * Math.cos((t * 3.85 - 0.42) * TAU), 0.75)
  OAK_LUT[i] = (0.12 + 0.56 * Math.pow(env, 0.68)) * lobes
}

function paintBotanicalLeaf(
  lum: Float32Array, nx: Float32Array, ny: Float32Array, alp: Float32Array, tile: number,
  cx: number, cy: number, ang: number, size: number, species: number,
  baseL: number, tiltX: number, tiltY: number, aspect = 1,
): void {
  const ca = Math.cos(ang), sa = Math.sin(ang)
  const rad = size * Math.max(1, aspect) + 1.5
  const minX = Math.max(2, Math.floor(cx - rad))
  const maxX = Math.min(tile - 3, Math.ceil(cx + rad))
  const minY = Math.max(2, Math.floor(cy - rad))
  const maxY = Math.min(tile - 3, Math.ceil(cy + rad))
  const invSize = 1 / Math.max(size, 1)
  const invPiLut = LUT_N / Math.PI
  const slope = size * 0.22 + 2.6

  for (let py = minY; py <= maxY; py++) {
    const dy = py - cy
    const row = py * tile
    for (let px = minX; px <= maxX; px++) {
      const dx = px - cx
      const lx = (dx * ca + dy * sa) * invSize
      const ly = (-dx * sa + dy * ca) * invSize
      let edge = -1
      let vein = 0
      let bladeTilt = 0

      if (species === 0 || species === 3) {
        const oy = ly + (species === 0 ? 0.18 : 0.12)
        const r2 = lx * lx + oy * oy
        if (r2 > 1.16) continue
        const r = Math.sqrt(r2)
        const aa = Math.abs(Math.atan2(lx, oy))
        const lut = species === 0 ? PLANE_LUT : MAPLE_LUT
        const fi = aa * invPiLut
        const idx = fi >= LUT_N ? LUT_N - 1 : fi | 0
        const contour = lut[idx] + (lut[idx + 1] - lut[idx]) * (fi - idx)
        edge = contour - r
        if (edge < -0.08) continue
        vein = Math.max(0, 1 - Math.abs(lx) * 7.0) * (1 - r * 0.45)
        bladeTilt = clamp(lx * 0.62, -0.5, 0.5)
      } else if (species === 1) {
        const ex = lx / Math.max(0.36, aspect * 0.46)
        const ey = (ly - 0.04)
        const r2 = ex * ex + ey * ey
        if (r2 > 1.22) continue
        edge = 1.0 - Math.sqrt(r2)
        if (edge < -0.09) continue
        vein = Math.max(0, 1 - Math.abs(ex) * 3.5) * 0.55
        bladeTilt = clamp(ex * 0.52, -0.5, 0.5)
      } else {
        const t = (ly + 0.85) * 0.5405
        if (t < -0.03 || t > 1.03) continue
        const tc = t < 0 ? 0 : t > 1 ? 1 : t
        const fi = tc * LUT_N
        const idx = fi >= LUT_N ? LUT_N - 1 : fi | 0
        const halfW = OAK_LUT[idx] + (OAK_LUT[idx + 1] - OAK_LUT[idx]) * (fi - idx)
        edge = halfW - Math.abs(lx)
        if (t < 0.03) edge = Math.min(edge, t * 6.0)
        if (t > 0.97) edge = Math.min(edge, (1 - t) * 6.0)
        if (edge < -0.08) continue
        vein = Math.max(0, 1 - Math.abs(lx) * 8.0) * (1 - Math.abs(tc - 0.5) * 1.4)
        bladeTilt = clamp(lx / Math.max(halfW, 0.15) * 0.50, -0.5, 0.5)
      }

      const cov = clamp((edge + 0.045) * slope, 0, 1)
      if (cov <= 0.01) continue
      const grad = clamp(0.89 + 0.17 * ly + 0.08 * vein - 0.07 * Math.abs(bladeTilt), 0.72, 1.15)
      const gnx = clamp(tiltX + (ca * bladeTilt - sa * ly * 0.16) * 0.50, -0.90, 0.90)
      const gny = clamp(tiltY + (sa * bladeTilt + ca * ly * 0.16) * 0.50, -0.90, 0.90)
      blendPixel(lum, nx, ny, alp, row + px, cov * 0.98, clamp(baseL * grad, 0.36, 1.0), gnx, gny)
    }
  }
}

function packTile(
  data: Uint8Array, width: number, ox: number, oy: number, tile: number,
  lum: Float32Array, nx: Float32Array, ny: Float32Array, alp: Float32Array,
): void {
  for (let py = 0; py < tile; py++) {
    const dstRow = (oy + py) * width + ox
    const srcRow = py * tile
    for (let px = 0; px < tile; px++) {
      const si = srcRow + px, di = (dstRow + px) * 4
      data[di] = Math.round(clamp(lum[si], 0, 1) * 255)
      data[di + 1] = Math.round(clamp(nx[si] * 0.5 + 0.5, 0, 1) * 255)
      data[di + 2] = Math.round(clamp(ny[si] * 0.5 + 0.5, 0, 1) * 255)
      data[di + 3] = Math.round(clamp(alp[si], 0, 1) * 255)
    }
  }
}

function makeAtlasTexture(data: Uint8Array, width: number, height: number, anisotropy: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.flipY = false
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}

function createSprigAtlas(): THREE.DataTexture {
  const size = 1024, tile = 512
  const data = new Uint8Array(size * size * 4)
  const rng = makeRng(202609)
  const lum = new Float32Array(tile * tile)
  const nx = new Float32Array(tile * tile)
  const ny = new Float32Array(tile * tile)
  const alp = new Float32Array(tile * tile)

  for (let sp = 0; sp < 4; sp++) {
    lum.fill(0); nx.fill(0); ny.fill(0); alp.fill(0)
    const mid = tile * 0.5
    const nodes: Array<[number, number, number, number]> = []

    const stemYaw = rng() * TAU
    const sc = Math.cos(stemYaw), ss = Math.sin(stemYaw)
    let sx = mid - sc * 138, sy = mid - ss * 138
    nodes.push([sx + sc * 18, sy + ss * 18, stemYaw, 0.55])
    for (let s = 0; s < 6; s++) {
      const u = (s + 1) / 6
      const a = stemYaw + (rng() - 0.5) * 0.38
      const qx = sx + Math.cos(a) * 52, qy = sy + Math.sin(a) * 52
      paintTwig(lum, nx, ny, alp, tile, sx, sy, qx, qy, 2.4 * (1 - u * 0.4), 1.8 * (1 - u * 0.5), 0.22 + 0.04 * u)
      nodes.push([qx, qy, a, Math.hypot(qx - mid, qy - mid) / 235])
      for (const side of [-1, 1]) {
        const ba = a + side * (0.68 + rng() * 0.48)
        const bLen = (95 + rng() * 105) * (1 - Math.abs(u - 0.45) * 0.38)
        let bx = qx, by = qy
        for (let k = 0; k < 3; k++) {
          const ku = (k + 1) / 3
          const ka = ba + (rng() - 0.5) * 0.44
          const nx0 = bx + Math.cos(ka) * (bLen / 3), ny0 = by + Math.sin(ka) * (bLen / 3)
          if (Math.hypot(nx0 - mid, ny0 - mid) > 224) break
          paintTwig(lum, nx, ny, alp, tile, bx, by, nx0, ny0, 1.7 * (1 - ku * 0.45), 1.0 * (1 - ku * 0.45), 0.23 + 0.05 * ku)
          nodes.push([nx0, ny0, ka, Math.hypot(nx0 - mid, ny0 - mid) / 235])
          if (k >= 1 && rng() > 0.22) {
            const ta = ka + side * (0.48 + rng() * 0.42)
            const tl = 34 + rng() * 44
            const tx = nx0 + Math.cos(ta) * tl, ty = ny0 + Math.sin(ta) * tl
            if (Math.hypot(tx - mid, ty - mid) < 226) {
              paintTwig(lum, nx, ny, alp, tile, nx0, ny0, tx, ty, 1.1, 0.65, 0.24)
              nodes.push([tx, ty, ta, Math.hypot(tx - mid, ty - mid) / 235])
            }
          }
          bx = nx0; by = ny0
        }
      }
      sx = qx; sy = qy
    }
    for (let c = 0; c < 8; c++) {
      const a = (c / 8) * TAU + rng() * 0.5
      const r = 24 + rng() * 88
      nodes.push([mid + Math.cos(a) * r, mid + Math.sin(a) * r, a, r / 235])
    }

    if (sp === 1) {
      for (let pass = 0; pass < 3; pass++) {
        for (const [tx, ty, tang] of nodes) {
          if (pass === 2 && rng() < 0.30) continue
          const fa = tang + (rng() - 0.5) * 1.7
          const fLen = 38 + rng() * 38
          const ex = tx + Math.cos(fa) * fLen, ey = ty + Math.sin(fa) * fLen
          if (Math.hypot(ex - mid, ey - mid) > 238) continue
          paintTwig(lum, nx, ny, alp, tile, tx, ty, ex, ey, 0.85, 0.45, 0.24)
          const pairs = 5 + Math.floor(rng() * 4)
          for (let p = 1; p <= pairs; p++) {
            const u = p / pairs
            const rx = tx + Math.cos(fa) * fLen * u, ry = ty + Math.sin(fa) * fLen * u
            const radFrac = Math.hypot(rx - mid, ry - mid) / 235
            const baseL = clamp(0.45 + pass * 0.17 + radFrac * 0.16 + (rng() - 0.5) * 0.12, 0.40, 0.99)
            const tX = clamp((rx - mid) / 235 * 0.52 + (rng() - 0.5) * 0.35, -0.75, 0.75)
            const tY = clamp((ry - mid) / 235 * 0.52 + (rng() - 0.5) * 0.35, -0.75, 0.75)
            const lfSize = (7.4 + rng() * 2.8) * (1.06 - 0.25 * Math.abs(u - 0.52))
            for (const sd of [-1, 1]) {
              const la = fa + sd * (0.86 + (rng() - 0.5) * 0.22)
              paintBotanicalLeaf(
                lum, nx, ny, alp, tile,
                rx + Math.cos(la) * lfSize * 0.82, ry + Math.sin(la) * lfSize * 0.82,
                la - Math.PI * 0.5, lfSize, 1, baseL, tX, tY, 0.88,
              )
            }
          }
        }
      }
    } else {
      const perNode = sp === 3 ? 3 : 2
      const baseLeafSz = sp === 0 ? 25 : sp === 2 ? 24 : 18.5
      for (let layer = 0; layer < 3; layer++) {
        for (const [tx, ty, tang, df] of nodes) {
          for (let c = 0; c < perNode; c++) {
            if (layer === 2 && rng() < 0.34) continue
            const oa = tang + (rng() - 0.5) * 2.5
            const od = (6 + rng() * 34) * (0.68 + 0.32 * layer)
            const lx = tx + Math.cos(oa) * od, ly = ty + Math.sin(oa) * od
            const radDist = Math.hypot(lx - mid, ly - mid)
            if (radDist > 224) continue
            const sz = baseLeafSz * (0.76 + rng() * 0.44)
            const baseL = clamp(0.44 + layer * 0.17 + (radDist / 230) * 0.16 + df * 0.05 + (rng() - 0.5) * 0.13, 0.39, 0.99)
            const tX = clamp((lx - mid) / 230 * 0.50 + (rng() - 0.5) * 0.44, -0.78, 0.78)
            const tY = clamp((ly - mid) / 230 * 0.50 + (rng() - 0.5) * 0.44, -0.78, 0.78)
            paintBotanicalLeaf(lum, nx, ny, alp, tile, lx, ly, oa - Math.PI * 0.5 + (rng() - 0.5) * 0.85, sz, sp, baseL, tX, tY)
          }
        }
      }
    }

    let sumL = 0, cnt = 0
    for (let i = 0; i < tile * tile; i++) {
      alp[i] = clamp((alp[i] - 0.04) / 0.88, 0, 1)
      if (alp[i] > 0.25) { sumL += lum[i]; cnt++ }
    }
    dilateTile(lum, nx, ny, alp, tile, cnt > 0 ? sumL / cnt : 0.66)
    packTile(data, size, (sp & 1) * tile, (sp >> 1) * tile, tile, lum, nx, ny, alp)
  }

  return makeAtlasTexture(data, size, size, 4)
}

function createFarCrownAtlas(): THREE.DataTexture {
  const width = 1024, height = 512, tile = 256
  const data = new Uint8Array(width * height * 4)
  const rng = makeRng(774129)
  const lum = new Float32Array(tile * tile)
  const nx = new Float32Array(tile * tile)
  const ny = new Float32Array(tile * tile)
  const alp = new Float32Array(tile * tile)

  const paintDab = (cx: number, cy: number, rx: number, ry: number, ang: number, l: number, gx: number, gy: number, op: number) => {
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const rr = Math.max(rx, ry) + 2
    const x0 = Math.max(1, Math.floor(cx - rr)), x1 = Math.min(tile - 2, Math.ceil(cx + rr))
    const y0 = Math.max(1, Math.floor(cy - rr)), y1 = Math.min(tile - 2, Math.ceil(cy + rr))
    const irx = 1 / Math.max(rx, 0.5), iry = 1 / Math.max(ry, 0.5)
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy, row = py * tile
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx
        const lx = (dx * ca + dy * sa) * irx, ly = (-dx * sa + dy * ca) * iry
        const r2 = lx * lx + ly * ly
        if (r2 >= 1.15) continue
        const cov = clamp((1.05 - Math.sqrt(r2)) * 2.4, 0, 1) * op
        if (cov > 0.01) blendPixel(lum, nx, ny, alp, row + px, cov, l, gx, gy)
      }
    }
  }

  for (let sp = 0; sp < 4; sp++) {
    lum.fill(0); nx.fill(0); ny.fill(0); alp.fill(0)
    const mid = tile * 0.5
    const forkY = sp === 1 ? 174 : sp === 2 ? 186 : 178
    const lean = (rng() - 0.5) * 14
    paintTwig(lum, nx, ny, alp, tile, mid + lean * 0.15, tile - 3, mid + lean * 0.6, forkY + 26, 6.2, 4.4, 0.21)
    paintTwig(lum, nx, ny, alp, tile, mid + lean * 0.6, forkY + 26, mid + lean, forkY - 12, 4.4, 3.0, 0.22)
    for (let b = 0; b < 4; b++) {
      const side = (b - 1.5) * 0.52 + (rng() - 0.5) * 0.22
      const by0 = forkY - b * 8
      paintTwig(lum, nx, ny, alp, tile, mid + lean, by0, mid + lean + side * (56 + rng() * 24), by0 - (38 + rng() * 48), 3.1, 1.3, 0.23)
    }

    const lobeSpecs: Array<[number, number, number]> = sp === 0
      ? [[-56, 118, 44], [52, 112, 46], [-28, 66, 48], [32, 72, 45], [0, 44, 42], [-68, 92, 34], [64, 88, 36], [-8, 128, 38], [6, 86, 40]]
      : sp === 1
        ? [[-64, 102, 40], [66, 98, 42], [-26, 70, 42], [28, 68, 44], [2, 52, 38], [-82, 118, 32], [78, 114, 34], [0, 108, 38]]
        : sp === 2
          ? [[-48, 134, 42], [50, 126, 44], [-40, 86, 44], [38, 82, 42], [-10, 42, 42], [24, 52, 36], [-62, 112, 32], [10, 106, 40]]
          : [[-44, 128, 40], [42, 122, 42], [-26, 76, 44], [28, 78, 42], [0, 46, 40], [-52, 102, 32], [50, 96, 34], [4, 122, 38]]

    for (const [ox, oy, lr] of lobeSpecs) {
      const cx = mid + ox + (rng() - 0.5) * 14, cy = oy + (rng() - 0.5) * 10
      const dabs = sp === 1 ? 96 : 82
      for (let d = 0; d < dabs; d++) {
        const a = rng() * TAU, r = Math.pow(rng(), 0.62) * lr
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.88
        if (px < 8 || px > tile - 9 || py < 8 || py > tile - 16) continue
        const hFrac = clamp(1 - (py - 20) / 170, 0, 1)
        const lobeNx = clamp(((px - cx) / lr) * 0.55 + ((px - mid) / 105) * 0.45, -0.85, 0.85)
        const lobeNy = clamp(((cy - py) / lr) * 0.45 + (hFrac - 0.35) * 0.55, -0.85, 0.85)
        const l = clamp(0.45 + 0.30 * hFrac + 0.16 * (r / lr) + (rng() - 0.5) * 0.17, 0.39, 0.98)
        const dSize = sp === 1 ? 2.4 + rng() * 2.5 : 3.0 + rng() * 3.4
        paintDab(px, py, dSize, dSize * (0.58 + rng() * 0.38), rng() * TAU, l, lobeNx, lobeNy, sp === 1 ? 0.86 : 0.94)
      }
    }
    dilateTile(lum, nx, ny, alp, tile, 0.64)
    packTile(data, width, sp * tile, 0, tile, lum, nx, ny, alp)

    lum.fill(0); nx.fill(0); ny.fill(0); alp.fill(0)
    const nLobes = 7 + (sp % 2), baseA = rng() * TAU
    for (let li = 0; li < nLobes + 2; li++) {
      const isCenter = li >= nLobes
      const a = baseA + (li / nLobes) * TAU + (rng() - 0.5) * 0.38
      const dist = isCenter ? rng() * 24 : 44 + rng() * 34
      const cx = mid + Math.cos(a) * dist, cy = mid + Math.sin(a) * dist
      const lr = isCenter ? 46 : 34 + rng() * 18
      const dabs = sp === 1 ? 58 : 48
      for (let d = 0; d < dabs; d++) {
        const da = rng() * TAU, r = Math.pow(rng(), 0.62) * lr
        const px = cx + Math.cos(da) * r, py = cy + Math.sin(da) * r
        if (Math.hypot(px - mid, py - mid) > 118) continue
        const lNx = clamp(((px - cx) / lr) * 0.55 + ((px - mid) / 115) * 0.45, -0.85, 0.85)
        const lNy = clamp(((py - cy) / lr) * 0.55 + ((py - mid) / 115) * 0.45, -0.85, 0.85)
        const radial = clamp(Math.hypot(px - mid, py - mid) / 115, 0, 1)
        const l = clamp(0.56 + 0.24 * (1 - radial * 0.45) + 0.14 * (r / lr) + (rng() - 0.5) * 0.16, 0.42, 0.99)
        const dSize = sp === 1 ? 3.2 + rng() * 3.5 : 4.2 + rng() * 4.8
        paintDab(px, py, dSize, dSize * (0.62 + rng() * 0.35), rng() * TAU, l, lNx, lNy, sp === 1 ? 0.82 : 0.92)
      }
    }
    dilateTile(lum, nx, ny, alp, tile, 0.68)
    packTile(data, width, sp * tile, tile, tile, lum, nx, ny, alp)
  }

  return makeAtlasTexture(data, width, height, 2)
}

interface WoodBuilder {
  pos: number[]
  nrm: number[]
  bark: number[] // [uCircum, vLengthM, crownDepth01, barkSpecies]
  wind: number[] // [rootX, rootZ, aboveGround, treeH_plus_seedFrac]
  idx: number[]
}

type V3 = readonly [number, number, number]

function bezierCurve(p0: V3, p1: V3, p2: V3, p3: V3, steps: number): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t
    const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t
    out.push([
      b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
      b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
      b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2],
    ])
  }
  return out
}

function bezierTangent(p0: V3, p1: V3, p2: V3, p3: V3, t: number): [number, number, number] {
  const u = 1 - t
  const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
  const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
  const dz = 3 * u * u * (p1[2] - p0[2]) + 6 * u * t * (p2[2] - p1[2]) + 3 * t * t * (p3[2] - p2[2])
  const l = Math.hypot(dx, dy, dz) || 1
  return [dx / l, dy / l, dz / l]
}

function addTaperedTube(
  b: WoodBuilder,
  pts: ReadonlyArray<V3>,
  rads: readonly number[],
  crownDepths: readonly number[],
  sides: number,
  rootX: number, rootY: number, rootZ: number, treeH: number,
  species: number, seed: number, vStart = 0,
): void {
  const n = pts.length
  if (n < 2) return
  const baseVert = b.pos.length / 3
  const ringStride = sides + 1
  const hPack = Math.round(treeH * 10) + clamp(seed, 0.01, 0.98)

  let tx = pts[1][0] - pts[0][0], ty = pts[1][1] - pts[0][1], tz = pts[1][2] - pts[0][2]
  let tl = Math.hypot(tx, ty, tz) || 1
  tx /= tl; ty /= tl; tz /= tl
  const rx = Math.abs(ty) < 0.9 ? 0 : 1, ry = Math.abs(ty) < 0.9 ? 1 : 0
  let ux = -tz * ry, uy = tz * rx, uz = tx * ry - ty * rx
  let ul = Math.hypot(ux, uy, uz) || 1
  ux /= ul; uy /= ul; uz /= ul
  let vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux
  let vAccum = vStart

  for (let k = 0; k < n; k++) {
    if (k > 0) {
      const segDx = pts[k][0] - pts[k - 1][0], segDy = pts[k][1] - pts[k - 1][1], segDz = pts[k][2] - pts[k - 1][2]
      vAccum += Math.hypot(segDx, segDy, segDz)
      const ntx = k < n - 1 ? pts[k + 1][0] - pts[k - 1][0] : segDx
      const nty = k < n - 1 ? pts[k + 1][1] - pts[k - 1][1] : segDy
      const ntz = k < n - 1 ? pts[k + 1][2] - pts[k - 1][2] : segDz
      tl = Math.hypot(ntx, nty, ntz) || 1
      tx = ntx / tl; ty = nty / tl; tz = ntz / tl
      const d = ux * tx + uy * ty + uz * tz
      ux -= tx * d; uy -= ty * d; uz -= tz * d
      ul = Math.hypot(ux, uy, uz) || 1
      ux /= ul; uy /= ul; uz /= ul
      vx = ty * uz - tz * uy; vy = tz * ux - tx * uz; vz = tx * uy - ty * ux
    }

    const [px, py, pz] = pts[k]
    const rad = rads[k]
    const cDepth = crownDepths[k]
    const above = Math.max(0, py - rootY)
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU
      const ca = Math.cos(a), sa = Math.sin(a)
      const nx = ca * ux + sa * vx
      const ny = ca * uy + sa * vy
      const nz = ca * uz + sa * vz
      b.pos.push(px + nx * rad, py + ny * rad, pz + nz * rad)
      b.nrm.push(nx, ny, nz)
      b.bark.push(s / sides, vAccum, cDepth, species)
      b.wind.push(rootX, rootZ, above, hPack)
    }
  }

  for (let k = 0; k < n - 1; k++) {
    const r0 = baseVert + k * ringStride
    const r1 = r0 + ringStride
    for (let s = 0; s < sides; s++) {
      b.idx.push(r0 + s, r0 + s + 1, r1 + s + 1, r0 + s, r1 + s + 1, r1 + s)
    }
  }
}

/** 3-plane staggered arched botanical sprig rosette (6 tris, 12 verts) with zero central seam line. */
function createClusterGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  const pos: number[] = []
  const uv: number[] = []
  const faceN: number[] = []
  const cardMeta: number[] = [] // [tipWeight, uFlip, cardTintShift]
  const idx: number[] = []

  // Three differently pitched & slightly offset planes fill 3D volume from street, oblique, and overhead views.
  const planes: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    // [yaw, tiltFromVert, ox, oy, oz, scale, uFlip]
    [0.05, 0.36, 0.11, 0.03, -0.07, 1.04, 0],
    [2.12, 0.48, -0.09, -0.05, 0.10, 1.00, 1],
    [4.24, 1.06, 0.02, 0.13, -0.04, 0.98, 0],
  ]

  for (let p = 0; p < planes.length; p++) {
    const [yaw, tilt, ox, oy, oz, sc, flip] = planes[p]
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    const ct = Math.cos(tilt), st = Math.sin(tilt)
    // Right axis in XZ plane; up axis tilted back along local -Z
    const rx = cy, ry = 0, rz = sy
    const ux = -sy * st, uy = ct, uz = cy * st
    // Face normal = cross(R, U)
    const fnx = ry * uz - rz * uy
    const fny = rz * ux - rx * uz
    const fnz = rx * uy - ry * ux
    const base = pos.length / 3
    const corners: ReadonlyArray<readonly [number, number, number, number]> = [
      [-1, -1, 0, 1],
      [1, -1, 1, 1],
      [-1, 1, 0, 0],
      [1, 1, 1, 0],
    ]
    const roll = [0, .81, -1.24][p]
    for (const [cx, cy0, u0, v0] of corners) {
      const u = cx * Math.cos(roll) - cy0 * Math.sin(roll)
      const v = cx * Math.sin(roll) + cy0 * Math.cos(roll)
      const px = ox + (rx * u + ux * v) * sc
      const py = oy + (ry * u + uy * v) * sc
      const pz = oz + (rz * u + uz * v) * sc
      pos.push(px, py, pz)
      uv.push(flip ? 1 - u0 : u0, v0)
      faceN.push(fnx, fny, fnz)
      cardMeta.push(0.55 + 0.45 * (1 - v0), p * 0.33, (p - 1) * 0.04)
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aFaceN', new THREE.Float32BufferAttribute(faceN, 3))
  geo.setAttribute('aCard', new THREE.Float32BufferAttribute(cardMeta, 3))
  geo.setIndex(idx)
  return geo
}

function createMidWoodGeometry(): THREE.InstancedBufferGeometry {
  const b: WoodBuilder = { pos: [], nrm: [], bark: [], wind: [], idx: [] }
  addTaperedTube(
    b,
    [[0, -0.09, 0], [0.005, 0.24, -0.004], [-0.004, 0.54, 0.006]],
    [0.028, 0.017, 0.008],
    [0.0, 0.18, 0.62],
    4, 0, 0, 0, 1, 0, 0.5, 0,
  )
  // 4 staggered tapered 3-sided scaffold cones (3 tris each -> 12 tris; total = 28 tris/tree)
  const limbs: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.29, 0.20, 0.18, 0.58],
    [0.36, 1.85, 0.20, 0.63],
    [0.42, 3.45, 0.21, 0.67],
    [0.48, 5.00, 0.16, 0.72],
  ]
  for (const [y0, a, r, y1] of limbs) {
    const ca = Math.cos(a), sa = Math.sin(a)
    const tx = ca * r, ty = y1 - y0, tz = sa * r
    const len = Math.hypot(tx, ty, tz) || 1
    const dx = tx / len, dy = ty / len, dz = tz / len
    const ux = -sa, uy = 0, uz = ca
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux
    const base = b.pos.length / 3
    const rad = 0.010
    for (let s = 0; s < 3; s++) {
      const ang = (s / 3) * TAU
      const cs = Math.cos(ang), sn = Math.sin(ang)
      const nx = cs * ux + sn * vx, ny = cs * uy + sn * vy, nz = cs * uz + sn * vz
      b.pos.push(nx * rad, y0 + ny * rad, nz * rad)
      b.nrm.push(nx, ny, nz)
      b.bark.push(s / 3, y0, 0.38, 0)
    }
    const tip = base + 3
    b.pos.push(tx, y1, tz)
    b.nrm.push(dx, dy, dz)
    b.bark.push(0.5, y1, 0.92, 0)
    b.idx.push(base, base + 1, tip, base + 1, base + 2, tip, base + 2, base, tip)
  }
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3))
  geo.setAttribute('aBark', new THREE.Float32BufferAttribute(b.bark, 4))
  geo.setIndex(b.idx)
  return geo
}

/** Instanced far-range asymmetric crown prototype: 3 staggered tilted cards + domed 3-tri cap (9 tris). */
function createFarCrownGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  const pos: number[] = []
  const uv: number[] = []
  const meta: number[] = [] // [planeId(0..2 side, 3 cap), localX, localZ, flip]
  const idx: number[] = []

  const sidePlanes: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0.08, 0.05, -0.03, 0.00, 1.04, 0],
    [1.14, -0.06, 0.05, 0.04, 0.96, 1],
    [2.21, 0.03, 0.06, -0.03, 1.00, 0],
  ]
  for (let p = 0; p < 3; p++) {
    const [yaw, ox, oz, ys, ws, flip] = sidePlanes[p]
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const tilt = (p - 1) * 0.07
    const base = pos.length / 3
    for (const [cx, cy, u0, v0] of [
      [-0.5, -0.06, 0, 1],
      [0.5, -0.06, 1, 1],
      [-0.5, 1.00, 0, 0],
      [0.5, 1.00, 1, 0],
    ] as const) {
      const px = ox + cx * ws * c - tilt * cy * s
      const py = cy + ys * (cy > 0 ? 1 : 0)
      const pz = oz + cx * ws * s + tilt * cy * c
      pos.push(px, py, pz)
      uv.push(flip ? 1 - u0 : u0, v0)
      meta.push(p, cx * 2, cy, flip)
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }

  // Domed 3-triangle canopy cap (4 verts, 3 tris) fills top-down aerial tram views smoothly
  const capBase = pos.length / 3
  pos.push(0.02, 0.97, -0.01)
  uv.push(0.5, 0.5)
  meta.push(3, 0, 0, 0)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.35
    const rx = Math.cos(a) * 0.68, rz = Math.sin(a) * 0.68
    pos.push(rx, 0.64 + (k % 2) * 0.03, rz)
    uv.push(0.5 + Math.cos(a) * 0.48, 0.5 + Math.sin(a) * 0.48)
    meta.push(3, rx * 1.4, rz * 1.4, 0)
  }
  idx.push(capBase, capBase + 2, capBase + 1, capBase, capBase + 3, capBase + 2, capBase, capBase + 1, capBase + 3)

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4))
  geo.setIndex(idx)
  return geo
}

const SHARED_GLSL = /* glsl */ `
  ${streetSpill}
  uniform bool blueHour;
  uniform sampler2D shade, streets;
  uniform float time;
  const vec3 SUN = normalize(vec3(-0.86, 0.68, -0.42));
  const vec3 EAST_FILL = normalize(vec3(0.18, 0.34, 0.92));
  const vec3 NORTH_FILL = normalize(vec3(0.94, 0.18, -0.18));
  const vec3 FOG_COL = vec3(0.906, 0.851, 0.776);

  float treeHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float treeNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    return mix(mix(treeHash(i), treeHash(i + vec2(1., 0.)), f.x),
               mix(treeHash(i + vec2(0., 1.)), treeHash(i + vec2(1., 1.)), f.x), f.y);
  }
  vec2 treeMacroSway(vec2 rootXZ, float aboveGround, float treeH, float seed) {
    float phase = dot(rootXZ, vec2(0.032, 0.021)) - time * 0.72;
    float gust = 0.56 * sin(phase) + 0.29 * sin(phase * 0.47 + 1.9) + 0.15 * sin(time * 1.32 + seed * 6.28318);
    return vec2(0.84, 0.54) * (gust * 0.0155 * treeH * pow(clamp(aboveGround / max(treeH, 1.0), 0.0, 1.15), 1.6));
  }
  vec2 sampleStreetInfo(vec2 rootXZ) {
    vec2 suv = (rootXZ - vec2(0.0, 480.0)) / 1536.0 + 0.5;
    float inS = 1.0 - smoothstep(0.43, 0.50, max(abs(suv.x - 0.5), abs(suv.y - 0.5)));
    vec3 sg = textureLod(streets, clamp(suv, 0.002, 0.998), 3.0).rgb;
    return vec2(mix(0.76, smoothstep(0.16, 0.56, sg.g), inS), mix(0.35, smoothstep(0.015, 0.085, sg.g - sg.r), inS));
  }
  float buildingDaylight(vec3 p) {
    vec2 st = (p.xz - vec2(0.0, 480.0)) / 4096.0 + 0.5;
    float sh = 510.0 * texture2D(shade, clamp(st, 0.0005, 0.9995)).r;
    float covered = 1.0 - smoothstep(0.45, 0.50, max(abs(st.x - 0.5), abs(st.y - 0.5)));
    float bldg = 1.0 - covered * smoothstep(-1.5, 5.0, sh - p.y);
    float bridge = 1.0;
    if (p.y < 43.0 && p.z > 320.0 && p.z < 1520.0) {
      float t = (43.5 - p.y) / 0.68, zh = p.z - 0.42 * t, xh = p.x - 0.86 * t;
      float span = (1.0 - smoothstep(11.5, 16.5, abs(xh - (-15.394 - 0.047 * zh))))
                 * smoothstep(355.0, 390.0, zh) * (1.0 - smoothstep(1440.0, 1500.0, zh));
      bridge = 1.0 - 0.36 * span;
    }
    return bldg * bridge;
  }
  vec3 finishTreeColor(vec3 lit, vec3 wPos) {
    vec3 toned = lit / (1.0 + 0.18 * max(lit - vec3(0.58), vec3(0.0)));
    float fd = 0.00031 * distance(cameraPosition, wPos);
    if (blueHour) {
      vec3 low = atDusk(toned,wPos.xz);
      return mix(low,vec3(.25,.34,.52),1.-exp(-fd*(fd+.33)));
    }
    return mix(toned, FOG_COL, 1.0 - exp(-fd * fd));
  }
  vec3 shadeBroadleaf(
    vec3 albedo, vec3 N, vec3 V, vec3 crownRel, vec3 wPos,
    float hNorm, float rNorm, float envSun, float parkGrass, float sssAmt, float specAmt, float texR
  ) {
    float ao = mix(0.46, 1.0, smoothstep(0.10, 0.92, rNorm))
             * mix(0.62, 1.0, smoothstep(0.0, 0.78, hNorm))
             * mix(0.72, 1.0, smoothstep(0.35, 0.92, texR));
    float direct = envSun * mix(0.32, 1.0, smoothstep(-0.66, 0.52, dot(crownRel, SUN)));
    float wrapNdl = clamp((dot(N, SUN) + 0.32) / 1.32, 0.0, 1.0);
    float crest = smoothstep(-0.08, 0.72, dot(N, SUN)) * smoothstep(0.35, 0.95, hNorm) * 0.28;
    float skyUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 amb = mix(mix(vec3(0.45, 0.41, 0.35), vec3(0.38, 0.43, 0.30), parkGrass), vec3(0.46, 0.60, 0.80), skyUp) * (0.54 + 0.46 * ao);
    amb += (vec3(0.16, 0.20, 0.26) * max(0.0, dot(N, EAST_FILL)) + vec3(0.08, 0.10, 0.15) * max(0.0, dot(N, NORTH_FILL))) * ao;
    amb *= mix(vec3(0.84, 0.89, 0.96), vec3(1.0), envSun);
    if (blueHour) direct *= .32;
    vec3 lit = albedo * (amb + vec3(1.58, 1.34, 0.90) * (wrapNdl * (0.78 + 0.32 * ao) + crest) * direct);
    lit += albedo * vec3(1.52, 1.33, 0.59) * sssAmt;
    lit += vec3(0.95, 0.92, 0.74) * pow(max(0.0, dot(N, normalize(SUN + V))), 16.0) * specAmt * direct;
    lit += vec3(0.008, 0.015, 0.024) * (1.0 - direct * wrapNdl) * skyUp;
    float luma = dot(lit,vec3(.27,.62,.11));
    return finishTreeColor(mix(lit,vec3(luma),.165)*vec3(1.,.933,.96), wPos);
  }
`

const BARK_FRAG = /* glsl */ `
  ${SHARED_GLSL}
  varying vec3 vWorld, vNorm;
  varying vec4 vBark;
  varying float vAbove, vGroundLight;

  void main() {
    vec3 N = normalize(vNorm), V = normalize(cameraPosition - vWorld);
    float sp = floor(vBark.w + 0.5), u = vBark.x * 6.0, v = vBark.y * 2.4;
    float det = 1.0 - smoothstep(16.0, 90.0, distance(cameraPosition, vWorld));
    float warp = (treeNoise(vec2(u * 2.0, v * 0.45)) - 0.5) * 0.65;
    float ridgeA = treeNoise(vec2((u + warp) * 5.2, v * 0.65));
    float ridgeB = treeNoise(vec2((u - warp * 0.5) * 13.5, v * 2.1));
    float micro = treeNoise(vec2(u * 26.0, v * 5.5));
    float furrow = ridgeA * 0.55 + ridgeB * 0.30 + micro * 0.15;

    vec3 barkCol;
    if (sp < 0.5) {
      float flake = treeNoise(vec2(u * 1.75 + 3.1, v * 0.72 + warp * 0.4));
      barkCol = mix(vec3(0.35, 0.32, 0.26), vec3(0.50, 0.49, 0.41), smoothstep(0.30, 0.55, flake));
      barkCol = mix(barkCol, vec3(0.64, 0.58, 0.47), smoothstep(0.58, 0.78, flake) * 0.80) * mix(1.0, 0.80 + 0.42 * furrow, det);
    } else if (sp < 1.5) {
      barkCol = mix(vec3(0.28, 0.24, 0.21), vec3(0.47, 0.41, 0.35), smoothstep(0.24, 0.78, furrow));
    } else if (sp < 2.5) {
      barkCol = mix(vec3(0.27, 0.25, 0.22), vec3(0.50, 0.47, 0.42), smoothstep(0.28, 0.78, furrow));
    } else {
      barkCol = mix(vec3(0.34, 0.32, 0.29), vec3(0.55, 0.52, 0.47), smoothstep(0.24, 0.76, furrow));
    }
    barkCol += vec3(0.04, 0.045, 0.035) * smoothstep(0.64, 0.88, ridgeA * 0.6 + micro * 0.4) * det;
    if (vAbove < 1.1) barkCol = mix(barkCol * vec3(0.86, 0.94, 0.78), barkCol, smoothstep(0.15, 1.10, vAbove));

    float ao = mix(0.72, 1.0, smoothstep(0.0, 1.15, vAbove)) * mix(1.0, 0.64, smoothstep(0.30, 0.88, vBark.z)) * (0.82 + 0.18 * vGroundLight);
    float direct = buildingDaylight(vWorld) * mix(.64, 0.38, smoothstep(0.35, 0.88, vBark.z));
    vec3 Nb = normalize(N + normalize(vec3(-N.z, 0.0, N.x) + vec3(1e-4, 0.0, 0.0)) * ((ridgeA - ridgeB) * 0.48 * det));
    float ndl = max(0.0, dot(Nb, SUN)) * direct, skyUp = 0.5 + 0.5 * Nb.y;
    vec3 amb = mix(vec3(0.42, 0.39, 0.34), vec3(0.48, 0.60, 0.78), skyUp) * ao;
    amb += (vec3(0.18, 0.21, 0.27) * max(0.0, dot(Nb, EAST_FILL)) + vec3(0.09, 0.11, 0.16) * max(0.0, dot(Nb, NORTH_FILL))) * ao;
    float rim = pow(clamp(1.0 - max(0.0, dot(Nb, V)), 0.0, 1.0), 2.6) * 0.14 * (0.45 + 0.55 * skyUp) * ao;
    vec3 lit = barkCol * (amb * mix(vec3(0.85, 0.90, 0.97), vec3(1.0), direct) + vec3(1.36, 1.12, 0.82) * ndl + vec3(0.55, 0.68, 0.84) * rim);
    lit += vec3(0.07, 0.065, 0.055) * pow(max(0.0, dot(Nb, normalize(SUN + V))), 12.0) * ndl;
    gl_FragColor = vec4(finishTreeColor(lit * mix(.55,1.,smoothstep(0.,.98,vAbove)), vWorld), 1.0);
  }
`

type TreeLighting = StreetLighting & {
  streets: THREE.IUniform<THREE.Texture>, time: THREE.IUniform<number>, shade: THREE.IUniform<THREE.Texture>
}

function createWoodMaterial(isMid: boolean, lighting: TreeLighting): THREE.ShaderMaterial {
  const vertexShader = isMid ? /* glsl */ `
    ${SHARED_GLSL}
    attribute vec4 aBark, aRoot, aStyle;
    varying vec3 vWorld, vNorm;
    varying vec4 vBark;
    varying float vAbove, vGroundLight;
    void main() {
      float h = aRoot.w, c = cos(aStyle.x), s = sin(aStyle.x);
      vec3 lp = vec3(position.x * aStyle.y + aStyle.z * max(0.0, position.y), position.y, position.z * aStyle.y);
      vec2 rot = vec2(lp.x * c - lp.z * s, lp.x * s + lp.z * c);
      vec3 p = vec3(aRoot.x + rot.x * h, aRoot.y + lp.y * h, aRoot.z + rot.y * h);
      float above = max(0.0, p.y - aRoot.y);
      p.xz += treeMacroSway(aRoot.xz, above, h, fract(aStyle.w));
      vec2 rn = vec2(normal.x * c - normal.z * s, normal.x * s + normal.z * c);
      vWorld = p; vNorm = normalize(vec3(rn.x, normal.y, rn.y));
      vBark = vec4(aBark.x, aBark.y * h, aBark.z, floor(aStyle.w));
      vAbove = above; vGroundLight = sampleStreetInfo(aRoot.xz).x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
  ` : /* glsl */ `
    ${SHARED_GLSL}
    attribute vec4 aBark, aWind;
    varying vec3 vWorld, vNorm;
    varying vec4 vBark;
    varying float vAbove, vGroundLight;
    void main() {
      vec3 p = position;
      p.xz += treeMacroSway(aWind.xy, aWind.z, floor(aWind.w) * 0.1, fract(aWind.w));
      vWorld = p; vNorm = normal; vBark = aBark; vAbove = aWind.z;
      vGroundLight = sampleStreetInfo(aWind.xy).x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
  `
  return new THREE.ShaderMaterial({ uniforms: { ...lighting }, vertexShader, fragmentShader: BARK_FRAG })
}

function createClusterMaterial(
  sprigAtlas: THREE.Texture, lighting: TreeLighting,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    uniforms: { sprigs: { value: sprigAtlas }, ...lighting },
    vertexShader: /* glsl */ `
      ${SHARED_GLSL}
      attribute vec3 aFaceN, aCard, aAlbedo;
      attribute vec4 aPosScale, aCrown, aRoot, aMeta;
      varying vec3 vWorld, vFaceN, vTangent, vBitangent, vMacroN, vCrownRel, vAlbedo;
      varying vec2 vAtlasUv;
      varying float vHNorm, vRNorm, vTrans, vWarm, vParkGrass;

      void main() {
        float cy = cos(aMeta.x), sy = sin(aMeta.x), cp = cos(aMeta.y), sp0 = sin(aMeta.y);
        float sp = floor(aMeta.z), seed = fract(aMeta.z);
        vec3 p1 = vec3(position.x, position.y * cp - position.z * sp0, position.y * sp0 + position.z * cp);
        vec3 rPos = vec3(p1.x * cy + p1.z * sy, p1.y, -p1.x * sy + p1.z * cy);
        vec3 fn1 = vec3(aFaceN.x, aFaceN.y * cp - aFaceN.z * sp0, aFaceN.y * sp0 + aFaceN.z * cp);
        vec3 wFaceN = normalize(vec3(fn1.x * cy + fn1.z * sy, fn1.y, -fn1.x * sy + fn1.z * cy));

        vec3 wp = aPosScale.xyz + rPos * aPosScale.w;
        float above = max(0.0, wp.y - aRoot.y);
        vec2 sway = treeMacroSway(aRoot.xz, above, aRoot.w, seed);
        float flex = pow(clamp(above / max(aRoot.w, 1.0), 0.0, 1.15), 1.4);
        float fPhase = time * 2.35 + dot(aPosScale.xz, vec2(0.85, 1.17)) + seed * 6.283 + position.y * 1.9;
        float rustle = 0.65 * sin(fPhase) + 0.35 * cos(fPhase * 1.63 + aCard.y * 9.0);
        wp.xz += sway + vec2(0.84, 0.54) * (rustle * 0.032 * aCard.x * (0.35 + 0.65 * flex));
        wp.y += rustle * 0.015 * aCard.x * (0.35 + 0.65 * flex);

        vec3 cRel = (wp - (aCrown.xyz + vec3(sway.x, 0.0, sway.y))) / max(aCrown.w, 0.6);
        vCrownRel = cRel;
        vMacroN = normalize(cRel * vec3(1.0, 0.80, 1.0) + vec3(0.0, 0.34, 0.0));
        vRNorm = clamp(length(cRel), 0.0, 1.15);
        vHNorm = clamp((wp.y - (aRoot.y + aRoot.w * 0.24)) / max(aRoot.w * 0.78, 1.0), 0.0, 1.0);
        vec3 upRef = abs(wFaceN.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vTangent = normalize(cross(upRef, wFaceN));
        vBitangent = cross(wFaceN, vTangent);
        vFaceN = wFaceN;
        vAtlasUv = vec2(mod(sp, 2.0), floor(sp * 0.5)) * 0.5 + (uv * 0.98 + 0.01) * 0.5;
        vAlbedo = aAlbedo * (1.0 + aCard.z);
        vTrans = aMeta.w;
        vWarm = fract(seed * 17.3 + aCard.y);
        vParkGrass = sampleStreetInfo(aRoot.xz).y;
        vWorld = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${SHARED_GLSL}
      uniform sampler2D sprigs;
      varying vec3 vWorld, vFaceN, vTangent, vBitangent, vMacroN, vCrownRel, vAlbedo;
      varying vec2 vAtlasUv;
      varying float vHNorm, vRNorm, vTrans, vWarm, vParkGrass;

      void main() {
        vec4 tex = texture2D(sprigs, vAtlasUv);
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = distance(cameraPosition, vWorld);
        float grazing = smoothstep(0.03, 0.16, abs(dot(normalize(vFaceN), V)));
        float coverage = tex.a * grazing * (1.0 + 0.28 * smoothstep(28.0, 240.0, dist));
        float edge = mix(.43,.33,smoothstep(28.,260.,dist));
        if (coverage < edge-.15) discard;

        vec2 mn = tex.gb * 2.0 - 1.0;
        vec3 Nmicro = normalize(vTangent * mn.x + vBitangent * mn.y + vFaceN * (sqrt(max(0.16, 1.0 - dot(mn, mn))) * (gl_FrontFacing ? 1.0 : -1.0)));
        vec3 N = normalize(mix(normalize(vMacroN), Nmicro, mix(0.46, 0.14, smoothstep(24.0, 210.0, dist))));

        float twigMask = 1.0 - smoothstep(0.24, 0.35, tex.r);
        vec3 shoot = mix(vec3(0.89, 0.97, 1.06), vec3(1.12, 1.06, 0.88), smoothstep(0.48, 0.95, tex.r) * (0.45 + 0.55 * vHNorm) * (0.65 + 0.35 * vWarm));
        vec3 leafCol = vAlbedo * shoot * mix(0.56, 1.18, smoothstep(0.36, 0.98, tex.r)) * (gl_FrontFacing ? vec3(1.0) : vec3(0.92, 0.96, 0.95));
        vec3 albedo = mix(leafCol, vec3(0.26, 0.22, 0.17) * (0.7 + 0.9 * tex.r), twigMask);

        float envSun = buildingDaylight(vWorld);
        float crownSelf = smoothstep(-0.66, 0.52, dot(vCrownRel, SUN));
        float thin = smoothstep(0.38, 0.94, tex.r) * (0.45 + 0.55 * clamp(vRNorm, 0.0, 1.0)) * (1.0 - twigMask);
        float back = pow(clamp(dot(-V, SUN), 0.0, 1.0), 2.5) * 0.95 + pow(clamp(1.0 - abs(dot(normalize(vFaceN), V)), 0.0, 1.0), 1.5) * 0.24 * (0.35 + 0.65 * crownSelf);
        float sss = back * thin * envSun * vTrans * 0.85;
        float spec = 0.14 * smoothstep(0.55, 0.95, tex.r) * (1.0 - twigMask);
        gl_FragColor = vec4(shadeBroadleaf(albedo, N, V, vCrownRel, vWorld, vHNorm, vRNorm, envSun, vParkGrass, sss, spec, tex.r),
                            smoothstep(edge-.15,edge+.15,coverage));
      }
    `,
  })
}

function createFarCrownMaterial(
  farAtlas: THREE.Texture, lighting: TreeLighting,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { crowns: { value: farAtlas }, ...lighting },
    vertexShader: /* glsl */ `
      ${SHARED_GLSL}
      attribute vec4 aMeta, aRoot, aStyle;
      attribute vec3 aAlbedo;
      varying vec3 vWorld, vCrownRel, vAlbedo, vPlaneAxis;
      varying vec2 vAtlasUv;
      varying float vHNorm, vPlaneId, vTrans, vParkGrass;

      void main() {
        float h = aRoot.w, c = cos(aStyle.x), s = sin(aStyle.x), sp = floor(aStyle.z);
        vec2 xz = vec2(position.x * c - position.z * s, position.x * s + position.z * c) * (h * aStyle.y * 2.0);
        vec3 wp = vec3(aRoot.x + xz.x, aRoot.y + position.y * h, aRoot.z + xz.y);
        wp.xz += treeMacroSway(aRoot.xz, max(0.0, wp.y - aRoot.y), h, fract(aStyle.z));
        vCrownRel = (wp - vec3(aRoot.x, aRoot.y + h * 0.62, aRoot.z)) / max(h * aStyle.y, 1.0);
        vHNorm = clamp((position.y - 0.22) / 0.78, 0.0, 1.0);
        vPlaneId = aMeta.x;
        vAtlasUv = vec2(sp * 0.25, step(2.5, aMeta.x) * 0.5) + vec2((uv.x * 0.98 + 0.01) * 0.25, (uv.y * 0.98 + 0.01) * 0.5);
        float pAng = aStyle.x + (aMeta.x < 0.5 ? 0.08 : aMeta.x < 1.5 ? 1.14 : 2.21);
        vPlaneAxis = vec3(cos(pAng), 0.0, sin(pAng));
        vAlbedo = aAlbedo; vTrans = aStyle.w; vParkGrass = sampleStreetInfo(aRoot.xz).y;
        vWorld = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${SHARED_GLSL}
      uniform sampler2D crowns;
      varying vec3 vWorld, vCrownRel, vAlbedo, vPlaneAxis;
      varying vec2 vAtlasUv;
      varying float vHNorm, vPlaneId, vTrans, vParkGrass;

      void main() {
        vec4 tex = texture2D(crowns, vAtlasUv);
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = distance(cameraPosition, vWorld);
        bool isCap = vPlaneId > 2.5;
        float facing = isCap ? smoothstep(0.10, 0.42, abs(V.y)) : smoothstep(0.04, 0.24, abs(dot(normalize(V.xz + vec2(1e-5)), vec2(-vPlaneAxis.z, vPlaneAxis.x))));
        if (tex.a * facing * (1.0 + 0.26 * smoothstep(260.0, 960.0, dist)) < mix(0.41, 0.34, smoothstep(260.0, 1050.0, dist))) discard;

        float barkMask = isCap ? 0.0 : (1.0 - smoothstep(0.24, 0.35, tex.r)) * (1.0 - smoothstep(0.05, 0.38, vHNorm));
        vec3 leafCol = vAlbedo * mix(0.60, 1.14, smoothstep(0.36, 0.96, tex.r)) * mix(vec3(0.92, 0.97, 1.04), vec3(1.09, 1.05, 0.90), smoothstep(0.35, 0.92, vHNorm) * smoothstep(0.5, 0.95, tex.r));
        vec3 albedo = mix(leafCol, vec3(0.28, 0.25, 0.22), barkMask);

        vec2 nl = tex.gb * 2.0 - 1.0;
        vec3 Nlobe = isCap ? normalize(vec3(nl.x, sqrt(max(0.25, 1.0 - dot(nl, nl))), nl.y)) : normalize(vPlaneAxis * nl.x + vec3(0.0, nl.y * 0.7 + 0.35, 0.0));
        vec3 N = normalize(mix(normalize(vCrownRel * vec3(1.0, 0.85, 1.0) + vec3(0.0, 0.42, 0.0)), Nlobe, 0.34));
        float envSun = buildingDaylight(vWorld);
        float sss = pow(clamp(dot(-V, SUN), 0.0, 1.0), 2.6) * (1.0 - barkMask) * smoothstep(0.35, 0.95, tex.r) * envSun * vTrans * 0.50;
        gl_FragColor = vec4(shadeBroadleaf(albedo, N, V, vCrownRel, vWorld, vHNorm, clamp(length(vCrownRel), 0.0, 1.1), envSun, vParkGrass, sss, 0.0, tex.r), 1.0);
      }
    `,
  })
}

function chooseSpecies(x: number, z: number, h: number, s0: number): number {
  const patch = blockPatch(x, z)
  const onIsland = z > 820 && z < 1120 && Math.abs(x) < 600
  const roll = (s0 * 0.58 + patch * 0.42) % 1
  if (onIsland) {
    // Rich park mix along Roosevelt Island promenade: planes, feathery honey locusts, sculptural oaks, maples
    return roll < 0.30 ? 0 : roll < 0.56 ? 1 : roll < 0.80 ? 2 : 3
  }
  if (h > 11.5) return roll < 0.48 ? 0 : roll < 0.72 ? 2 : roll < 0.88 ? 1 : 3
  return roll < 0.36 ? 0 : roll < 0.58 ? 1 : roll < 0.74 ? 2 : 3
}

function computeTreeAlbedo(sp: SpeciesSpec, patch: number, s1: number, s2: number, h: number): [number, number, number] {
  const warmMix = clamp(s1 * 0.62 + patch * 0.38, 0, 1)
  const gain = 0.84 + s2 * 0.32
  const maturity = clamp((h - 5) / 11, 0, 1)
  const br = (sp.albedo[0] + (sp.warmTip[0] - sp.albedo[0]) * warmMix * 0.55 - maturity * 0.014) * gain
  const bg = (sp.albedo[1] + (sp.warmTip[1] - sp.albedo[1]) * warmMix * 0.55 - maturity * 0.012) * gain
  const bb = (sp.albedo[2] + (sp.warmTip[2] - sp.albedo[2]) * warmMix * 0.45 + (0.5 - patch) * 0.014) * gain
  return [br, bg, bb]
}

export function streetTrees(
  buffer: ArrayBuffer,
  streets: THREE.Texture,
  time: THREE.IUniform<number>,
  shade: THREE.Texture,
  spill: StreetLighting,
): THREE.Object3D {
  const lighting = { streets: { value: streets }, shade: { value: shade }, time, ...spill }
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0 || (buffer.byteLength & 7) !== 0) {
    throw new Error('Invalid street tree survey.')
  }
  const count16 = buffer.byteLength >> 1
  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
  let raw: Int16Array
  if (littleEndian) raw = new Int16Array(buffer)
  else {
    raw = new Int16Array(count16)
    const dv = new DataView(buffer)
    for (let i = 0; i < count16; i++) raw[i] = dv.getInt16(i * 2, true)
  }

  const totalTrees = count16 / 4
  const heroWood: WoodBuilder = { pos: [], nrm: [], bark: [], wind: [], idx: [] }

  // Dynamic arrays for instanced foliage clusters (Hero + Mid), Mid wood, and Far crowns
  const clPosScale: number[] = []
  const clCrown: number[] = []
  const clRoot: number[] = []
  const clMeta: number[] = []
  const clAlbedo: number[] = []

  const midRoot: number[] = []
  const midStyle: number[] = []

  type Crowns = { roots: number[], styles: number[], colors: number[] }
  const distant: Crowns = { roots: [], styles: [], colors: [] }
  const reflected: Crowns = { roots: [], styles: [], colors: [] }

  const pushCluster = (
    cx: number, cy: number, cz: number, rad: number,
    crownX: number, crownY: number, crownZ: number, crownR: number,
    rootX: number, groundY: number, rootZ: number, h: number,
    yaw: number, pitch: number, spIdx: number, seed: number, trans: number,
    ar: number, ag: number, ab: number,
  ) => {
    const [sx, sy, sz] = clearPoint(cx, cy, cz, rad + 0.25, rootX, rootZ)
    clPosScale.push(sx, sy, sz, rad)
    clCrown.push(crownX, crownY, crownZ, crownR)
    clRoot.push(rootX, groundY, rootZ, h)
    clMeta.push(yaw, pitch, spIdx + clamp(seed, 0.01, 0.98), trans)
    clAlbedo.push(ar, ag, ab)
  }

  for (let i = 0; i < totalTrees; i++) {
    const x = raw[i * 4] * 0.1
    const groundY = raw[i * 4 + 1] * 0.1 + 1.05
    const z = raw[i * 4 + 2] * 0.1
    const h = Math.max(3.8, raw[i * 4 + 3] * 0.1)

    const s0 = hash(x, z, 1), s1 = hash(x, z, 2), s2 = hash(x, z, 3), s3 = hash(x, z, 4)
    const patch = blockPatch(x, z)
    const spIdx = chooseSpecies(x, z, h, s0)
    const sp = SPECIES[spIdx]
    const [ar, ag, ab] = computeTreeAlbedo(sp, patch, s1, s2, h)
    const spread = sp.spread * (0.84 + s1 * 0.30)
    const crownR = h * spread
    const baseYaw = s3 * TAU

    const dWalk = distToBox2D(x, z, -24.4, -24.4, 845, 955)
    const dRI = distToBox2D(x, z, -28, 10, 951, 967)
    const dMH = distToBox2D(x, z, -28, 10, -11, 10)
    const dCorr = distToBox2D(x, z, -8, 8, 0, 957)

    const isUltraHero = dWalk <= 42 || dRI <= 36 || dMH <= 30
    const isHero = isUltraHero || dWalk <= 86 || dRI <= 75 || dMH <= 64 || dCorr <= 46
    const isMid = !isHero && (dWalk <= 280 || dRI <= 245 || dMH <= 220 || dCorr <= 240)

    if (isHero) {
      // Curved multi-order wood skeleton with smooth tangential forks & branch-anchored foliage
      const forkH = h * (sp.forkFrac + (s2 - 0.5) * 0.05)
      const stemTopH = h * (sp.crownShape === 1 ? 0.56 : 0.66)
      const rBase = clamp(h * sp.trunkTap * (0.88 + s0 * 0.24), 0.12, 0.34)
      const leanAng = hash(x, z, 5) * TAU
      const leanMag = (0.014 + hash(x, z, 6) * 0.022) * h
      const lx = Math.cos(leanAng) * leanMag
      const lz = Math.sin(leanAng) * leanMag
      const [fx, fy, fz] = clearPoint(x + lx * 0.65, groundY + forkH, z + lz * 0.65, rBase + 0.4, x, z)
      const [tx, ty, tz] = clearPoint(x + lx * 1.1 - lz * 0.25, groundY + stemTopH, z + lz * 1.1 + lx * 0.25, rBase + 0.5, x, z)
      const trunkPts: [number, number, number][] = [
        [x, groundY - 0.85, z],
        [x + lx * 0.06, groundY + 0.45, z + lz * 0.06],
        [x + lx * 0.36 - lz * 0.14, groundY + forkH * 0.55, z + lz * 0.36 + lx * 0.14],
        [fx, fy, fz],
        [(fx + tx) * 0.5 + lz * 0.12, (fy + ty) * 0.5, (fz + tz) * 0.5 - lx * 0.12],
        [tx, ty, tz],
      ]
      addTaperedTube(
        heroWood, trunkPts,
        [rBase * 1.48, rBase * 1.04, rBase * 0.86, rBase * 0.72, rBase * 0.50, rBase * 0.24],
        [0.0, 0.04, 0.14, 0.32, 0.56, 0.78],
        isUltraHero ? 8 : 4, x, groundY, z, h, spIdx, s0, 0,
      )

      const tdx = tx - fx, tdy = ty - fy, tdz = tz - fz
      const tLen = Math.hypot(tdx, tdy, tdz) || 1
      const trunkTan: V3 = [tdx / tLen, tdy / tLen, tdz / tLen]
      const crownCenterX = (fx + tx) * 0.5
      const crownCenterY = groundY + h * (sp.crownShape === 1 ? 0.65 : 0.60)
      const crownCenterZ = (fz + tz) * 0.5

      const nLimbs = isUltraHero ? 5 : 4
      const limbSteps = isUltraHero ? 4 : 2
      const limbSides = isUltraHero ? 4 : 3
      const secSteps = isUltraHero ? 3 : 1
      const baseSprigRad = h * (isUltraHero ? 0.135 : 0.178) * (spIdx === 1 ? 1.06 : 1.0)

      // Helper: grow a smooth curved branch starting tangent to its parent & attach cohesive foliage along it
      const growBranch = (
        p0: V3, parentTan: V3, endTarget: V3, r0: number, r1: number,
        steps: number, sides: number, cDepth0: number, vOff: number,
        archLift: number, padClear: number,
      ) => {
        const p3 = clearPoint(endTarget[0], endTarget[1], endTarget[2], padClear, x, z)
        const span = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) || 0.5
        const p1: V3 = [
          p0[0] + parentTan[0] * span * 0.34,
          p0[1] + parentTan[1] * span * 0.34,
          p0[2] + parentTan[2] * span * 0.34,
        ]
        const p2: V3 = [
          p0[0] + (p3[0] - p0[0]) * 0.68,
          p0[1] + (p3[1] - p0[1]) * 0.64 + archLift * span,
          p0[2] + (p3[2] - p0[2]) * 0.68,
        ]
        const pts = bezierCurve(p0, p1, p2, p3, steps)
        const rads: number[] = []
        const cDepths: number[] = []
        for (let k = 0; k <= steps; k++) {
          const u = k / steps
          // Flared organic branch collar at junction (k=0) tapering smoothly to tip
          const collar = k === 0 ? 1.24 : 1.0
          rads.push((r0 + (r1 - r0) * Math.pow(u, 0.85)) * collar)
          cDepths.push(cDepth0 + (0.96 - cDepth0) * u)
        }
        addTaperedTube(heroWood, pts, rads, cDepths, sides, x, groundY, z, h, spIdx, s0, vOff)
        return { p0, p1, p2, p3, pts }
      }

      for (let m = 0; m < nLimbs; m++) {
        const hs = hash(x + m * 3.7, z - m * 2.1, 10 + m)
        const hs2 = hash(x - m * 1.9, z + m * 4.3, 20 + m)
        const uStem = nLimbs > 1 ? m / (nLimbs - 1) : 0.5
        const oPt: V3 = [fx + tdx * uStem, fy + tdy * uStem, fz + tdz * uStem]
        const az = baseYaw + m * GOLDEN + (hs - 0.5) * 0.44
        const isUpper = uStem > 0.65
        const reach = crownR * (isUpper ? 0.48 + hs2 * 0.22 : 0.64 + hs2 * 0.26)
        const topFrac = isUpper
          ? 0.82 + hs * 0.12
          : sp.crownShape === 1
            ? 0.64 + hs * 0.16
            : 0.50 + uStem * 0.24 + hs * 0.12
        const rLimb0 = rBase * (0.48 - 0.14 * uStem) * (0.88 + hs * 0.22)
        const limb = growBranch(
          oPt, trunkTan,
          [oPt[0] + Math.cos(az) * reach, groundY + h * topFrac, oPt[2] + Math.sin(az) * reach],
          rLimb0, rLimb0 * 0.18, limbSteps, limbSides, 0.34 + uStem * 0.22, forkH,
          0.08 * (hs - 0.3), baseSprigRad + 0.30,
        )

        const nSec = isUltraHero ? 3 : 2
        for (let sb = 0; sb < nSec; sb++) {
          const sh = hash(x + m * 7.1 + sb, z + sb * 5.3, 30 + m * 4 + sb)
          const sh2 = hash(x - sb * 4.7, z + m * 6.1, 50 + m * 4 + sb)
          const uAttach = sb === 0 ? 0.45 : sb === 1 ? 0.72 : 0.90
          const aIdx = Math.min(limb.pts.length - 1, Math.round(uAttach * limbSteps))
          const aPt: V3 = limb.pts[aIdx]
          const pTan = bezierTangent(limb.p0, limb.p1, limb.p2, limb.p3, uAttach)
          const sAng = az + (sb === 0 ? -0.64 : sb === 1 ? 0.64 : (sh - 0.5) * 0.75) + (sh - 0.5) * 0.28
          const sLen = crownR * (0.26 + sh2 * 0.18)
          const sLift = h * (0.06 + sh * 0.12) * (sb === 2 ? 1.15 : 0.95)
          const sec = growBranch(
            aPt, pTan,
            [aPt[0] + Math.cos(sAng) * sLen, Math.min(groundY + h * 0.96, aPt[1] + sLift), aPt[2] + Math.sin(sAng) * sLen],
            rLimb0 * (0.36 - sb * 0.04), 0.026, secSteps, 3, 0.60, forkH + 1.8,
            0.05, baseSprigRad + 0.25,
          )

          const anchors = isUltraHero ? [0.34, 0.67, 1.0] : [0.92]
          for (let f = 0; f < anchors.length; f++) {
            const fh = hash(sec.p3[0] + f * 3.1, sec.p3[2] - f * 2.7, 70 + m * 9 + sb * 3 + f)
            const fh2 = hash(sec.p3[0] - f * 1.7, sec.p3[1] + f * 4.1, 90 + m * 9 + sb * 3 + f)
            const pt = sec.pts[Math.min(sec.pts.length - 1, Math.round(anchors[f] * secSteps))]
            const jit = crownR * .095
            const cRad = baseSprigRad * (.81 + fh * .39)
            pushCluster(
              pt[0] + (fh - 0.5) * jit,
              Math.min(groundY + h * 0.99, pt[1] + (fh2 - 0.35) * cRad * 0.35),
              pt[2] + (fh2 - 0.5) * jit,
              cRad, crownCenterX, crownCenterY, crownCenterZ, crownR,
              x, groundY, z, h,
              sAng + fh * TAU, (fh2 - 0.5) * 1.05, spIdx, s0, sp.translucency, ar, ag, ab,
            )
          }
        }

        // Cohesive foliage collar directly on outer primary limb tip & upper shoulder
        const pMid = limb.pts[Math.max(1, limb.pts.length - 2)]
        pushCluster(
          limb.p3[0], limb.p3[1] + baseSprigRad * 0.10, limb.p3[2], baseSprigRad * (1.02 + hs * 0.22),
          crownCenterX, crownCenterY, crownCenterZ, crownR,
          x, groundY, z, h,
          az + GOLDEN * m, (hs2 - 0.5) * 0.42, spIdx, s0, sp.translucency, ar, ag, ab,
        )
        pushCluster(
          pMid[0], pMid[1] + baseSprigRad * 0.12, pMid[2], baseSprigRad * (0.94 + hs2 * 0.18),
          crownCenterX, crownCenterY, crownCenterZ, crownR,
          x, groundY, z, h,
          az + hs * TAU, (hs - 0.5) * 0.42, spIdx, s0, sp.translucency, ar, ag, ab,
        )
      }

      // Real forked upper-crown leader branches carry the apex dome (no detached floating crown puffs)
      const nApex = isUltraHero ? 3 : 2
      for (let d = 0; d < nApex; d++) {
        const dh = hash(x + d * 5.9, z - d * 4.1, 130 + d)
        const dh2 = hash(x - d * 3.3, z + d * 6.7, 150 + d)
        const da = baseYaw + d * GOLDEN + (dh - 0.5) * 0.55
        const dr = crownR * (d === 0 ? 0.14 : 0.26 + dh * 0.18)
        const dy = groundY + h * (d === 0 ? 0.90 + dh2 * 0.06 : 0.78 + dh2 * 0.12)
        const apex = growBranch(
          [tx, ty, tz], trunkTan,
          [tx + Math.cos(da) * dr, dy, tz + Math.sin(da) * dr],
          rBase * 0.24, 0.025, secSteps, 3, 0.74, stemTopH, 0.04, baseSprigRad + 0.25,
        )
        for (const u of [0.65, 1.0]) {
          const pt = apex.pts[Math.min(apex.pts.length - 1, Math.round(u * secSteps))]
          pushCluster(
            pt[0], pt[1], pt[2], baseSprigRad * (1.02 + dh * 0.28),
            crownCenterX, crownCenterY, crownCenterZ, crownR,
            x, groundY, z, h,
            da + u * 2.1 + dh2 * TAU, (dh - 0.5) * 0.42, spIdx, s0, sp.translucency, ar, ag, ab,
          )
        }
      }
    } else if (isMid) {
      // Mid-range tree: 28-tri instanced forked wood + 7 lush asymmetric 3D lobe foliage clusters
      const leanX = (hash(x, z, 5) - 0.5) * 0.065
      const spreadScale = spread / 0.37
      midRoot.push(x, groundY, z, h)
      midStyle.push(baseYaw, spreadScale, leanX, spIdx + clamp(s0, 0.01, 0.98))

      const crownCenterX = x + Math.cos(baseYaw) * leanX * h * 0.5
      const crownCenterY = groundY + h * (sp.crownShape === 1 ? 0.66 : 0.60)
      const crownCenterZ = z + Math.sin(baseYaw) * leanX * h * 0.5
      const nLobes = 7
      for (let l = 0; l < nLobes; l++) {
        const lh = hash(x + l * 4.3, z - l * 3.1, 40 + l)
        const lh2 = hash(x - l * 2.9, z + l * 5.7, 60 + l)
        const isDome = l < 2
        const a = baseYaw + l * GOLDEN + (lh - 0.5) * 0.45
        const rOff = isDome ? crownR * (0.08 + lh * 0.18) : crownR * (0.42 + lh * 0.30)
        const hFrac = isDome
          ? (l === 0 ? 0.85 : 0.74) + (lh2 - 0.5) * 0.08
          : sp.crownShape === 1
            ? 0.56 + lh2 * 0.24
            : 0.42 + ((l - 2) / 4) * 0.34 + (lh2 - 0.5) * 0.10
        const cRad = h * (isDome ? 0.245 : 0.212 + lh * 0.072) * (spIdx === 1 ? 1.05 : 1.0)
        pushCluster(
          crownCenterX + Math.cos(a) * rOff,
          groundY + h * hFrac,
          crownCenterZ + Math.sin(a) * rOff,
          cRad, crownCenterX, crownCenterY, crownCenterZ, crownR,
          x, groundY, z, h,
          a + lh * TAU, (lh2 - 0.5) * 0.48, spIdx, s0, sp.translucency, ar, ag, ab,
        )
      }
    }
    // The river only needs the silhouette, not the branches, of near trees.
    const crowns = isHero || isMid ? reflected : distant
    if (crowns === reflected && (z < 360 || z > 1100)) continue
    crowns.roots.push(x, groundY, z, h)
    crowns.styles.push(baseYaw, spread, spIdx + clamp(s0, .01, .98), sp.translucency)
    crowns.colors.push(ar, ag, ab)
  }

  const group = new THREE.Group()
  group.name = 'city-trees'

  const sprigAtlas = createSprigAtlas()
  const farAtlas = createFarCrownAtlas()

  if (heroWood.idx.length > 0) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(heroWood.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(heroWood.nrm, 3))
    geo.setAttribute('aBark', new THREE.Float32BufferAttribute(heroWood.bark, 4))
    geo.setAttribute('aWind', new THREE.Float32BufferAttribute(heroWood.wind, 4))
    geo.setIndex(heroWood.idx)
    const mesh = new THREE.Mesh(geo, createWoodMaterial(false, lighting))
    mesh.name = 'city-trees-hero-wood'
    mesh.frustumCulled = false
    group.add(mesh)
  }

  if (midRoot.length > 0) {
    const geo = createMidWoodGeometry()
    geo.instanceCount = midRoot.length / 4
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(midRoot), 4))
    geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(new Float32Array(midStyle), 4))
    const mesh = new THREE.Mesh(geo, createWoodMaterial(true, lighting))
    mesh.name = 'city-trees-mid-wood'
    mesh.frustumCulled = false
    group.add(mesh)
  }

  if (clPosScale.length > 0) {
    const geo = createClusterGeometry()
    geo.instanceCount = clPosScale.length / 4
    geo.setAttribute('aPosScale', new THREE.InstancedBufferAttribute(new Float32Array(clPosScale), 4))
    geo.setAttribute('aCrown', new THREE.InstancedBufferAttribute(new Float32Array(clCrown), 4))
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(clRoot), 4))
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array(clMeta), 4))
    geo.setAttribute('aAlbedo', new THREE.InstancedBufferAttribute(new Float32Array(clAlbedo), 3))
    const mesh = new THREE.Mesh(geo, createClusterMaterial(sprigAtlas, lighting))
    mesh.name = 'city-trees-foliage'
    mesh.frustumCulled = false
    group.add(mesh)
  }

  const crownMaterial = createFarCrownMaterial(farAtlas, lighting)
  for (const crowns of [distant, reflected]) {
    if (!crowns.roots.length) continue
    const geo = createFarCrownGeometry()
    geo.instanceCount = crowns.roots.length / 4
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(crowns.roots), 4))
    geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(new Float32Array(crowns.styles), 4))
    geo.setAttribute('aAlbedo', new THREE.InstancedBufferAttribute(new Float32Array(crowns.colors), 3))
    const mesh = new THREE.Mesh(geo, crownMaterial)
    mesh.name = crowns === reflected ? 'city-trees-reflection' : 'city-trees-far'
    mesh.frustumCulled = false
    if (crowns === reflected) mesh.layers.set(1)
    else mesh.layers.enable(1)
    group.add(mesh)
  }

  return group
}
