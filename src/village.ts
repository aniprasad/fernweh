import * as THREE from 'three'

const Kind = { Wall: 0, Roof: 1, Soffit: 2, Chimney: 3, ChimneyCap: 4 } as const
const Arch = { DarkChalet: 0, HoneyChalet: 1, PlasterHouse: 2, GrandHotel: 3, RusticBarn: 4 } as const
const Roof = { Clay: 0, Slate: 1, Metal: 2, Wood: 3, Gravel: 4 } as const

type ArchId = (typeof Arch)[keyof typeof Arch]
type RoofId = (typeof Roof)[keyof typeof Roof]

interface Panel {
  nx: number; nz: number; d: number; area: number
  tris: number[]
  uMin: number; uMax: number; width: number
  yMin: number; yMax: number
  eaveL: number; eaveR: number; peakAbove: number; peakU: number
  isGable: boolean; isPrimary: boolean
  bal0: boolean; bal1: boolean; flowers: boolean
}

function hash13(x: number, y: number, z: number): number {
  let px = (x * 0.1031) % 1; if (px < 0) px += 1
  let py = (y * 0.1031) % 1; if (py < 0) py += 1
  let pz = (z * 0.1031) % 1; if (pz < 0) pz += 1
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33)
  px += d; py += d; pz += d
  const v = (px + py) * pz
  return v - Math.floor(v)
}

export function village(
  buffer: ArrayBuffer,
  chalets: THREE.Texture,
  atmosphere: string,
  relief: THREE.Texture,
  clouds: THREE.Texture,
  canopy: THREE.Texture,
  time: THREE.IUniform<number>,
) {
  const raw = new Int16Array(buffer)
  if (!raw.length || raw.length % 12) throw new Error('Invalid Wengen building data.')
  const triCount = raw.length / 12

  const vx = new Float32Array(triCount * 3)
  const vy = new Float32Array(triCount * 3)
  const vz = new Float32Array(triCount * 3)
  const tnx = new Float32Array(triCount)
  const tny = new Float32Array(triCount)
  const tnz = new Float32Array(triCount)
  const tarea = new Float32Array(triCount)
  const tr = new Uint8Array(triCount)
  const tg = new Uint8Array(triCount)
  const tb = new Uint8Array(triCount)

  for (let t = 0; t < triCount; t++) {
    const o = t * 12, v0 = t * 3
    const x0 = raw[o] * 0.1, y0 = raw[o + 1] * 0.1, z0 = raw[o + 2] * 0.1
    const x1 = raw[o + 3] * 0.1, y1 = raw[o + 4] * 0.1, z1 = raw[o + 5] * 0.1
    const x2 = raw[o + 6] * 0.1, y2 = raw[o + 7] * 0.1, z2 = raw[o + 8] * 0.1
    vx[v0] = x0; vy[v0] = y0; vz[v0] = z0
    vx[v0 + 1] = x1; vy[v0 + 1] = y1; vz[v0 + 1] = z1
    vx[v0 + 2] = x2; vy[v0 + 2] = y2; vz[v0 + 2] = z2
    tr[t] = Math.max(0, Math.min(255, raw[o + 9]))
    tg[t] = Math.max(0, Math.min(255, raw[o + 10]))
    tb[t] = Math.max(0, Math.min(255, raw[o + 11]))
    const e1x = x1 - x0, e1y = y1 - y0, e1z = z1 - z0
    const e2x = x2 - x0, e2y = y2 - y0, e2z = z2 - z0
    const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x
    const len = Math.hypot(cx, cy, cz)
    tarea[t] = len * 0.5
    if (len > 1e-6) { tnx[t] = cx / len; tny[t] = cy / len; tnz[t] = cz / len }
  }

  // Group consecutive triangles into buildings by equal roof RGB + XZ proximity
  const bStarts: number[] = [], bEnds: number[] = []
  const bBox: [number, number, number, number][] = []
  if (triCount > 0) {
    let start = 0
    let bx0 = Math.min(vx[0], vx[1], vx[2]), bx1 = Math.max(vx[0], vx[1], vx[2])
    let bz0 = Math.min(vz[0], vz[1], vz[2]), bz1 = Math.max(vz[0], vz[1], vz[2])
    for (let t = 1; t < triCount; t++) {
      const v0 = t * 3
      const x0 = Math.min(vx[v0], vx[v0 + 1], vx[v0 + 2]), x1 = Math.max(vx[v0], vx[v0 + 1], vx[v0 + 2])
      const z0 = Math.min(vz[v0], vz[v0 + 1], vz[v0 + 2]), z1 = Math.max(vz[v0], vz[v0 + 1], vz[v0 + 2])
      const sameRgb = tr[t] === tr[t - 1] && tg[t] === tg[t - 1] && tb[t] === tb[t - 1]
      if (!sameRgb || Math.max(0, x0 - bx1, bx0 - x1, z0 - bz1, bz0 - z1) > 10.0) {
        bStarts.push(start); bEnds.push(t); bBox.push([bx0, bx1, bz0, bz1])
        start = t; bx0 = x0; bx1 = x1; bz0 = z0; bz1 = z1
      } else {
        if (x0 < bx0) bx0 = x0; if (x1 > bx1) bx1 = x1
        if (z0 < bz0) bz0 = z0; if (z1 > bz1) bz1 = z1
      }
    }
    bStarts.push(start); bEnds.push(triCount); bBox.push([bx0, bx1, bz0, bz1])
  }

  const pos: number[] = [], nrm: number[] = [], roofCol: number[] = []
  const meta: number[] = [], span: number[] = [], prof: number[] = []

  const pushTri = (
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
    nx: number, ny: number, nz: number, r: number, g: number, b: number,
    m0: number, m1: number, m2: number, m3: number,
    sa0: number, sa1: number, sa2: number, sa3: number,
    sb0: number, sb1: number, sb2: number, sb3: number,
    sc0: number, sc1: number, sc2: number, sc3: number,
    p0: number, p1: number, p2: number, p3: number,
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
    roofCol.push(r, g, b, r, g, b, r, g, b)
    meta.push(m0, m1, m2, m3, m0, m1, m2, m3, m0, m1, m2, m3)
    span.push(sa0, sa1, sa2, sa3, sb0, sb1, sb2, sb3, sc0, sc1, sc2, sc3)
    prof.push(p0, p1, p2, p3, p0, p1, p2, p3, p0, p1, p2, p3)
  }

  const pushQuad = (
    ax: number, ay: number, az: number, ua: number, va: number,
    bx: number, by: number, bz: number, ub: number, vb: number,
    cx: number, cy: number, cz: number, uc: number, vc: number,
    dx: number, dy: number, dz: number, ud: number, vd: number,
    r: number, g: number, b: number, kind: number, bId: number, packed: number, s2: number,
  ) => {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-6) return
    nx /= l; ny /= l; nz /= l
    pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, r, g, b, kind, bId, packed, 0, ua, va, s2, 0, ub, vb, s2, 0, uc, vc, s2, 0, 0, 0, 0, 0)
    pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, nx, ny, nz, r, g, b, kind, bId, packed, 0, ua, va, s2, 0, uc, vc, s2, 0, ud, vd, s2, 0, 0, 0, 0, 0)
  }

  for (let b = 0; b < bStarts.length; b++) {
    const s = bStarts[b], e = bEnds[b]
    const [bx0, bx1, bz0, bz1] = bBox[b]
    const cx = 0.5 * (bx0 + bx1), cz = 0.5 * (bz0 + bz1)
    const spanX = bx1 - bx0, spanZ = bz1 - bz0
    const r8 = tr[s], g8 = tg[s], b8 = tb[s]
    const rf = r8 / 255, gf = g8 / 255, bf = b8 / 255

    let yMin = Infinity, yMax = -Infinity
    let upCount = 0, upArea = 0, flatUpArea = 0
    let roofMinY = Infinity, roofMaxY = -Infinity, eaveSum = 0, eaveW = 0

    for (let t = s; t < e; t++) {
      if (tarea[t] < 1e-4) continue
      const v0 = t * 3
      const lo = Math.min(vy[v0], vy[v0 + 1], vy[v0 + 2]), hi = Math.max(vy[v0], vy[v0 + 1], vy[v0 + 2])
      if (lo < yMin) yMin = lo; if (hi > yMax) yMax = hi
      if (tny[t] >= 0.14) {
        upCount++; upArea += tarea[t]
        if (tny[t] > 0.965) flatUpArea += tarea[t]
        if (lo < roofMinY) roofMinY = lo; if (hi > roofMaxY) roofMaxY = hi
        eaveSum += lo * tarea[t]; eaveW += tarea[t]
      }
    }
    if (!Number.isFinite(yMin)) continue

    const flipDownRoofs = upCount === 0
    if (flipDownRoofs) {
      for (let t = s; t < e; t++) {
        if (tarea[t] < 1e-4 || tny[t] > -0.14) continue
        const v0 = t * 3, hi = Math.max(vy[v0], vy[v0 + 1], vy[v0 + 2])
        if (tny[t] < -0.96 && hi < yMin + 0.6) continue
        const lo = Math.min(vy[v0], vy[v0 + 1], vy[v0 + 2])
        upArea += tarea[t]
        if (tny[t] < -0.965) flatUpArea += tarea[t]
        if (lo < roofMinY) roofMinY = lo; if (hi > roofMaxY) roofMaxY = hi
        eaveSum += lo * tarea[t]; eaveW += tarea[t]
      }
    }

    const eaveY = eaveW > 0 ? eaveSum / eaveW : yMax
    if (!Number.isFinite(roofMinY)) { roofMinY = eaveY; roofMaxY = yMax }
    const visibleH = Math.max(3.0, eaveY - (yMin + 3.0))
    const isFlat = upArea > 0 && flatUpArea / upArea > 0.72

    // Stable integer ID per building for drift-free shader hashing
    const bId = Math.floor(hash13(Math.round(cx * 2), Math.round(cz * 2), r8 + g8 * 3) * 2048)
    const h1 = hash13(bId, 11, 1), h2 = hash13(bId, 23, 2), h3 = hash13(bId, 37, 3)

    const approxArea = upArea > 1 ? upArea * 0.85 : spanX * spanZ * 0.65
    let arch: ArchId
    if (approxArea > 465 || visibleH > 17.5 || Math.max(spanX, spanZ) > 34) arch = Arch.GrandHotel
    else if (approxArea < 46 || (visibleH < 5.2 && approxArea < 82)) arch = Arch.RusticBarn
    else if (h1 < 0.37) arch = Arch.DarkChalet
    else if (h1 < 0.70) arch = Arch.HoneyChalet
    else arch = Arch.PlasterHouse

    const roofLuma = 0.299 * rf + 0.587 * gf + 0.114 * bf
    const redness = rf - 0.5 * (gf + bf)
    let roofType: RoofId
    if (isFlat) roofType = Roof.Gravel
    else if (redness > 0.085 && rf > 0.35 && h2 < 0.65) roofType = Roof.Clay
    else if (arch === Arch.RusticBarn) roofType = roofLuma < 0.36 ? Roof.Slate : Roof.Wood
    else if (roofLuma < 0.42) roofType = h2 < 0.72 ? Roof.Slate : Roof.Wood
    else if (roofLuma > 0.59 && Math.abs(rf - bf) < 0.07) roofType = Roof.Metal
    else if (h2 < 0.48) roofType = Roof.Slate
    else if (h2 < 0.84) roofType = Roof.Wood
    else if (h2 < 0.94) roofType = Roof.Metal
    else roofType = Roof.Clay

    const floorH = arch === Arch.GrandHotel ? 3.05 + (bId % 5) * 0.06 : 2.74 + (bId % 5) * 0.05

    // Group coplanar vertical wall triangles using centroid-relative plane distance d
    const panels: Panel[] = []
    let principalAngle = 0, bestWallArea = 0
    for (let t = s; t < e; t++) {
      if (tarea[t] < 1e-4 || Math.abs(tny[t]) >= 0.14) continue
      const hl = Math.hypot(tnx[t], tnz[t])
      if (hl < 1e-5) continue
      const hnx = tnx[t] / hl, hnz = tnz[t] / hl, v0 = t * 3
      const mcx = (vx[v0] + vx[v0 + 1] + vx[v0 + 2]) / 3 - cx
      const mcz = (vz[v0] + vz[v0 + 1] + vz[v0 + 2]) / 3 - cz
      const d = hnx * mcx + hnz * mcz

      let panel: Panel | undefined
      for (const p of panels) {
        if (p.nx * hnx + p.nz * hnz > 0.96 && Math.abs(p.d - d) < 0.75) { panel = p; break }
      }
      if (panel) {
        const w0 = panel.area, w1 = tarea[t]
        const nx = panel.nx * w0 + hnx * w1, nz = panel.nz * w0 + hnz * w1, nl = Math.hypot(nx, nz)
        panel.nx = nx / nl; panel.nz = nz / nl
        panel.d = (panel.d * w0 + d * w1) / (w0 + w1)
        panel.area = w0 + w1
        panel.tris.push(t)
      } else {
        panels.push({
          nx: hnx, nz: hnz, d, area: tarea[t], tris: [t],
          uMin: Infinity, uMax: -Infinity, width: 0, yMin: Infinity, yMax: -Infinity,
          eaveL: 0, eaveR: 0, peakAbove: 0, peakU: 0,
          isGable: false, isPrimary: false, bal0: false, bal1: false, flowers: false,
        })
      }
    }

    let bestScore = -1e9, secondScore = -1e9, bestIdx = -1, secondIdx = -1
    for (let pi = 0; pi < panels.length; pi++) {
      const p = panels[pi], tx = p.nz, tz = -p.nx
      if (p.area > bestWallArea) { bestWallArea = p.area; principalAngle = Math.atan2(tz, tx) }
      for (const t of p.tris) {
        const v0 = t * 3
        for (let k = 0; k < 3; k++) {
          const u = (vx[v0 + k] - cx) * tx + (vz[v0 + k] - cz) * tz, y = vy[v0 + k]
          if (u < p.uMin) p.uMin = u; if (u > p.uMax) p.uMax = u
          if (y < p.yMin) p.yMin = y; if (y > p.yMax) p.yMax = y
        }
      }
      p.width = p.uMax - p.uMin
      if (p.width < 0.25) {
        p.eaveL = p.eaveR = p.yMax
        continue
      }

      const endBand = Math.min(0.9, p.width * 0.22)
      let leftY = -Infinity, rightY = -Infinity, peakY = -Infinity, peakU = p.width * 0.5
      for (const t of p.tris) {
        const v0 = t * 3
        for (let k = 0; k < 3; k++) {
          const uLoc = (vx[v0 + k] - cx) * tx + (vz[v0 + k] - cz) * tz - p.uMin, y = vy[v0 + k]
          if (uLoc <= endBand && y > leftY) leftY = y
          if (uLoc >= p.width - endBand && y > rightY) rightY = y
          if (y > peakY) { peakY = y; peakU = uLoc }
        }
      }
      if (!Number.isFinite(leftY)) leftY = p.yMax
      if (!Number.isFinite(rightY)) rightY = p.yMax
      const rawPeak = Math.max(0, peakY - (leftY + (rightY - leftY) * (peakU / p.width)))
      // Only treat as sloping gable when both eaves align cleanly; stepped wings keep a flat eave profile
      if (Math.abs(leftY - rightY) < 2.2 && rawPeak > 0.75) {
        p.eaveL = leftY; p.eaveR = rightY; p.peakAbove = rawPeak; p.peakU = peakU; p.isGable = true
      } else {
        p.eaveL = p.yMax; p.eaveR = p.yMax; p.peakAbove = 0; p.peakU = p.width * 0.5; p.isGable = false
      }

      if (p.width >= 4.4 && p.yMax - yMin > 5.5) {
        const score = p.width * 0.22 + (p.nz * 0.75 - p.nx * 0.65) * 2.2 + (p.isGable ? 2.6 : 0)
        if (score > bestScore) { secondScore = bestScore; secondIdx = bestIdx; bestScore = score; bestIdx = pi }
        else if (score > secondScore) { secondScore = score; secondIdx = pi }
      }
    }
    if (bestIdx >= 0) panels[bestIdx].isPrimary = true
    if (secondIdx >= 0 && (arch === Arch.GrandHotel || panels[secondIdx].width > 9.5)) panels[secondIdx].isPrimary = true

    // Emit walls with corner-aligned U, eave-anchored storeys, and exact integer metadata
    for (let pi = 0; pi < panels.length; pi++) {
      const p = panels[pi], tx = p.nz, tz = -p.nx
      const panelEave = Math.min(p.eaveL, p.eaveR)
      const facingLift = p.nx * .887 - p.nz * .461
      if ((p.isPrimary || facingLift > .54) && arch !== Arch.RusticBarn && p.width >= 5.8) {
        const clearH = panelEave - (yMin + 3.0)
        if (clearH >= floorH * 1.45) {
          p.bal0 = hash13(bId, pi, 101) < (arch === Arch.GrandHotel ? .51 : .74)
          p.bal1 = clearH > floorH * 2.45 && hash13(bId, pi, 203) < (p.bal0 ? .78 : .30)
          p.flowers = hash13(bId, pi, 307) < 0.40
        }
      }
      const flags = (p.isPrimary ? 1 : 0) | (p.isGable ? 2 : 0) | (p.bal0 ? 4 : 0) | (p.bal1 ? 8 : 0) | (p.flowers ? 16 : 0)
      const packed = arch + roofType * 8 + flags * 64
      for (const t of p.tris) {
        const v0 = t * 3
        const ua = (vx[v0] - cx) * tx + (vz[v0] - cz) * tz - p.uMin
        const ub = (vx[v0 + 1] - cx) * tx + (vz[v0 + 1] - cz) * tz - p.uMin
        const uc = (vx[v0 + 2] - cx) * tx + (vz[v0 + 2] - cz) * tz - p.uMin
        pushTri(
          vx[v0], vy[v0], vz[v0], vx[v0 + 1], vy[v0 + 1], vz[v0 + 1], vx[v0 + 2], vy[v0 + 2], vz[v0 + 2],
          tnx[t], tny[t], tnz[t], r8, g8, b8, Kind.Wall, bId, packed, pi,
          ua, p.width, panelEave, yMin, ub, p.width, panelEave, yMin, uc, p.width, panelEave, yMin,
          p.eaveL, p.eaveR, p.peakAbove, p.peakU,
        )
      }
    }

    // Emit slope-aligned roofs, shaded wooden eave soffits, and track highest ridge edge for chimney
    const roofRise = Math.max(0.4, roofMaxY - roofMinY)
    const cosP = Math.cos(principalAngle), sinP = Math.sin(principalAngle)
    let bestRidgeLen = 0, rAx = 0, rAy = 0, rAz = 0, rBx = 0, rBy = 0, rBz = 0

    for (let t = s; t < e; t++) {
      if (tarea[t] < 1e-4 || Math.abs(tny[t]) < 0.14) continue
      const v0 = t * 3, ny0 = tny[t]
      const tyMax = Math.max(vy[v0], vy[v0 + 1], vy[v0 + 2])
      if (ny0 < -0.96 && tyMax < yMin + 0.6) continue

      const isUp = ny0 >= 0.14 || (flipDownRoofs && ny0 <= -0.14)
      if (!isUp) {
        const hl = Math.hypot(tnx[t], tnz[t])
        const rx = hl > 0.05 ? -tnz[t] / hl : cosP, rz = hl > 0.05 ? tnx[t] / hl : sinP
        const dx = hl > 0.05 ? tnx[t] / hl : -sinP, dz = hl > 0.05 ? tnz[t] / hl : cosP
        pushTri(
          vx[v0], vy[v0], vz[v0], vx[v0 + 1], vy[v0 + 1], vz[v0 + 1], vx[v0 + 2], vy[v0 + 2], vz[v0 + 2],
          tnx[t], ny0, tnz[t], r8, g8, b8, Kind.Soffit, bId, arch + roofType * 8, 0,
          (vx[v0] - cx) * rx + (vz[v0] - cz) * rz, (vx[v0] - cx) * dx + (vz[v0] - cz) * dz, 0, 0,
          (vx[v0 + 1] - cx) * rx + (vz[v0 + 1] - cz) * rz, (vx[v0 + 1] - cx) * dx + (vz[v0 + 1] - cz) * dz, 0, 0,
          (vx[v0 + 2] - cx) * rx + (vz[v0 + 2] - cz) * rz, (vx[v0 + 2] - cx) * dx + (vz[v0 + 2] - cz) * dz, 0, 0,
          0, 0, 0, 0,
        )
        continue
      }

      const flip = ny0 < 0
      const nx = flip ? -tnx[t] : tnx[t], ny = flip ? -ny0 : ny0, nz = flip ? -tnz[t] : tnz[t]
      const i0 = v0, i1 = flip ? v0 + 2 : v0 + 1, i2 = flip ? v0 + 1 : v0 + 2
      const ax = vx[i0], ay = vy[i0], az = vz[i0], bx = vx[i1], by = vy[i1], bz = vz[i1], cx0 = vx[i2], cy0 = vy[i2], cz0 = vz[i2]
      const hl = Math.hypot(nx, nz)
      let alX = cosP, alZ = sinP, dnX = -sinP, dnY = 0, dnZ = cosP
      if (hl > 0.05) { alX = -nz / hl; alZ = nx / hl; dnX = (nx / hl) * ny; dnY = -hl; dnZ = (nz / hl) * ny }
      const localRoof = ny > 0.965 ? Roof.Gravel : roofType
      const slopeId = Math.round(((Math.atan2(nz, nx) / Math.PI) + 1) * 16)
      pushTri(
        ax, ay, az, bx, by, bz, cx0, cy0, cz0, nx, ny, nz, r8, g8, b8, Kind.Roof, bId, arch + localRoof * 8, slopeId,
        (ax - cx) * alX + (az - cz) * alZ, (ax - cx) * dnX + (ay - roofMaxY) * dnY + (az - cz) * dnZ, (ay - roofMinY) / roofRise, 0,
        (bx - cx) * alX + (bz - cz) * alZ, (bx - cx) * dnX + (by - roofMaxY) * dnY + (bz - cz) * dnZ, (by - roofMinY) / roofRise, 0,
        (cx0 - cx) * alX + (cz0 - cz) * alZ, (cx0 - cx) * dnX + (cy0 - roofMaxY) * dnY + (cz0 - cz) * dnZ, (cy0 - roofMinY) / roofRise, 0,
        0, 0, 0, 0,
      )

      if (!isFlat && ny < 0.95) {
        const pts: [number, number, number][] = [[ax, ay, az], [bx, by, bz], [cx0, cy0, cz0]]
        for (let k = 0; k < 3; k++) {
          const pa = pts[k], pb = pts[(k + 1) % 3]
          if (pa[1] > roofMaxY - 0.35 && pb[1] > roofMaxY - 0.35) {
            const len = Math.hypot(pb[0] - pa[0], pb[2] - pa[2])
            if (len > bestRidgeLen) { bestRidgeLen = len; rAx = pa[0]; rAy = pa[1]; rAz = pa[2]; rBx = pb[0]; rBy = pb[1]; rBz = pb[2] }
          }
        }
      }
    }

    // Economical seated stone/plaster chimney near roof ridge (10 tris)
    if (!isFlat && arch !== Arch.RusticBarn && upArea > 45 && bestRidgeLen > 2.0 && h3 < 0.78) {
      const tPos = 0.25 + hash13(bId, 41, 4) * 0.50
      const rdx = rBx - rAx, rdz = rBz - rAz, rhl = Math.hypot(rdx, rdz)
      const dirX = rdx / rhl, dirZ = rdz / rhl, perpX = -dirZ, perpZ = dirX
      const off = Math.min(0.65, bestRidgeLen * 0.10) * (hash13(bId, 43, 5) < 0.5 ? 1 : -1)
      const chX = rAx + rdx * tPos + perpX * off, chZ = rAz + rdz * tPos + perpZ * off
      const ridgeY = rAy + (rBy - rAy) * tPos
      const hw = 0.28 + hash13(bId, 47, 6) * 0.10, hd = 0.26 + hash13(bId, 53, 7) * 0.10
      const yBot = ridgeY - 1.5, yTop = ridgeY + 0.85 + hash13(bId, 59, 8) * 0.45
      const c0x = chX - dirX * hw - perpX * hd, c0z = chZ - dirZ * hw - perpZ * hd
      const c1x = chX + dirX * hw - perpX * hd, c1z = chZ + dirZ * hw - perpZ * hd
      const c2x = chX + dirX * hw + perpX * hd, c2z = chZ + dirZ * hw + perpZ * hd
      const c3x = chX - dirX * hw + perpX * hd, c3z = chZ - dirZ * hw + perpZ * hd
      const stone = h2 < 0.48 ? 1 : 0, packed = arch + roofType * 8
      pushQuad(c1x, yTop, c1z, 0, 0, c1x, yBot, c1z, 0, 2, c0x, yBot, c0z, 1, 2, c0x, yTop, c0z, 1, 0, r8, g8, b8, Kind.Chimney, bId, packed, stone)
      pushQuad(c2x, yTop, c2z, 0, 0, c2x, yBot, c2z, 0, 2, c1x, yBot, c1z, 1, 2, c1x, yTop, c1z, 1, 0, r8, g8, b8, Kind.Chimney, bId, packed, stone)
      pushQuad(c3x, yTop, c3z, 0, 0, c3x, yBot, c3z, 0, 2, c2x, yBot, c2z, 1, 2, c2x, yTop, c2z, 1, 0, r8, g8, b8, Kind.Chimney, bId, packed, stone)
      pushQuad(c0x, yTop, c0z, 0, 0, c0x, yBot, c0z, 0, 2, c3x, yBot, c3z, 1, 2, c3x, yTop, c3z, 1, 0, r8, g8, b8, Kind.Chimney, bId, packed, stone)
      const cw = hw + 0.08, cd = hd + 0.08, yCap = yTop + 0.08
      pushQuad(
        chX - dirX * cw - perpX * cd, yCap, chZ - dirZ * cw - perpZ * cd, 0, 0,
        chX - dirX * cw + perpX * cd, yCap, chZ - dirZ * cw + perpZ * cd, 0, 1,
        chX + dirX * cw + perpX * cd, yCap, chZ + dirZ * cw + perpZ * cd, 1, 1,
        chX + dirX * cw - perpX * cd, yCap, chZ + dirZ * cw - perpZ * cd, 1, 0,
        r8, g8, b8, Kind.ChimneyCap, bId, packed, 1,
      )
    }
  }

  chalets.wrapS = THREE.ClampToEdgeWrapping
  chalets.wrapT = THREE.ClampToEdgeWrapping

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('aRoof', new THREE.Uint8BufferAttribute(roofCol, 3, true))
  geo.setAttribute('aMeta', new THREE.Uint16BufferAttribute(meta, 4))
  geo.setAttribute('aSpan', new THREE.Float32BufferAttribute(span, 4))
  geo.setAttribute('aProf', new THREE.Float32BufferAttribute(prof, 4))

  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { chalets: { value: chalets }, relief: { value: relief }, clouds: { value: clouds }, canopy: { value: canopy }, time },
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec3 aRoof;
      attribute vec4 aMeta, aSpan, aProf;
      varying vec3 world, vNormal, vRoof;
      varying vec4 vMeta, vSpan, vProf;
      void main() {
        world = position;
        vNormal = normal;
        vRoof = aRoof;
        vMeta = aMeta;
        vSpan = aSpan;
        vProf = aProf;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D chalets;
      varying vec3 vNormal, vRoof;
      varying vec4 vMeta, vSpan, vProf;

      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash13(vec3(i, 0.0)), hash13(vec3(i + vec2(1.0, 0.0), 0.0)), f.x),
          mix(hash13(vec3(i + vec2(0.0, 1.0), 0.0)), hash13(vec3(i + vec2(1.0, 1.0), 0.0)), f.x),
          f.y
        );
      }

      vec3 sampleTile(vec2 tile, vec2 uv, vec2 duvX, vec2 duvY, bool cx, bool cy) {
        const float GUTTER = 0.25 / 16.0;
        const float SPAN = 0.25 - 2.0 * GUTTER;
        vec2 local = vec2(cx ? clamp(uv.x, 0.0, 1.0) : fract(uv.x), cy ? clamp(uv.y, 0.0, 1.0) : fract(uv.y));
        vec2 ddx = duvX * SPAN, ddy = duvY * SPAN;
        float maxD = SPAN * 0.0625, len = max(length(ddx), length(ddy));
        if (len > maxD) { float sc = maxD / len; ddx *= sc; ddy *= sc; }
        return textureGrad(chalets, tile * 0.25 + GUTTER + local * SPAN, ddx, ddy).rgb;
      }

      float boxMask(vec2 p, vec2 h, vec2 fw) {
        vec2 aa = max(fw, vec2(0.004));
        vec2 m = 1.0 - smoothstep(-aa * 0.5, aa * 0.5, abs(p) - h);
        return m.x * m.y;
      }

      vec3 plasterTint(float h, bool hotel) {
        if (hotel) return h < 0.30 ? vec3(0.96, 0.93, 0.87) : h < 0.60 ? vec3(0.93, 0.88, 0.77) : h < 0.82 ? vec3(0.90, 0.85, 0.77) : vec3(0.88, 0.86, 0.83);
        return h < 0.28 ? vec3(0.95, 0.93, 0.88) : h < 0.54 ? vec3(0.94, 0.89, 0.79) : h < 0.76 ? vec3(0.89, 0.84, 0.74) : h < 0.90 ? vec3(0.86, 0.85, 0.82) : vec3(0.87, 0.78, 0.71);
      }

      vec3 shutterTint(float h) {
        return h < 0.38 ? vec3(0.18, 0.33, 0.23) : h < 0.58 ? vec3(0.45, 0.20, 0.17) : h < 0.76 ? vec3(0.36, 0.25, 0.18) : h < 0.88 ? vec3(0.24, 0.33, 0.40) : vec3(0.22, 0.23, 0.24);
      }

      vec3 reflectSky(vec3 V, vec3 N, float sunVis) {
        vec3 R = reflect(-V, N);
        vec3 sky = mix(vec3(0.64, 0.80, 0.95), vec3(0.21, 0.43, 0.76), smoothstep(0.0, 0.68, R.y));
        vec3 gnd = mix(vec3(0.23, 0.29, 0.22), vec3(0.54, 0.64, 0.74), smoothstep(-0.4, 0.04, R.y));
        return mix(gnd, sky, smoothstep(-0.08, 0.07, R.y)) * (0.72 + 0.28 * sunVis)
             + vec3(1.0, 0.95, 0.84) * pow(max(0.0, dot(R, sunDirection)), 72.0) * sunVis * 1.1;
      }

      vec3 shade(vec3 albedo, vec3 N, vec3 V, float sunVis, float ao, float dirSh, float specS, float specP, float met) {
        float ndl = max(0.0, dot(N, sunDirection));
        vec3 sun = vec3(1.12, 0.99, 0.78) * ndl * sunVis * dirSh;
        vec3 amb = mix(vec3(0.39, 0.37, 0.31), vec3(0.45, 0.56, 0.72), 0.5 + 0.5 * N.y) * (0.86 + 0.14 * sunVis) * ao;
        amb += vec3(0.07, 0.10, 0.14) * max(0.0, dot(N, normalize(vec3(-0.6, 0.2, -0.75)))) * ao;
        vec3 lit = albedo * (amb + sun);
        if (specS > 0.001 && ndl > 0.0) {
          float sp = pow(max(0.0, dot(N, normalize(sunDirection + V))), specP) * specS * sunVis * dirSh;
          lit += mix(vec3(1.0, 0.97, 0.90), albedo * 1.2 + 0.15, met) * sp;
        }
        return lit / (1.0 + 0.16 * max(lit - vec3(0.55), vec3(0.0)));
      }

      float wallRoofY(float u) {
        float W = max(vSpan.y, 0.1);
        float base = mix(vProf.x, vProf.y, clamp(u / W, 0.0, 1.0));
        if (vProf.z <= 0.01) return base;
        float pk = clamp(vProf.w, 0.05, W - 0.05);
        return base + vProf.z * clamp(u < pk ? u / pk : (W - u) / max(0.05, W - pk), 0.0, 1.0);
      }

      void main() {
        vec3 N = normalize(vNormal), V = normalize(cameraPosition - world);
        float sunVis = sunVisibility(world);
        // Step outside the building's own roof cell before testing whether
        // a neighbouring roof or tree intercepts the morning light.
        float outside = max(abs(world.x), abs(world.z));
        float gap = canopyGap(world + 2.2*N + 4.*sunDirection);
        sunVis *= 1. - .88*(1.-smoothstep(-3.,2.5,gap))*(1.-smoothstep(1190.,1270.,outside));
        vec2 dSpanX = dFdx(vSpan.xy), dSpanY = dFdy(vSpan.xy);
        vec2 dWallX = dFdx(vec2(vSpan.x, -world.y)), dWallY = dFdy(vec2(vSpan.x, -world.y));
        vec2 wallFW = max(abs(dWallX) + abs(dWallY), vec2(0.004));

        // Round every discrete varying to exact integers before hashing or branching
        float kind = floor(vMeta.x + 0.5), bId = floor(vMeta.y + 0.5);
        float packed = floor(vMeta.z + 0.5), pId = floor(vMeta.w + 0.5);
        float arch = mod(packed, 8.0), rType = mod(floor(packed / 8.0 + 0.001), 8.0), flags = floor(packed / 64.0 + 0.001);
        bool isPrimary = mod(flags, 2.0) >= 0.5;
        bool isGable = mod(floor(flags / 2.0 + 0.001), 2.0) >= 0.5;
        bool hasBal0 = mod(floor(flags / 4.0 + 0.001), 2.0) >= 0.5;
        bool hasBal1 = mod(floor(flags / 8.0 + 0.001), 2.0) >= 0.5;
        bool hasFlowers = mod(floor(flags / 16.0 + 0.001), 2.0) >= 0.5;

        // 1. Upward Roofs (slope-aligned, muted Swiss photo palette)
        if (kind == 1.0) {
          vec2 tile, sc;
          float specS, specP, met;
          if (rType < 0.5) { tile = vec2(1.0, 1.0); sc = vec2(3.2, 3.6); specS = 0.11; specP = 24.0; met = 0.04; }
          else if (rType < 1.5) { tile = vec2(2.0, 1.0); sc = vec2(3.4, 3.4); specS = 0.16; specP = 36.0; met = 0.10; }
          else if (rType < 2.5) { tile = vec2(3.0, 1.0); sc = vec2(4.0, 5.5); specS = 0.20; specP = 46.0; met = 0.40; }
          else if (rType < 3.5) { tile = vec2(0.0, 2.0); sc = vec2(2.8, 3.3); specS = 0.06; specP = 16.0; met = 0.0; }
          else { tile = vec2(1.0, 2.0); sc = vec2(5.5, 5.5); specS = 0.04; specP = 14.0; met = 0.0; }

          vec3 tex = sampleTile(tile, vSpan.xy / sc, dSpanX / sc, dSpanY / sc, false, false);
          vec3 roofRaw = clamp(vRoof, vec3(0.14), vec3(0.76));
          float luma = dot(roofRaw, vec3(0.299, 0.587, 0.114));
          vec3 roofMuted = mix(vec3(luma), roofRaw, 0.60);
          float rh = hash13(vec3(bId, 17.0, 1.0));
          vec3 tint;
          if (rType < 0.5) {
            tint = mix(mix(vec3(0.45, 0.30, 0.24), vec3(0.38, 0.26, 0.22), rh), roofMuted * vec3(1.00, 0.90, 0.85), 0.52);
            tex /= vec3(0.75, 0.62, 0.54);
          } else if (rType < 1.5) {
            tint = mix(mix(vec3(0.23, 0.25, 0.28), vec3(0.39, 0.38, 0.37), rh), roofMuted * 0.86, 0.55);
            tex /= 0.64;
          } else if (rType < 2.5) {
            tint = mix(mix(vec3(0.42, 0.44, 0.47), vec3(0.33, 0.35, 0.37), rh), roofMuted * 0.82, 0.50);
            tex /= 0.74;
          } else if (rType < 3.5) {
            tint = mix(mix(vec3(0.34, 0.28, 0.23), vec3(0.56, 0.49, 0.40), rh), roofMuted * 0.92, 0.50);
            tex /= 0.64;
          } else {
            tint = mix(vec3(0.47, 0.46, 0.44), vec3(luma * 0.88), 0.50);
            tex /= 0.64;
          }
          float slopeShift = (hash13(vec3(bId, pId, 91.0)) - 0.5) * 0.06;
          float macro = 0.92 + 0.16 * valueNoise(world.xz * 0.13 + vec2(bId * 0.37, 0.0));
          vec3 albedo = clamp(tex * tint * (macro + slopeShift) * mix(0.77, .95, smoothstep(0.0, 0.25, vSpan.z)), vec3(0.04), vec3(0.88));
          gl_FragColor = vec4(aerial(shade(albedo, N, V, sunVis, mix(0.88, 1.0, vSpan.z), 1.0, specS, specP, met)), 1.0);
          return;
        }

        // 2. Eave Undersides (exposed wooden rafters in shade)
        if (kind == 2.0) {
          vec3 soffit = sampleTile(vec2(2.0, 2.0), vSpan.xy / 3.2, dSpanX / 3.2, dSpanY / 3.2, false, false);
          gl_FragColor = vec4(aerial(soffit * vec3(0.32, 0.30, 0.27) * (0.72 + 0.28 * sunVis)), 1.0);
          return;
        }

        // 3. Seated Chimneys & Caps
        if (kind == 3.0 || kind == 4.0) {
          if (kind == 3.0) {
            vec2 sc = vec2(0.45, 0.75);
            vec3 tex = vSpan.z > 0.5
              ? sampleTile(vec2(0.0, 1.0), vSpan.xy * sc, dSpanX * sc, dSpanY * sc, false, false) * vec3(0.95, 0.93, 0.89)
              : sampleTile(vec2(3.0, 0.0), vSpan.xy * sc, dSpanX * sc, dSpanY * sc, false, false) * plasterTint(hash13(vec3(bId, 13.0, 1.0)), false) * 0.92;
            tex *= mix(0.70, 1.0, smoothstep(0.0, 0.35, vSpan.y));
            gl_FragColor = vec4(aerial(shade(tex, N, V, sunVis, 0.92, 1.0, 0.04, 16.0, 0.0)), 1.0);
          } else {
            vec2 d = abs(vSpan.xy - 0.5);
            vec3 cap = mix(vec3(0.29, 0.30, 0.32), vec3(0.06, 0.06, 0.07), step(max(d.x, d.y), 0.32));
            gl_FragColor = vec4(aerial(shade(cap, N, V, sunVis, 0.95, 1.0, 0.25, 38.0, 0.45)), 1.0);
          }
          return;
        }

        // 4. Architectural Walls
        float uLocal = vSpan.x, panelW = max(vSpan.y, 0.1), panelEaveY = vSpan.z, yMin = vSpan.w;
        float floorH = arch > 2.5 && arch < 3.5 ? 3.05 + mod(bId, 5.0) * 0.06 : 2.74 + mod(bId, 5.0) * 0.05;
        float roofGap = max(0.0, wallRoofY(uLocal) - world.y);
        float frieze = 0.34, floorCoord = (panelEaveY - frieze - world.y) / floorH;
        float floorIdx = floor(floorCoord), dy = fract(floorCoord) * floorH;
        float visH = max(3.0, panelEaveY - (yMin + 3.0));
        float plinthFloor = arch > 2.5 && arch < 3.5 ? max(3.0, floor(visH / floorH) - 1.0) : max(2.0, floor(visH / floorH) - 1.0);
        bool inPlinth = floorIdx >= plinthFloor && arch < 3.5;
        bool inGable = world.y > panelEaveY - frieze + 0.05;

        float hTint = hash13(vec3(bId, 47.0, 3.0)), hSub = hash13(vec3(bId, 83.0, 4.0));
        vec2 wpPos = vec2(uLocal, -world.y);
        vec3 wallCol;
        if (arch > 3.5) {
          wallCol = (world.y < yMin + 4.8 && hSub < 0.65)
            ? sampleTile(vec2(0.0, 1.0), wpPos / vec2(3.8, 2.8), dWallX / vec2(3.8, 2.8), dWallY / vec2(3.8, 2.8), false, false)
            : sampleTile(vec2(2.0, 0.0), wpPos / 3.6, dWallX / 3.6, dWallY / 3.6, false, false) * mix(vec3(0.78, 0.71, 0.64), vec3(1.04, 1.02, 0.98), hTint);
        } else if (arch > 2.5) {
          wallCol = inPlinth
            ? sampleTile(vec2(0.0, 1.0), wpPos / vec2(4.2, 3.0), dWallX / vec2(4.2, 3.0), dWallY / vec2(4.2, 3.0), false, false) * vec3(1.06, 1.04, 1.00)
            : sampleTile(hSub < 0.6 ? vec2(3.0, 2.0) : vec2(3.0, 0.0), wpPos / vec2(5.0, 3.2), dWallX / vec2(5.0, 3.2), dWallY / vec2(5.0, 3.2), false, false) * plasterTint(hTint, true);
          if (inGable || (floorIdx == 0. && hSub < .42)) {
            wallCol = sampleTile(vec2(1.,0.),wpPos/4.,dWallX/4.,dWallY/4.,false,false) * (.81+.31*hTint);
          }
        } else if (arch > 1.5) {
          wallCol = inGable
            ? sampleTile(hSub < 0.55 ? vec2(1.0, 0.0) : vec2(0.0, 0.0), wpPos / vec2(4.2, 3.0), dWallX / vec2(4.2, 3.0), dWallY / vec2(4.2, 3.0), false, false)
            : (inPlinth && hSub < 0.5)
              ? sampleTile(vec2(0.0, 1.0), wpPos / vec2(3.8, 2.8), dWallX / vec2(3.8, 2.8), dWallY / vec2(3.8, 2.8), false, false)
              : sampleTile(vec2(3.0, 0.0), wpPos / 5.0, dWallX / 5.0, dWallY / 5.0, false, false) * plasterTint(hTint, false);
        } else if (arch > 0.5) {
          wallCol = inPlinth
            ? (hSub < 0.55 ? sampleTile(vec2(0.0, 1.0), wpPos / vec2(3.8, 2.8), dWallX / vec2(3.8, 2.8), dWallY / vec2(3.8, 2.8), false, false)
                           : sampleTile(vec2(3.0, 0.0), wpPos / 5.0, dWallX / 5.0, dWallY / 5.0, false, false) * plasterTint(hTint * 0.5, false))
            : sampleTile(vec2(0.0, 0.0), wpPos / vec2(4.2, 3.0), dWallX / vec2(4.2, 3.0), dWallY / vec2(4.2, 3.0), false, false) * mix(vec3(0.84, 0.79, 0.72), vec3(1.06, 0.98, 0.89), hTint);
        } else {
          wallCol = inPlinth
            ? (hSub < 0.62 ? sampleTile(vec2(3.0, 0.0), wpPos / 5.0, dWallX / 5.0, dWallY / 5.0, false, false) * vec3(0.92, 0.89, 0.83)
                           : sampleTile(vec2(0.0, 1.0), wpPos / vec2(3.8, 2.8), dWallX / vec2(3.8, 2.8), dWallY / vec2(3.8, 2.8), false, false))
            : sampleTile(vec2(1.0, 0.0), wpPos / vec2(4.2, 3.0), dWallX / vec2(4.2, 3.0), dWallY / vec2(4.2, 3.0), false, false) * mix(vec3(0.82, 0.76, 0.70), vec3(1.12, 1.03, 0.93), hTint);
        }
        wallCol *= 0.94 + 0.12 * valueNoise(vec2(uLocal * 0.22 + bId * 0.41, world.y * 0.18));

        if (arch > 2.5 && arch < 3.5) wallCol *= mix(1.0, 0.92, 1.0 - smoothstep(0.02, 0.10, abs(dy - 0.08)));
        float plinthDist = world.y - (panelEaveY - frieze - plinthFloor * floorH);
        if (arch < 3.5 && abs(plinthDist) < 0.20) wallCol *= mix(1.0, plinthDist < 0.0 ? 0.78 : 0.93, 1.0 - smoothstep(0.0, 0.14, abs(plinthDist)));

        float eaveDepth = (arch > 2.5 && arch < 3.5) ? 0.85 : 1.45;
        float eaveSunSh = mix(0.28, 1.0, smoothstep(0.04, eaveDepth, roofGap));
        float eaveAmbAO = mix(0.64, 1.0, smoothstep(0.0, eaveDepth * 1.15, roofGap));
        float groundAO = mix(0.55, 1.0, smoothstep(yMin + 2., yMin + 9., world.y));

        float margin = arch > 2.5 && arch < 3.5 ? 0.65 : (arch > 3.5 ? 0.85 : 0.74);
        float usable = panelW - 2.0 * margin;
        float targetPitch = arch > 2.5 && arch < 3.5
          ? (2.60 + hash13(vec3(bId, 19.0, 5.0)) * 0.35)
          : arch > 3.5 ? 4.10 : (isPrimary ? (2.80 + hash13(vec3(bId, 23.0, 5.0)) * 0.40) : (3.20 + hash13(vec3(bId, 29.0, 5.0)) * 0.55));
        float numBays = usable < 1.4 ? 0.0 : max(1.0, floor(usable / targetPitch + 0.5));
        if (numBays > 0.5 && usable / numBays < 2.1) numBays = max(1.0, floor(usable / 2.1));

        bool storyWallBal = (floorIdx == 0.0 && hasBal0) || (floorIdx == 1.0 && hasBal1);
        bool aboveBal = (floorIdx == 1.0 && hasBal0) || (floorIdx == 2.0 && hasBal1);
        if (aboveBal && uLocal > margin && uLocal < panelW - margin) {
          eaveSunSh *= mix(0.50, 1.0, smoothstep(0.0, 0.75, dy));
          eaveAmbAO *= mix(0.78, 1.0, smoothstep(0.0, 0.85, dy));
        }

        vec3 composed = wallCol, glassCol = vec3(0.0);
        float glassMask = 0.0, winAO = 1.0;

        if (numBays >= 0.5 && world.y > yMin + 2.3) {
          float pitch = usable / numBays, bayIdx = floor((uLocal - margin) / pitch);
          if (bayIdx >= 0.0 && bayIdx < numBays) {
            float uCenter = margin + (bayIdx + 0.5) * pitch, dx = uLocal - uCenter;
            vec3 wKey = vec3(bId, pId * 31.0 + bayIdx, floorIdx + 16.0);
            float wR1 = hash13(wKey), wR2 = hash13(wKey + vec3(7.0, 19.0, 31.0)), wR3 = hash13(wKey + vec3(13.0, 41.0, 53.0));
            bool showWin = true, isDoor = false, isBarnVent = false;
            float winW = 1.16, winH = 1.32, winTop = 0.46;

            if (floorIdx < -0.5) {
              if (!isGable || floorIdx < -1.5 || abs(uCenter - vProf.w) > max(2.2, pitch * 0.85)) showWin = false;
              else { winW = 0.94; winH = 1.02; winTop = 0.52; }
            } else if (arch > 3.5) {
              isBarnVent = true; showWin = wR1 < 0.34; winW = 0.78; winH = 0.86; winTop = 0.62;
            } else if (inPlinth) {
              if (isPrimary && bayIdx == floor(numBays * 0.5) && floorIdx == plinthFloor) {
                isDoor = true; winW = 1.08; winH = min(2.05, floorH - 0.52); winTop = floorH - winH - 0.08;
              } else { showWin = wR1 < 0.62; winW = 0.88; winH = 0.78; winTop = 0.56; }
            } else if (arch > 2.5) {
              winW = min(1.20, pitch * 0.47); winH = min(1.84, floorH * 0.61); winTop = 0.40;
            } else {
              if (!isPrimary && wR1 > 0.80) showWin = false;
              bool wide = storyWallBal && hash13(vec3(bId, 61.0, 6.0)) < 0.56;
              winW = wide ? min(1.54, pitch * 0.55) : min(1.16, pitch * 0.46);
              winH = wide ? 1.44 : 1.30;
            }

            float winTopY = (panelEaveY - frieze - floorIdx * floorH) - winTop, fPad = 0.10;
            if (min(wallRoofY(uCenter - winW * 0.5 - fPad), wallRoofY(uCenter + winW * 0.5 + fPad)) - winTopY < 0.38) showWin = false;

            if (showWin) {
              vec2 wp = vec2(dx, dy - (winTop + winH * 0.5)), hw = vec2(winW * 0.5, winH * 0.5);
              if (isBarnVent) {
                composed = mix(composed, vec3(0.16, 0.12, 0.09), boxMask(wp, hw + 0.07, wallFW));
                composed = mix(composed, vec3(0.05, 0.04, 0.03), boxMask(wp, hw, wallFW));
              } else if (isDoor) {
                composed = mix(composed, vec3(0.76, 0.72, 0.66), boxMask(wp, hw + 0.10, wallFW));
                vec2 dSc = vec2(0.6, 0.4);
                composed = mix(composed, sampleTile(vec2(1.0, 0.0), vec2(dx, dy) * dSc, dWallX * dSc, dWallY * dSc, false, false) * 0.85, boxMask(wp, hw, wallFW));
              } else {
                float bShutH = hash13(vec3(bId, 53.0, 7.0));
                bool hasShut = (arch < 2.5 && bShutH < 0.74) || (arch > 2.5 && arch < 3.5 && bShutH < 0.40);
                if (inPlinth || floorIdx < -0.5) hasShut = hasShut && (wR2 < 0.45);
                float shutW = min(winW * 0.46, (pitch - winW - 0.24) * 0.5);
                if (shutW < 0.26) hasShut = false;

                vec3 shCol = shutterTint(hash13(vec3(bId, 79.0, 8.0)));
                vec3 frCol = (arch > 0.5 && arch < 1.5 && hSub > 0.72) ? vec3(0.56, 0.42, 0.29) : vec3(0.92, 0.89, 0.83);
                bool bothClosed = hasShut && wR2 > 0.84 && !storyWallBal;
                bool leftOpen = hasShut && !bothClosed, rightOpen = hasShut && !bothClosed && wR2 < 0.72;
                vec2 shSc = vec2(shutW, winH + 0.06);

                if (leftOpen) {
                  float sx = -(hw.x + fPad + shutW * 0.5);
                  float sm = boxMask(vec2(wp.x - sx, wp.y), vec2(shutW * 0.5, hw.y + 0.03), wallFW);
                  winAO *= mix(1.0, 0.74, boxMask(vec2(wp.x - (sx - 0.05), wp.y - 0.04), vec2(shutW * 0.5, hw.y + 0.03), wallFW + 0.04) * (1.0 - sm));
                  if (sm > 0.01) composed = mix(composed, sampleTile(vec2(2.0, 3.0), (vec2(wp.x - sx, wp.y) / shSc) + 0.5, dWallX / shSc, dWallY / shSc, true, true) * shCol * 1.16, sm);
                }
                if (rightOpen) {
                  float sx = +(hw.x + fPad + shutW * 0.5);
                  float sm = boxMask(vec2(wp.x - sx, wp.y), vec2(shutW * 0.5, hw.y + 0.03), wallFW);
                  winAO *= mix(1.0, 0.74, boxMask(vec2(wp.x - (sx + 0.05), wp.y - 0.04), vec2(shutW * 0.5, hw.y + 0.03), wallFW + 0.04) * (1.0 - sm));
                  if (sm > 0.01) composed = mix(composed, sampleTile(vec2(2.0, 3.0), (vec2(wp.x - sx, wp.y) / shSc) + 0.5, dWallX / shSc, dWallY / shSc, true, true) * shCol * 1.16, sm);
                }

                float sillM = boxMask(vec2(wp.x, wp.y - (hw.y + fPad + 0.035)), vec2(hw.x + fPad + 0.06, 0.045), wallFW);
                winAO *= mix(1.0, 0.75, boxMask(vec2(wp.x, wp.y - (hw.y + fPad + 0.11)), vec2(hw.x + fPad + 0.05, 0.055), wallFW + 0.05) * (1.0 - sillM));
                composed = mix(composed, frCol, boxMask(wp, hw + fPad, wallFW));
                composed = mix(composed, frCol * 0.90, sillM);

                float openM = boxMask(wp, hw, wallFW);
                if (openM > 0.01) {
                  vec2 wSz = vec2(winW, winH), guv = clamp((wp / wSz) + 0.5, 0.0, 1.0);
                  if (bothClosed || (hasShut && !rightOpen && wp.x > 0.0)) {
                    vec2 luv = vec2(bothClosed ? fract(guv.x * 2.0) : (guv.x - 0.5) * 2.0, guv.y), lSc = vec2(winW * 0.5, winH);
                    composed = mix(composed, sampleTile(vec2(2.0, 3.0), luv, dWallX / lSc, dWallY / lSc, true, true) * shCol * 1.15, openM);
                  } else {
                    vec3 room = sampleTile(vec2(3.0, 3.0), guv, dWallX / wSz, dWallY / wSz, true, true);
                    if (wR3 < 0.28) room = vec3(0.05, 0.06, 0.075) * (0.85 + 0.3 * (1.0 - guv.y));
                    else if (wR3 > 0.85) room = room * 0.65 + vec3(0.18, 0.12, 0.06) * (1.0 - 0.4 * abs(guv.x - 0.5));
                    else if (wR3 > 0.66) {
                      float bh = 0.28 + fract(wR3 * 7.0) * 0.28;
                      room = mix(room, vec3(0.56, 0.55, 0.51) * (0.90 + 0.10 * sin(guv.y * 90.0)) * (0.45 + 0.45 * sunVis), 1.0 - smoothstep(bh - 0.02, bh + 0.02, guv.y));
                    }
                    float sunSide = dot(vec3(N.z, 0.0, -N.x), sunDirection);
                    float reveal = smoothstep(0.0, 0.14, guv.y) * smoothstep(0.0, 0.12, sunSide > 0.0 ? (1.0 - guv.x) : guv.x);
                    float fres = mix(0.14, 0.84, pow(1.0 - max(0.0, dot(N, V)), 3.6));
                    vec3 gCol = mix(room * mix(0.45, 1.0, reveal), reflectSky(V, N, sunVis * eaveSunSh) * mix(0.55, 1.0, reveal), fres);

                    float mulFade = 1.0 - smoothstep(0.035, 0.11, max(wallFW.x, wallFW.y));
                    float vBar = boxMask(wp, vec2(0.026, hw.y), wallFW);
                    float hBar = boxMask(vec2(wp.x, wp.y + hw.y * 0.24), vec2(hw.x, 0.024), wallFW);
                    float hBar2 = (arch > 2.5 && arch < 3.5) ? boxMask(vec2(wp.x, wp.y - hw.y * 0.28), vec2(hw.x, 0.022), wallFW) : 0.0;
                    float mulM = clamp(max(max(vBar, max(hBar, hBar2)) * mulFade, openM * (1.0 - boxMask(wp, hw - 0.045, wallFW))), 0.0, 1.0);
                    glassCol = mix(gCol, shade(frCol, N, V, sunVis, eaveAmbAO * groundAO, eaveSunSh, 0.04, 16.0, 0.0), mulM);
                    glassMask = openM;
                  }
                }
              }
            }
          }
        }

        if (storyWallBal && uLocal > margin * 0.85 && uLocal < panelW - margin * 0.85 && roofGap > 1.45) {
          float balH = 1.02, balTop = floorH - balH;
          if (dy >= balTop - 0.06) {
            vec2 bSc = vec2(3.0, balH), buv = vec2((uLocal - margin) / 3.0, clamp((dy - balTop) / balH, 0.0, 1.0));
            vec2 bTile = (hasFlowers && hash13(vec3(bId, floor((uLocal - margin) / 3.0), floorIdx + 19.0)) < 0.62) ? vec2(1.0, 3.0) : vec2(0.0, 3.0);
            vec3 balCol = sampleTile(bTile, buv, dWallX / bSc, dWallY / bSc, false, true) * mix(vec3(0.85, 0.81, 0.77), vec3(1.10, 1.03, 0.94), hTint);
            float balA = smoothstep(balTop - 0.03, balTop + 0.03, dy);
            composed = mix(composed, balCol, balA);
            glassMask *= 1.0 - balA;
          }
        }

        vec3 litWall = shade(composed, N, V, sunVis, eaveAmbAO * groundAO * winAO, eaveSunSh, 0.04, 16.0, 0.0);
        gl_FragColor = vec4(aerial(mix(litWall, glassCol, glassMask)), 1.0);
      }
    `,
  }))
  mesh.name = 'village'
  return mesh
}
