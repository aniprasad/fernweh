import * as THREE from 'three'

export interface TrafficSystem {
  group: THREE.Group
  update(seconds: number, eye: THREE.Vector3, frustum?: THREE.Frustum): void
}

export interface TrafficLane {
  length: number
  speed: number
  count: number
  allowBus: boolean
  allowVan: boolean
  shuttle?: boolean
  signal?: boolean
  flowPulse: number
  waveCount: number
  fadeStart: number
  fadeEnd: number
  shadowLift: number
  sample(s: number, lateral: number, out: THREE.Vector3): void
}

type VehicleKind = 'sedan' | 'cab' | 'suv' | 'van' | 'bus'
type SurfaceSpec = readonly [roughness: number, metalness: number, paintMix: number, tag: number]

interface LoftPoint {
  x: number
  y: number
  z: number
  hex: number
  ao: number
  surf: SurfaceSpec
}

interface VehicleDimensions {
  halfW: number
  halfL: number
  height: number
  wheelbase: number
  wheelR: number
}

interface FleetAgent {
  laneIndex: number
  kind: VehicleKind
  phase: number
  reaction: number
  colorHex: number
  scaleX: number
  scaleYZ: number
  latOffset: number
  latFreq: number
  latPhase: number
  lampWarmth: number
  dims: VehicleDimensions
}

interface VehicleLightSpec {
  hlX: number
  hlY: number
  hlZ: number
  tlX: number
  tlY: number
  tlZ: number
  coreScale: number
  extraY: number
  extraZ: number
  extraType: number
}

interface LaneFlow {
  lane: TrafficLane
  speed: number
  pulse1: number
  pulse2: number
  freq1: number
  freq2: number
  phase1: number
  phase2: number
  waveK: number
  waveAmp: number
  waveFreq: number
  wavePhase: number
}

const NEAR_DISTANCE = 132
const NEAR_DIST_SQ = NEAR_DISTANCE * NEAR_DISTANCE

const SURF_PAINT: SurfaceSpec = [0.24, 0.40, 1.0, 0.0]
const SURF_PAINT_SATIN: SurfaceSpec = [0.34, 0.22, 1.0, 0.0]
const SURF_BODY_FIXED: SurfaceSpec = [0.30, 0.20, 0.0, 0.0]
const SURF_GLASS: SurfaceSpec = [0.06, 0.22, 0.0, 1.0]
const SURF_BUS_GLASS: SurfaceSpec = [0.06, 0.22, 0.0, 0.94]
const SURF_TRIM: SurfaceSpec = [0.58, 0.14, 0.0, 0.0]
const SURF_WELL: SurfaceSpec = [0.92, 0.02, 0.0, 0.0]
const SURF_TIRE: SurfaceSpec = [0.86, 0.03, 0.0, 0.0]
const SURF_RIM: SurfaceSpec = [0.26, 0.85, 0.0, 0.0]
const SURF_CHROME: SurfaceSpec = [0.18, 0.90, 0.0, 0.0]
const SURF_HEADLIGHT: SurfaceSpec = [0.12, 0.10, 0.0, 0.25]
const SURF_AMBER: SurfaceSpec = [0.22, 0.10, 0.0, 0.50]
const SURF_TAILLIGHT: SurfaceSpec = [0.18, 0.10, 0.0, 0.75]

const HEX_WHITE = 0xffffff
const HEX_TRIM = 0x22262e
const HEX_TRIM_DARK = 0x171a20
const HEX_WELL = 0x0e1014
const HEX_TIRE = 0x181a1f
const HEX_RIM = 0x9098a3
const HEX_RIM_STEEL = 0x7b848f
const HEX_ROTOR = 0x353b44
const HEX_CHROME = 0xc6cfd8
const HEX_GLASS = 0x182938
const HEX_GLASS_DARK = 0x121e29
const HEX_HEADLIGHT = 0xfff0cc
const HEX_AMBER = 0xf5b942
const HEX_CAB_SIGN = 0xfad67a
const HEX_TAILLIGHT = 0xa81814
const HEX_BUS_WHITE = 0xbab8af

const SEDAN_PALETTE = [
  0x1c2027, 0x333a44, 0x8a929b, 0xbab6ae, 0x1e3046,
  0x44596e, 0x662026, 0x293d36, 0x7c7467, 0x454a52,
]
const SUV_PALETTE = [
  0x1a1d24, 0x2f353e, 0x8f969e, 0xb7b3ab, 0x1f3045,
  0x3e4841, 0x572228, 0x6f6b63, 0x252a32,
]
const CAB_PALETTE = [0xdc9c10, 0xe2970e, 0xd59212, 0xe6a415]
const VAN_PALETTE = [0xbab8b0, 0xc0beb6, 0x8e959e, 0x26364b, 0x383f49, 0x50667c]
const BUS_PALETTE = [0x1c528e, 0x205796]

const VEHICLE_DIMS: Record<VehicleKind, VehicleDimensions> = {
  sedan: { halfW: 0.92, halfL: 2.34, height: 1.44, wheelbase: 2.78, wheelR: 0.34 },
  cab: { halfW: 0.94, halfL: 2.37, height: 1.68, wheelbase: 2.82, wheelR: 0.35 },
  suv: { halfW: 0.98, halfL: 2.42, height: 1.72, wheelbase: 2.88, wheelR: 0.39 },
  van: { halfW: 1.02, halfL: 2.72, height: 2.26, wheelbase: 3.32, wheelR: 0.39 },
  bus: { halfW: 1.26, halfL: 5.70, height: 3.08, wheelbase: 6.50, wheelR: 0.49 },
}

const VEHICLE_LIGHTS: Record<VehicleKind, VehicleLightSpec> = {
  sedan: { hlX: 0.54, hlY: 0.53, hlZ: 2.40, tlX: 0.55, tlY: 0.75, tlZ: -2.39, coreScale: 1.00, extraY: 0, extraZ: 0, extraType: 0 },
  cab: { hlX: 0.55, hlY: 0.58, hlZ: 2.43, tlX: 0.56, tlY: 0.79, tlZ: -2.42, coreScale: 1.00, extraY: 1.70, extraZ: -0.14, extraType: 1 },
  suv: { hlX: 0.58, hlY: 0.72, hlZ: 2.48, tlX: 0.59, tlY: 0.91, tlZ: -2.47, coreScale: 1.06, extraY: 0, extraZ: 0, extraType: 0 },
  van: { hlX: 0.66, hlY: 0.84, hlZ: 2.79, tlX: 0.83, tlY: 1.05, tlZ: -2.78, coreScale: 1.14, extraY: 0, extraZ: 0, extraType: 0 },
  bus: { hlX: 0.88, hlY: 0.90, hlZ: 5.79, tlX: 1.04, tlY: 1.21, tlZ: -5.76, coreScale: 1.28, extraY: 2.82, extraZ: 5.62, extraType: 2 },
}

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

class VehicleMeshBuilder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly surfaces: number[] = []
  private readonly axles: number[] = []
  private readonly indices: number[] = []
  private readonly tmpColor = new THREE.Color()

  private pushVertex(
    x: number,
    y: number,
    z: number,
    hex: number,
    ao: number,
    surf: SurfaceSpec,
    axleY = 0,
    axleZ = 0,
    farRoofFlag = 0,
  ): number {
    const idx = this.positions.length / 3
    this.positions.push(x, y, z)
    this.normals.push(0, 0, 0)
    this.tmpColor.setHex(hex)
    this.colors.push(this.tmpColor.r * ao, this.tmpColor.g * ao, this.tmpColor.b * ao)
    this.surfaces.push(surf[0], surf[1], surf[2], surf[3])
    this.axles.push(axleY, axleZ, farRoofFlag)
    return idx
  }

  private addTriangle(a: number, b: number, c: number) {
    this.indices.push(a, b, c)
    const p = this.positions
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2]
    const bx = p[b * 3] - ax, by = p[b * 3 + 1] - ay, bz = p[b * 3 + 2] - az
    const cx = p[c * 3] - ax, cy = p[c * 3 + 1] - ay, cz = p[c * 3 + 2] - az
    const nx = by * cz - bz * cy
    const ny = bz * cx - bx * cz
    const nz = bx * cy - by * cx
    for (const v of [a, b, c]) {
      this.normals[v * 3] += nx
      this.normals[v * 3 + 1] += ny
      this.normals[v * 3 + 2] += nz
    }
  }

  addLoft(rings: LoftPoint[][], flipWinding = false, farRoofFlag = 0) {
    const ringCount = rings.length
    if (ringCount < 2) return
    const cols = rings[0].length
    const base = this.positions.length / 3
    for (let i = 0; i < ringCount; i++) {
      const ring = rings[i]
      for (let j = 0; j < cols; j++) {
        const pt = ring[j]
        this.pushVertex(pt.x, pt.y, pt.z, pt.hex, pt.ao, pt.surf, 0, 0, farRoofFlag)
      }
    }
    for (let i = 0; i < ringCount - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = base + i * cols + j
        const b = a + 1
        const c = base + (i + 1) * cols + j
        const d = c + 1
        if (flipWinding) {
          this.addTriangle(a, c, b)
          this.addTriangle(b, c, d)
        } else {
          this.addTriangle(a, b, c)
          this.addTriangle(b, d, c)
        }
      }
    }
  }

  addMirroredLoft(rings: LoftPoint[][], flipBase = false, farRoofFlag = 0) {
    this.addLoft(rings, flipBase, farRoofFlag)
    const mirrored = rings.map(ring => ring.map(pt => ({ ...pt, x: -pt.x })))
    this.addLoft(mirrored, !flipBase, farRoofFlag)
  }

  addQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    hex: number,
    ao: number,
    surf: SurfaceSpec,
    axleY = 0,
    axleZ = 0,
    farRoofFlag = 0,
  ) {
    const i0 = this.pushVertex(p0[0], p0[1], p0[2], hex, ao, surf, axleY, axleZ, farRoofFlag)
    const i1 = this.pushVertex(p1[0], p1[1], p1[2], hex, ao, surf, axleY, axleZ, farRoofFlag)
    const i2 = this.pushVertex(p2[0], p2[1], p2[2], hex, ao, surf, axleY, axleZ, farRoofFlag)
    const i3 = this.pushVertex(p3[0], p3[1], p3[2], hex, ao, surf, axleY, axleZ, farRoofFlag)
    this.addTriangle(i0, i1, i2)
    this.addTriangle(i0, i2, i3)
  }

  addMirroredQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    hex: number,
    ao: number,
    surf: SurfaceSpec,
    farRoofFlag = 0,
  ) {
    this.addQuad(p0, p1, p2, p3, hex, ao, surf, 0, 0, farRoofFlag)
    this.addQuad(
      [-p0[0], p0[1], p0[2]],
      [-p3[0], p3[1], p3[2]],
      [-p2[0], p2[1], p2[2]],
      [-p1[0], p1[1], p1[2]],
      hex,
      ao,
      surf,
      0,
      0,
      farRoofFlag,
    )
  }

  addTaperedBlock(
    cx: number,
    cy: number,
    cz: number,
    wBot: number,
    wTop: number,
    h: number,
    dBot: number,
    dTop: number,
    hex: number,
    surf: SurfaceSpec,
    aoBot = 0.78,
    aoTop = 1.0,
    farRoofFlag = 0,
  ) {
    const y0 = cy - h * 0.5
    const y1 = cy + h * 0.5
    const xb = wBot * 0.5, xt = wTop * 0.5
    const zb = dBot * 0.5, zt = dTop * 0.5
    const p = (x: number, y: number, z: number): [number, number, number] => [cx + x, y, cz + z]
    // Top
    this.addQuad(p(-xt, y1, -zt), p(-xt, y1, zt), p(xt, y1, zt), p(xt, y1, -zt), hex, aoTop, surf, 0, 0, farRoofFlag)
    // Bottom
    this.addQuad(p(-xb, y0, -zb), p(xb, y0, -zb), p(xb, y0, zb), p(-xb, y0, zb), hex, aoBot * 0.85, surf, 0, 0, farRoofFlag)
    // Front (+Z)
    this.addQuad(p(-xb, y0, zb), p(xb, y0, zb), p(xt, y1, zt), p(-xt, y1, zt), hex, lerp(aoBot, aoTop, 0.5), surf, 0, 0, farRoofFlag)
    // Rear (-Z)
    this.addQuad(p(xb, y0, -zb), p(-xb, y0, -zb), p(-xt, y1, -zt), p(xt, y1, -zt), hex, lerp(aoBot, aoTop, 0.5), surf, 0, 0, farRoofFlag)
    // Right (+X)
    this.addQuad(p(xb, y0, zb), p(xb, y0, -zb), p(xt, y1, -zt), p(xt, y1, zt), hex, lerp(aoBot, aoTop, 0.45), surf, 0, 0, farRoofFlag)
    // Left (-X)
    this.addQuad(p(-xb, y0, -zb), p(-xb, y0, zb), p(-xt, y1, zt), p(-xt, y1, -zt), hex, lerp(aoBot, aoTop, 0.45), surf, 0, 0, farRoofFlag)
  }

  addWheel(
    xOuter: number,
    yCenter: number,
    zCenter: number,
    radius: number,
    width: number,
    side: 1 | -1,
    segments: number,
    rimHex: number,
    detailed: boolean,
  ) {
    const xOut = side * xOuter
    const xIn = side * (xOuter - width)
    const xBead = side * (xOuter - width * 0.14)
    const xRim = side * (xOuter - width * 0.24)
    const xRotor = side * (xOuter - width * 0.36)
    const rimR = radius * 0.62
    const hubR = radius * 0.19

    // Tire tread + outer sidewall (2-ring compact profile on Far-LOD, 4-ring sculpted sidewall on Near-LOD)
    const treadStart = this.positions.length / 3
    if (!detailed) {
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2
        const ca = Math.cos(a), sa = Math.sin(a)
        const yTread = yCenter + radius * sa
        const zTread = zCenter + radius * ca
        this.pushVertex(xIn, yTread, zTread, HEX_TIRE, 0.55, SURF_TIRE, yCenter, zCenter)
        this.pushVertex(xOut, yTread, zTread, HEX_TIRE, 0.86, SURF_TIRE, yCenter, zCenter)
        this.pushVertex(xBead, yCenter + rimR * sa, zCenter + rimR * ca, HEX_TIRE, 0.72, SURF_TIRE, yCenter, zCenter)
      }
      for (let i = 0; i < segments; i++) {
        for (let r = 0; r < 2; r++) {
          const a = treadStart + i * 3 + r
          const b = a + 1
          const c = treadStart + (i + 1) * 3 + r
          const d = c + 1
          if (side > 0) { this.addTriangle(a, b, c); this.addTriangle(b, d, c) }
          else { this.addTriangle(a, c, b); this.addTriangle(b, c, d) }
        }
      }
      const hubCenter = this.pushVertex(xRim + side * 0.018, yCenter, zCenter, rimHex, 0.90, SURF_RIM, yCenter, zCenter)
      const rimStart = this.positions.length / 3
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2
        this.pushVertex(xBead, yCenter + rimR * Math.sin(a), zCenter + rimR * Math.cos(a), rimHex, 0.78, SURF_RIM, yCenter, zCenter)
      }
      for (let i = 0; i < segments; i++) {
        if (side > 0) this.addTriangle(hubCenter, rimStart + i + 1, rimStart + i)
        else this.addTriangle(hubCenter, rimStart + i, rimStart + i + 1)
      }
      return
    }

    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const yTread = yCenter + radius * sa
      const zTread = zCenter + radius * ca
      const ySh = yCenter + radius * 0.94 * sa
      const zSh = zCenter + radius * 0.94 * ca
      const yBead = yCenter + rimR * sa
      const zBead = zCenter + rimR * ca
      this.pushVertex(xIn, yTread, zTread, HEX_TIRE, 0.52, SURF_TIRE, yCenter, zCenter)
      this.pushVertex(xOut - side * width * 0.1, yTread, zTread, HEX_TIRE, 0.78, SURF_TIRE, yCenter, zCenter)
      this.pushVertex(xOut, ySh, zSh, HEX_TIRE, 0.92, SURF_TIRE, yCenter, zCenter)
      this.pushVertex(xBead, yBead, zBead, HEX_TIRE, 0.72, SURF_TIRE, yCenter, zCenter)
    }
    const stride = 4
    for (let i = 0; i < segments; i++) {
      for (let r = 0; r < stride - 1; r++) {
        const a = treadStart + i * stride + r
        const b = a + 1
        const c = treadStart + (i + 1) * stride + r
        const d = c + 1
        if (side > 0) {
          this.addTriangle(a, b, c)
          this.addTriangle(b, d, c)
        } else {
          this.addTriangle(a, c, b)
          this.addTriangle(b, c, d)
        }
      }
    }

    // Inner tire back face so wheel never looks hollow from underneath
    const innerCenter = this.pushVertex(xIn, yCenter, zCenter, HEX_WELL, 0.45, SURF_WELL, yCenter, zCenter)
    const innerRing = this.positions.length / 3
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      this.pushVertex(xIn, yCenter + radius * Math.sin(a), zCenter + radius * Math.cos(a), HEX_TIRE, 0.48, SURF_TIRE, yCenter, zCenter)
    }
    for (let i = 0; i < segments; i++) {
      if (side > 0) this.addTriangle(innerCenter, innerRing + i, innerRing + i + 1)
      else this.addTriangle(innerCenter, innerRing + i + 1, innerRing + i)
    }

    // Recessed brake rotor inside the rim barrel.
    const rotorCenter = this.pushVertex(xRotor, yCenter, zCenter, HEX_ROTOR, 0.72, SURF_RIM, yCenter, zCenter)
    const rotorRing = this.positions.length / 3
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      this.pushVertex(xRotor, yCenter + rimR * 0.86 * Math.sin(a), zCenter + rimR * 0.86 * Math.cos(a), HEX_ROTOR, 0.62, SURF_RIM, yCenter, zCenter)
    }
    for (let i = 0; i < segments; i++) {
      if (side > 0) this.addTriangle(rotorCenter, rotorRing + i + 1, rotorRing + i)
      else this.addTriangle(rotorCenter, rotorRing + i, rotorRing + i + 1)
    }

    // Subtle metallic rim barrel lip (not a bright white outline)
    const lipStart = this.positions.length / 3
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      this.pushVertex(xBead, yCenter + rimR * sa, zCenter + rimR * ca, rimHex, 0.82, SURF_RIM, yCenter, zCenter)
      this.pushVertex(xRim, yCenter + rimR * 0.84 * sa, zCenter + rimR * 0.84 * ca, rimHex, 0.68, SURF_RIM, yCenter, zCenter)
    }
    for (let i = 0; i < segments; i++) {
      const a = lipStart + i * 2
      const b = a + 1
      const c = lipStart + (i + 1) * 2
      const d = c + 1
      if (side > 0) {
        this.addTriangle(a, b, c)
        this.addTriangle(b, d, c)
      } else {
        this.addTriangle(a, c, b)
        this.addTriangle(b, c, d)
      }
    }

    // Five alloy spokes and a raised hub cap.
    const spokeCount = 5
    const spokeHalfAngle = 0.19
    const xSpokeOut = xRim + side * 0.032
    const xHub = xRim + side * 0.044
    const hubCenter = this.pushVertex(xHub, yCenter, zCenter, rimHex, 0.96, SURF_RIM, yCenter, zCenter)
    const hubRing = this.positions.length / 3
    for (let i = 0; i <= spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2
      this.pushVertex(xSpokeOut, yCenter + hubR * Math.sin(a), zCenter + hubR * Math.cos(a), rimHex, 0.88, SURF_RIM, yCenter, zCenter)
    }
    for (let i = 0; i < spokeCount; i++) {
      if (side > 0) this.addTriangle(hubCenter, hubRing + i + 1, hubRing + i)
      else this.addTriangle(hubCenter, hubRing + i, hubRing + i + 1)
    }
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2
      const a0 = a - spokeHalfAngle
      const a1 = a + spokeHalfAngle
      const rIn = hubR * 0.82
      const rOut = rimR * 0.92
      const p0: [number, number, number] = [xSpokeOut, yCenter + rIn * Math.sin(a0), zCenter + rIn * Math.cos(a0)]
      const p1: [number, number, number] = [xSpokeOut, yCenter + rIn * Math.sin(a1), zCenter + rIn * Math.cos(a1)]
      const p2: [number, number, number] = [xRim + side * 0.016, yCenter + rOut * Math.sin(a1 - spokeHalfAngle * 0.22), zCenter + rOut * Math.cos(a1 - spokeHalfAngle * 0.22)]
      const p3: [number, number, number] = [xRim + side * 0.016, yCenter + rOut * Math.sin(a0 + spokeHalfAngle * 0.22), zCenter + rOut * Math.cos(a0 + spokeHalfAngle * 0.22)]
      if (side > 0) this.addQuad(p0, p1, p2, p3, rimHex, 0.94, SURF_RIM, yCenter, zCenter)
      else this.addQuad(p0, p3, p2, p1, rimHex, 0.94, SURF_RIM, yCenter, zCenter)
    }
  }

  build(): THREE.BufferGeometry {
    const count = this.positions.length / 3
    for (let i = 0; i < count; i++) {
      const nx = this.normals[i * 3]
      const ny = this.normals[i * 3 + 1]
      const nz = this.normals[i * 3 + 2]
      const len = Math.hypot(nx, ny, nz) || 1
      this.normals[i * 3] = nx / len
      this.normals[i * 3 + 1] = ny / len
      this.normals[i * 3 + 2] = nz / len
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.surfaces, 4))
    geo.setAttribute('aAxle', new THREE.Float32BufferAttribute(this.axles, 3))
    geo.setIndex(this.indices)
    geo.computeBoundingSphere()
    return geo
  }
}

interface BodyStyle {
  kind: 'sedan' | 'cab' | 'suv'
  halfW: number
  halfL: number
  zRear: number
  zFront: number
  wheelR: number
  tireW: number
  sillY: number
  bumperFrontY: number
  bumperRearY: number
  noseBeltY: number
  cowlBeltY: number
  midBeltY: number
  rearBeltY: number
  hoodCrown: number
  roofY: number
  roofArch: number
  roofHalfW: number
  zWindBot: number
  zWindTop: number
  zRearTop: number
  zRearBot: number
  zBpillar: number
  zCpillar: number
  hasDpillar: boolean
  archCladding: boolean
  roofRails: boolean
  cabSign: boolean
  farConditionalSign: boolean
}

function makePassengerStyle(kind: 'sedan' | 'cab' | 'suv', farConditionalSign = false): BodyStyle {
  if (kind === 'suv') {
    return {
      kind,
      halfW: 0.98,
      halfL: 2.42,
      zRear: -1.42,
      zFront: 1.46,
      wheelR: 0.39,
      tireW: 0.25,
      sillY: 0.30,
      bumperFrontY: 0.34,
      bumperRearY: 0.35,
      noseBeltY: 0.87,
      cowlBeltY: 1.07,
      midBeltY: 1.09,
      rearBeltY: 1.12,
      hoodCrown: 0.065,
      roofY: 1.71,
      roofArch: 0.035,
      roofHalfW: 0.77,
      zWindBot: 0.98,
      zWindTop: 0.42,
      zRearTop: -1.86,
      zRearBot: -2.26,
      zBpillar: -0.18,
      zCpillar: -1.04,
      hasDpillar: true,
      archCladding: true,
      roofRails: true,
      cabSign: false,
      farConditionalSign: false,
    }
  }
  if (kind === 'cab') {
    return {
      kind,
      halfW: 0.94,
      halfL: 2.37,
      zRear: -1.38,
      zFront: 1.44,
      wheelR: 0.35,
      tireW: 0.23,
      sillY: 0.23,
      bumperFrontY: 0.27,
      bumperRearY: 0.29,
      noseBeltY: 0.70,
      cowlBeltY: 0.93,
      midBeltY: 0.96,
      rearBeltY: 0.98,
      hoodCrown: 0.055,
      roofY: 1.54,
      roofArch: 0.042,
      roofHalfW: 0.73,
      zWindBot: 0.98,
      zWindTop: 0.36,
      zRearTop: -0.96,
      zRearBot: -1.66,
      zBpillar: -0.22,
      zCpillar: -1.08,
      hasDpillar: false,
      archCladding: false,
      roofRails: false,
      cabSign: true,
      farConditionalSign: false,
    }
  }
  return {
    kind: 'sedan',
    halfW: 0.92,
    halfL: 2.34,
    zRear: -1.36,
    zFront: 1.42,
    wheelR: 0.34,
    tireW: 0.22,
    sillY: 0.21,
    bumperFrontY: 0.25,
    bumperRearY: 0.27,
    noseBeltY: 0.64,
    cowlBeltY: 0.87,
    midBeltY: 0.90,
    rearBeltY: 0.93,
    hoodCrown: 0.05,
    roofY: 1.43,
    roofArch: 0.045,
    roofHalfW: 0.70,
    zWindBot: 0.94,
    zWindTop: 0.28,
    zRearTop: -0.84,
    zRearBot: -1.56,
    zBpillar: -0.24,
    zCpillar: -1.02,
    hasDpillar: false,
    archCladding: false,
    roofRails: false,
    cabSign: false,
    farConditionalSign,
  }
}

interface BodyStation {
  z: number
  yBot: number
  yBelt: number
  halfW: number
  arch: boolean
}

function evalPlanWidth(s: BodyStyle, z: number): number {
  const fStart = s.zFront + s.wheelR + 0.05
  const rEnd = s.zRear - s.wheelR - 0.05
  let w = s.halfW
  // Subtle sculpted fender flare around front and rear wheel arches
  const dF = Math.abs(z - s.zFront)
  const dR = Math.abs(z - s.zRear)
  const flareSpan = s.wheelR + 0.24
  if (dF < flareSpan) w += 0.022 * Math.cos((dF / flareSpan) * Math.PI * 0.5)
  if (dR < flareSpan) w += 0.022 * Math.cos((dR / flareSpan) * Math.PI * 0.5)
  if (z > fStart) {
    const t = THREE.MathUtils.clamp((z - fStart) / (s.halfL - fStart), 0, 1)
    w *= 1 - 0.19 * t * t
  } else if (z < rEnd) {
    const t = THREE.MathUtils.clamp((rEnd - z) / (rEnd + s.halfL), 0, 1)
    w *= 1 - 0.16 * t * t
  }
  return w
}

function evalBeltY(s: BodyStyle, z: number): number {
  if (z >= s.zWindBot) {
    const t = THREE.MathUtils.clamp((z - s.zWindBot) / (s.halfL - s.zWindBot), 0, 1)
    // Gentle modern hood crown sloping cleanly down toward rounded nose
    return lerp(s.cowlBeltY, s.noseBeltY, Math.pow(t, 1.55))
  }
  if (z >= s.zRearBot) {
    const t = THREE.MathUtils.clamp((s.zWindBot - z) / (s.zWindBot - s.zRearBot), 0, 1)
    return lerp(s.cowlBeltY, s.rearBeltY, t)
  }
  const t = THREE.MathUtils.clamp((s.zRearBot - z) / (s.zRearBot + s.halfL), 0, 1)
  return lerp(s.rearBeltY, s.rearBeltY - 0.075, t * t)
}

function buildBodyStations(s: BodyStyle, near: boolean): { stations: BodyStation[]; rearArchRange: [number, number]; frontArchRange: [number, number] } {
  const archR = s.wheelR + 0.068
  const archCy = s.wheelR + 0.015
  const sinA0 = THREE.MathUtils.clamp((s.sillY - archCy) / archR, -0.82, 0.2)
  const a0 = Math.asin(sinA0)
  // 7-point smooth circular wheel arches on near models; clean 3-point arches on far LOD
  const archAngles = near
    ? [Math.PI - a0, Math.PI * 0.84, Math.PI * 0.67, Math.PI * 0.5, Math.PI * 0.33, Math.PI * 0.16, a0]
    : [Math.PI - a0, Math.PI * 0.5, a0]

  const stations: BodyStation[] = []
  const push = (z: number, yBot: number, arch = false) => {
    stations.push({ z, yBot, yBelt: evalBeltY(s, z), halfW: evalPlanWidth(s, z), arch })
  }

  // Rear bumper bevel
  push(-s.halfL, s.bumperRearY + 0.11)
  push(-s.halfL + 0.14, s.bumperRearY)
  if (near) push(lerp(-s.halfL + 0.14, s.zRear - archR * Math.cos(a0), 0.55), lerp(s.bumperRearY, s.sillY, 0.65))

  // Rear wheel arch
  const rStart = stations.length
  for (const ang of archAngles) {
    const z = s.zRear + archR * Math.cos(ang)
    const y = Math.max(s.sillY, archCy + archR * Math.sin(ang))
    push(z, y, true)
  }
  const rEnd = stations.length - 1

  // Mid-door rocker stations
  const zMidStart = s.zRear + archR * Math.cos(a0)
  const zMidEnd = s.zFront - archR * Math.cos(a0)
  if (near) {
    push(lerp(zMidStart, zMidEnd, 0.34), s.sillY)
    push(lerp(zMidStart, zMidEnd, 0.66), s.sillY)
  } else {
    push(lerp(zMidStart, zMidEnd, 0.5), s.sillY)
  }

  // Front wheel arch
  const fStart = stations.length
  for (const ang of archAngles) {
    const z = s.zFront + archR * Math.cos(ang)
    const y = Math.max(s.sillY, archCy + archR * Math.sin(ang))
    push(z, y, true)
  }
  const fEnd = stations.length - 1

  // Front bumper bevel & rounded nose curve
  if (near) push(lerp(s.zFront + archR * Math.cos(a0), s.halfL - 0.16, 0.5), lerp(s.sillY, s.bumperFrontY, 0.6))
  push(s.halfL - 0.16, s.bumperFrontY)
  push(s.halfL, s.bumperFrontY + 0.11)

  return { stations, rearArchRange: [rStart, rEnd], frontArchRange: [fStart, fEnd] }
}

function addWheelWellAndArch(
  b: VehicleMeshBuilder,
  stations: BodyStation[],
  range: [number, number],
  depth: number,
  cladding: boolean,
  zAxle: number,
  yCenter: number,
  sillY: number,
) {
  const [i0, i1] = range
  const wellRings: LoftPoint[][] = []
  const lipRings: LoftPoint[][] = []
  const lipHex = cladding ? HEX_TRIM : HEX_WHITE
  const lipSurf = cladding ? SURF_TRIM : SURF_PAINT
  for (let i = i0; i <= i1; i++) {
    const st = stations[i]
    const xOut = st.halfW - 0.015
    const xIn = st.halfW - depth
    wellRings.push([
      { x: xIn, y: st.yBot, z: st.z, hex: HEX_WELL, ao: 0.42, surf: SURF_WELL },
      { x: xOut - 0.03, y: st.yBot, z: st.z, hex: HEX_WELL, ao: 0.52, surf: SURF_WELL },
    ])
    const dy = st.yBot - yCenter
    const dz = st.z - zAxle
    const len = Math.hypot(dy, dz) || 1
    const flare = cladding ? 0.042 : 0.018
    const proud = cladding ? 0.022 : 0.006
    lipRings.push([
      { x: xOut - 0.025, y: st.yBot, z: st.z, hex: lipHex, ao: 0.58, surf: lipSurf },
      { x: xOut + proud, y: st.yBot + (dy / len) * flare * 0.55, z: st.z + (dz / len) * flare * 0.55, hex: lipHex, ao: cladding ? 0.86 : 0.92, surf: lipSurf },
      { x: xOut - 0.004, y: st.yBot + (dy / len) * flare, z: st.z + (dz / len) * flare, hex: lipHex, ao: 0.96, surf: lipSurf },
    ])
  }
  b.addMirroredLoft(wellRings, false)
  b.addMirroredLoft(lipRings, false)

  // Inner backing wall occluding daylight through the wheel arch
  const first = stations[i0]
  const last = stations[i1]
  const mid = stations[Math.floor((i0 + i1) * 0.5)]
  const xWall = mid.halfW - depth
  b.addMirroredQuad(
    [xWall, sillY, first.z],
    [xWall, mid.yBot, first.z],
    [xWall, mid.yBot, last.z],
    [xWall, sillY, last.z],
    HEX_WELL,
    0.45,
    SURF_WELL,
  )
}

export function buildPassengerCarGeometry(kind: 'sedan' | 'cab' | 'suv', near: boolean, farConditionalSign = false): THREE.BufferGeometry {
  const s = makePassengerStyle(kind, farConditionalSign)
  const b = new VehicleMeshBuilder()
  const { stations, rearArchRange, frontArchRange } = buildBodyStations(s, near)

  // 1. Sculpted side lower body with curved doors & wheel-arch cutouts
  const sideRings: LoftPoint[][] = stations.map(st => {
    const h = Math.max(0.06, st.yBelt - st.yBot)
    const lowerDark = s.archCladding && !st.arch
    const botHex = lowerDark ? HEX_TRIM : HEX_WHITE
    const botSurf = lowerDark ? SURF_TRIM : SURF_PAINT
    if (!near) {
      return [
        { x: st.halfW - 0.05, y: st.yBot, z: st.z, hex: botHex, ao: 0.52, surf: botSurf },
        { x: st.halfW - 0.02, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.98, surf: SURF_PAINT },
      ]
    }
    return [
      { x: st.halfW - 0.075, y: st.yBot, z: st.z, hex: botHex, ao: 0.48, surf: botSurf },
      { x: st.halfW - 0.008, y: st.yBot + h * 0.22, z: st.z, hex: lowerDark ? HEX_TRIM : HEX_WHITE, ao: 0.78, surf: lowerDark ? SURF_TRIM : SURF_PAINT },
      { x: st.halfW + 0.018, y: st.yBot + h * 0.58, z: st.z, hex: HEX_WHITE, ao: 0.97, surf: SURF_PAINT },
      { x: st.halfW - 0.028, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT },
    ]
  })
  b.addMirroredLoft(sideRings, false)

  // 2. Crowned top hood + trunk/rear deck loft (bows smoothly at nose & tail to seal watertight with curved fascias)
  const noseBow = 0.085
  const tailBow = 0.065
  const topRings: LoftPoint[][] = stations.map((st, idx) => {
    const shX = st.halfW - 0.028
    const inFrontHood = st.z > s.zWindBot - 0.04
    const inRearDeck = st.z < s.zRearBot + 0.04
    const insideCabin = !inFrontHood && !inRearDeck
    const crown = inFrontHood ? s.hoodCrown : inRearDeck ? s.hoodCrown * 0.65 : 0.01
    const yMid = st.yBelt + crown * 0.74
    const yCen = st.yBelt + crown
    const cenHex = insideCabin ? HEX_WELL : HEX_WHITE
    const cenSurf = insideCabin ? SURF_WELL : SURF_PAINT
    const cenAo = insideCabin ? 0.5 : 1.0
    const zBow = idx === stations.length - 1 ? noseBow * 0.88 : idx === 0 ? -tailBow * 0.85 : 0
    if (!near) {
      return [
        { x: shX, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.98, surf: SURF_PAINT },
        { x: 0, y: yCen, z: st.z + zBow, hex: cenHex, ao: cenAo, surf: cenSurf },
        { x: -shX, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.98, surf: SURF_PAINT },
      ]
    }
    return [
      { x: shX, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.97, surf: SURF_PAINT },
      { x: shX * 0.58, y: yMid, z: st.z + zBow * 0.66, hex: cenHex, ao: cenAo, surf: cenSurf },
      { x: 0, y: yCen, z: st.z + zBow, hex: cenHex, ao: cenAo, surf: cenSurf },
      { x: -shX * 0.58, y: yMid, z: st.z + zBow * 0.66, hex: cenHex, ao: cenAo, surf: cenSurf },
      { x: -shX, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.97, surf: SURF_PAINT },
    ]
  })
  b.addLoft(topRings, false)

  // 3. Wheel arches & dark recessed wheel wells (full detail near; lightweight dark backing far)
  if (near) {
    const wellDepth = s.tireW + 0.13
    addWheelWellAndArch(b, stations, rearArchRange, wellDepth, s.archCladding, s.zRear, s.wheelR + 0.015, s.sillY)
    addWheelWellAndArch(b, stations, frontArchRange, wellDepth, s.archCladding, s.zFront, s.wheelR + 0.015, s.sillY)
  } else {
    const xWall = s.halfW - s.tireW - 0.08
    b.addMirroredQuad([xWall, s.sillY, -s.halfL + 0.3], [xWall, s.midBeltY - 0.08, -s.halfL + 0.3], [xWall, s.midBeltY - 0.08, s.halfL - 0.3], [xWall, s.sillY, s.halfL - 0.3], HEX_WELL, 0.45, SURF_WELL)
  }

  // 4. Sculpted curved front fascia, beveled bumper, recessed grille & inset headlights
  const fSt = stations[stations.length - 1]
  const fW = fSt.halfW - 0.01
  const fZ = s.halfL
  const frontCols = near ? [-1, -0.62, -0.28, 0.28, 0.62, 1] : [-1, 0, 1]
  const frontRings: LoftPoint[][] = near
    ? [
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * fW * 0.92, y: s.bumperFrontY, z: fZ - 0.07 + noseBow * curve, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * fW, y: lerp(s.bumperFrontY, s.noseBeltY, 0.34), z: fZ + 0.02 + noseBow * curve, hex: HEX_WHITE, ao: 0.84, surf: SURF_PAINT }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * fW, y: lerp(s.bumperFrontY, s.noseBeltY, 0.74), z: fZ + 0.01 + noseBow * curve, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * (fW - 0.018), y: s.noseBeltY + s.hoodCrown * curve, z: fZ + noseBow * curve * 0.88, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT }
        }),
      ]
    : [
        frontCols.map(u => ({ x: u * fW, y: s.bumperFrontY, z: fZ - 0.03 + noseBow * (1 - u * u), hex: HEX_TRIM, ao: 0.55, surf: SURF_TRIM })),
        frontCols.map(u => ({ x: u * (fW - 0.018), y: s.noseBeltY + s.hoodCrown * (1 - u * u), z: fZ + noseBow * (1 - u * u) * 0.88, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT })),
      ]
  b.addLoft(frontRings, false)

  // Front dark recessed grille + lower intake + chrome upper accent bar
  const grilleW = fW * 0.90
  const grilleY = lerp(s.bumperFrontY, s.noseBeltY, 0.56)
  const grilleH = (s.noseBeltY - s.bumperFrontY) * 0.34
  if (near) {
    b.addTaperedBlock(0, grilleY, fZ + noseBow + 0.005, grilleW, grilleW * 1.06, grilleH, 0.05, 0.04, HEX_TRIM_DARK, SURF_TRIM, 0.45, 0.65)
    b.addTaperedBlock(0, grilleY + grilleH * 0.46, fZ + noseBow + 0.024, grilleW * 1.04, grilleW * 1.08, 0.03, 0.03, 0.03, HEX_CHROME, SURF_CHROME, 0.9, 1.0)
    b.addTaperedBlock(0, s.bumperFrontY + 0.08, fZ + noseBow - 0.005, grilleW * 1.15, grilleW * 1.08, 0.085, 0.05, 0.05, HEX_TRIM_DARK, SURF_TRIM, 0.42, 0.58)
  }

  // Wrap-around sculpted headlights (left & right corners)
  const hlY0 = lerp(s.bumperFrontY, s.noseBeltY, 0.58)
  const hlY1 = lerp(s.bumperFrontY, s.noseBeltY, 0.84)
  const hlXIn = fW * 0.48
  const hlXOut = fW * 0.94
  const hlZIn = fZ + noseBow * 0.78 + 0.028
  const hlZOut = fZ + noseBow * 0.16 + 0.018
  b.addMirroredQuad(
    [hlXIn, hlY0, hlZIn],
    [hlXOut, hlY0 + 0.02, hlZOut],
    [hlXOut, hlY1, hlZOut - 0.018],
    [hlXIn, hlY1, hlZIn - 0.01],
    HEX_HEADLIGHT,
    1.0,
    SURF_HEADLIGHT,
  )
  if (near) {
    // Side wrap-around amber corner lens
    b.addMirroredQuad(
      [hlXOut, hlY0 + 0.02, hlZOut],
      [fW + 0.02, hlY0 + 0.03, fZ - 0.16],
      [fW + 0.018, hlY1 - 0.01, fZ - 0.18],
      [hlXOut, hlY1, hlZOut - 0.018],
      HEX_AMBER,
      0.95,
      SURF_AMBER,
    )
  }

  // 5. Sculpted curved rear fascia, rear diffuser, plate cove & wrap-around crimson taillights
  const rSt = stations[0]
  const rW = rSt.halfW - 0.01
  const rZ = -s.halfL
  const rearRings: LoftPoint[][] = near
    ? [
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * rW * 0.92, y: s.bumperRearY, z: rZ + 0.07 - tailBow * curve, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * rW, y: lerp(s.bumperRearY, s.rearBeltY, 0.30), z: rZ - 0.015 - tailBow * curve, hex: HEX_WHITE, ao: 0.80, surf: SURF_PAINT }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * rW, y: lerp(s.bumperRearY, s.rearBeltY, 0.72), z: rZ - 0.005 - tailBow * curve, hex: HEX_WHITE, ao: 0.94, surf: SURF_PAINT }
        }),
        frontCols.map(u => {
          const curve = 1 - u * u
          return { x: u * (rW - 0.018), y: rSt.yBelt + s.hoodCrown * 0.65 * curve, z: rZ - tailBow * curve * 0.85, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT }
        }),
      ]
    : [
        frontCols.map(u => ({ x: u * rW, y: s.bumperRearY, z: rZ + 0.03 - tailBow * (1 - u * u), hex: HEX_TRIM, ao: 0.52, surf: SURF_TRIM })),
        frontCols.map(u => ({ x: u * (rW - 0.018), y: rSt.yBelt + s.hoodCrown * 0.65 * (1 - u * u), z: rZ - tailBow * (1 - u * u) * 0.85, hex: HEX_WHITE, ao: 0.95, surf: SURF_PAINT })),
      ]
  b.addLoft(rearRings, true)

  // Rear dark diffuser & license plate recess
  if (near) {
    b.addTaperedBlock(0, s.bumperRearY + 0.07, rZ - tailBow + 0.02, rW * 1.45, rW * 1.35, 0.11, 0.06, 0.05, HEX_TRIM_DARK, SURF_TRIM, 0.42, 0.6)
    b.addTaperedBlock(0, lerp(s.bumperRearY, s.rearBeltY, 0.52), rZ - tailBow - 0.005, 0.46, 0.42, 0.17, 0.03, 0.03, HEX_TRIM, SURF_TRIM, 0.55, 0.7)
    b.addTaperedBlock(0, lerp(s.bumperRearY, s.rearBeltY, .52), rZ - tailBow - .025, .33, .33, .129, .011, .011, 0xd7cfad, SURF_BODY_FIXED)
  }

  // Wrap-around crimson taillights (sleek modern horizontal profile)
  const tlY0 = lerp(s.bumperRearY, s.rearBeltY, 0.63)
  const tlY1 = lerp(s.bumperRearY, s.rearBeltY, 0.83)
  const tlXIn = rW * 0.40
  const tlXOut = rW * 0.95
  const tlZIn = rZ - tailBow * 0.84 - 0.022
  const tlZOut = rZ - tailBow * 0.14 - 0.014
  b.addMirroredQuad(
    [tlXOut, tlY0, tlZOut],
    [tlXIn, tlY0, tlZIn],
    [tlXIn, tlY1, tlZIn + 0.01],
    [tlXOut, tlY1, tlZOut + 0.01],
    HEX_TAILLIGHT,
    1.0,
    SURF_TAILLIGHT,
  )
  if (near) {
    b.addMirroredQuad(
      [rW + 0.018, tlY0 + 0.01, rZ + 0.18],
      [tlXOut, tlY0, tlZOut],
      [tlXOut, tlY1, tlZOut + 0.01],
      [rW + 0.016, tlY1 - 0.01, rZ + 0.16],
      HEX_TAILLIGHT,
      0.95,
      SURF_TAILLIGHT,
    )
  }

  // 6. Solid dark underbody belly floor
  if (near) {
    b.addQuad(
      [-s.halfW * 0.76, s.sillY + 0.03, s.zRear],
      [s.halfW * 0.76, s.sillY + 0.03, s.zRear],
      [s.halfW * 0.76, s.sillY + 0.03, s.zFront],
      [-s.halfW * 0.76, s.sillY + 0.03, s.zFront],
      HEX_WELL,
      0.4,
      SURF_WELL,
    )
  }

  // 7. Contoured greenhouse (cambered roof, curved slanted windshield/rear glass, split side windows, pillars, mirrors)
  const wBot = s.halfW - 0.05
  const wTop = s.roofHalfW
  const yBaseF = evalBeltY(s, s.zWindBot) - 0.01
  const yBaseR = evalBeltY(s, s.zRearBot) - 0.01
  const yRoofEdge = s.roofY - 0.035
  const yRoofMidEdge = s.roofY - 0.008
  const zMidRoof = lerp(s.zWindTop, s.zRearTop, 0.45)

  // Cambered painted roof loft (matches front/rear glass bow cleanly at headers)
  const roofZs: [number, number, number, number][] = [
    [s.zRearTop, yRoofEdge, wTop * 0.96, -0.045],
    [zMidRoof, yRoofMidEdge, wTop, 0.0],
    [s.zWindTop, yRoofEdge - 0.01, wTop * 0.95, 0.055],
  ]
  const roofRings: LoftPoint[][] = roofZs.map(([z, yE, rw, bow]) => {
    const c = s.roofArch
    if (!near) {
      return [
        { x: rw, y: yE, z, hex: HEX_WHITE, ao: 0.94, surf: SURF_PAINT },
        { x: 0, y: yE + c, z: z + bow, hex: HEX_WHITE, ao: 0.99, surf: SURF_PAINT },
        { x: -rw, y: yE, z, hex: HEX_WHITE, ao: 0.94, surf: SURF_PAINT },
      ]
    }
    return [
      { x: rw, y: yE, z, hex: HEX_WHITE, ao: 0.92, surf: SURF_PAINT },
      { x: rw * 0.56, y: yE + c * 0.78, z: z + bow * 0.68, hex: HEX_WHITE, ao: 0.98, surf: SURF_PAINT },
      { x: 0, y: yE + c, z: z + bow, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT },
      { x: -rw * 0.56, y: yE + c * 0.78, z: z + bow * 0.68, hex: HEX_WHITE, ao: 0.98, surf: SURF_PAINT },
      { x: -rw, y: yE, z, hex: HEX_WHITE, ao: 0.92, surf: SURF_PAINT },
    ]
  })
  b.addLoft(roofRings, false)

  // Curved raked front windshield (outward facing +Z,+Y -> flip = false)
  const glassU = near ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1]
  const wsRings: LoftPoint[][] = [
    glassU.map(u => {
      const c = 1 - u * u
      return { x: u * wBot * 0.95, y: yBaseF + 0.015 + c * s.hoodCrown * 0.7, z: s.zWindBot + c * 0.085, hex: HEX_GLASS, ao: 0.85, surf: SURF_GLASS }
    }),
    glassU.map(u => {
      const c = 1 - u * u
      return { x: u * wTop * 0.94, y: yRoofEdge - 0.01 + c * s.roofArch * 0.95, z: s.zWindTop + c * 0.055, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS }
    }),
  ]
  b.addLoft(wsRings, false)

  // Curved raked rear window (outward facing -Z,+Y -> flip = true)
  const rwRings: LoftPoint[][] = [
    glassU.map(u => {
      const c = 1 - u * u
      return { x: u * wBot * 0.95, y: yBaseR + 0.015 + c * s.hoodCrown * 0.55, z: s.zRearBot - c * 0.06, hex: HEX_GLASS, ao: 0.86, surf: SURF_GLASS }
    }),
    glassU.map(u => {
      const c = 1 - u * u
      return { x: u * wTop * 0.95, y: yRoofEdge + c * s.roofArch * 0.95, z: s.zRearTop - c * 0.045, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS }
    }),
  ]
  b.addLoft(rwRings, true)

  // Continuous side glass ribbon with tumblehome curvature
  const sideGlassZ = near ? [s.zRearBot + 0.06, s.zCpillar, s.zBpillar, s.zWindBot - 0.06] : [s.zRearBot + 0.06, s.zWindBot - 0.06]
  const sideGlassTopZ = near ? [s.zRearTop, lerp(s.zRearTop, s.zBpillar, 0.35), s.zBpillar + 0.04, s.zWindTop] : [s.zRearTop, s.zWindTop]
  const sgRings: LoftPoint[][] = sideGlassZ.map((zB, idx) => {
    const zT = sideGlassTopZ[idx]
    const yB = evalBeltY(s, zB)
    const yT = near && (idx === 1 || idx === 2) ? yRoofMidEdge - 0.01 : yRoofEdge - 0.01
    const xB = wBot - 0.01
    const xT = wTop - 0.01
    const xM = lerp(xB, xT, 0.45) + 0.022
    const yM = lerp(yB, yT, 0.48)
    const zM = lerp(zB, zT, 0.48)
    if (!near) {
      return [
        { x: xB, y: yB, z: zB, hex: HEX_GLASS_DARK, ao: 0.88, surf: SURF_GLASS },
        { x: xT, y: yT, z: zT, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS },
      ]
    }
    return [
      { x: xB, y: yB, z: zB, hex: HEX_GLASS_DARK, ao: 0.85, surf: SURF_GLASS },
      { x: xM, y: yM, z: zM, hex: HEX_GLASS, ao: 0.96, surf: SURF_GLASS },
      { x: xT, y: yT, z: zT, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS },
    ]
  })
  b.addMirroredLoft(sgRings, false)

  // Stand the pillar trim slightly proud of the glass.
  const pillar = (
    zBot0: number,
    zBot1: number,
    zTop0: number,
    zTop1: number,
    hex: number,
    surf: SurfaceSpec,
    proud = 0.016,
  ) => {
    const yB0 = evalBeltY(s, zBot0)
    const yB1 = evalBeltY(s, zBot1)
    const yT0 = lerp(yRoofEdge, yRoofMidEdge, smoothstep(s.zRearTop, zMidRoof, zTop0) * smoothstep(s.zWindTop, zMidRoof, zTop0))
    const yT1 = lerp(yRoofEdge, yRoofMidEdge, smoothstep(s.zRearTop, zMidRoof, zTop1) * smoothstep(s.zWindTop, zMidRoof, zTop1))
    const xB = wBot - 0.008 + proud
    const xT = wTop - 0.008 + proud
    // Follow the bow of the glazing or the pillars disappear at mid-height.
    const edge = (yb: number, yt: number, zb: number, zt: number): LoftPoint[] => {
      const bottom = { x: xB, y: yb, z: zb, hex, ao: .96, surf }
      const top = { x: xT, y: yt, z: zt, hex, ao: .96, surf }
      if (!near) return [bottom, top]
      const middle = { x: lerp(xB, xT, .45) + .022, y: lerp(yb, yt, .48), z: lerp(zb, zt, .48), hex, ao: .96, surf }
      return [bottom, middle, top]
    }
    b.addMirroredLoft([edge(yB0, yT0, zBot0, zTop0), edge(yB1, yT1, zBot1, zTop1)])
  }

  // Painted A-pillar
  pillar(s.zWindBot - 0.13, s.zWindBot + 0.02, s.zWindTop - 0.07, s.zWindTop + 0.03, HEX_WHITE, SURF_PAINT, 0.022)
  // Dark satin B-pillar splitting front & rear door glass
  pillar(s.zBpillar - 0.075, s.zBpillar + 0.075, s.zBpillar - 0.05, s.zBpillar + 0.085, HEX_TRIM, SURF_TRIM, 0.015)

  if (s.hasDpillar) {
    // SUV upright C-pillar + rear quarter window + angled painted D-pillar
    if (near) pillar(s.zCpillar - 0.07, s.zCpillar + 0.07, s.zCpillar - 0.05, s.zCpillar + 0.07, HEX_TRIM, SURF_TRIM, 0.016)
    pillar(s.zRearBot - 0.02, s.zRearBot + 0.22, s.zRearTop - 0.03, s.zRearTop + 0.17, HEX_WHITE, SURF_PAINT, 0.022)
  } else {
    // Sweeping sculpted body-colored C-pillar
    pillar(s.zRearBot - 0.02, s.zRearBot + 0.28, s.zRearTop - 0.03, s.zRearTop + 0.20, HEX_WHITE, SURF_PAINT, 0.022)
  }

  // Painted upper side roof cant-rail strip
  if (near) {
    b.addMirroredQuad(
      [wTop + 0.012, yRoofEdge - 0.045, s.zRearTop],
      [wTop + 0.006, yRoofEdge + 0.005, s.zRearTop],
      [wTop + 0.006, yRoofEdge - 0.005, s.zWindTop],
      [wTop + 0.012, yRoofEdge - 0.05, s.zWindTop],
      HEX_WHITE,
      0.95,
      SURF_PAINT,
    )
    // Crisp lower window beltline molding (subtle chrome/satin separator)
    const beltHex = s.kind === 'sedan' ? HEX_CHROME : HEX_TRIM
    const beltSurf = s.kind === 'sedan' ? SURF_CHROME : SURF_TRIM
    b.addMirroredQuad(
      [wBot + 0.018, evalBeltY(s, s.zRearBot + 0.1) - 0.014, s.zRearBot + 0.1],
      [wBot + 0.015, evalBeltY(s, s.zRearBot + 0.1) + 0.022, s.zRearBot + 0.1],
      [wBot + 0.015, evalBeltY(s, s.zWindBot - 0.05) + 0.022, s.zWindBot - 0.05],
      [wBot + 0.018, evalBeltY(s, s.zWindBot - 0.05) - 0.014, s.zWindBot - 0.05],
      beltHex,
      0.94,
      beltSurf,
    )
    // Subtle dark rocker rub molding on NYC yellow cabs
    if (s.kind === 'cab') {
      const mY = lerp(s.sillY, s.midBeltY, 0.24)
      b.addMirroredQuad(
        [s.halfW + 0.016, mY - 0.022, s.zRear + s.wheelR + 0.14],
        [s.halfW + 0.018, mY + 0.022, s.zRear + s.wheelR + 0.14],
        [s.halfW + 0.018, mY + 0.022, s.zFront - s.wheelR - 0.14],
        [s.halfW + 0.016, mY - 0.022, s.zFront - s.wheelR - 0.14],
        HEX_TRIM,
        0.74,
        SURF_TRIM,
      )
    }
    for (const z of [s.zBpillar + .12, s.zBpillar - .79]) {
      const x = evalPlanWidth(s, z) + .025
      const y = evalBeltY(s, z) - .123
      b.addMirroredQuad([x, y, z], [x, y + .03, z], [x, y + .03, z + .163], [x, y, z + .163], HEX_RIM, .73, SURF_CHROME)
    }
    const mZ = s.zWindBot - 0.16
    const mY = evalBeltY(s, mZ) + 0.08
    for (const side of [-1, 1] as const) {
      b.addTaperedBlock(side * (s.halfW + 0.075), mY + 0.025, mZ, 0.15, 0.13, 0.065, 0.11, 0.09, HEX_WHITE, SURF_PAINT, 0.85, 1.0)
      b.addTaperedBlock(side * (s.halfW + 0.06), mY - 0.022, mZ, 0.13, 0.14, 0.038, 0.09, 0.10, HEX_TRIM, SURF_TRIM, 0.58, 0.72)
    }
  }

  // 8. Archetype roof signatures
  if (s.roofRails && near) {
    for (const side of [-1, 1] as const) {
      const rx = side * (wTop - 0.09)
      b.addTaperedBlock(rx, yRoofMidEdge + 0.048, lerp(s.zRearTop, s.zWindTop, 0.45), 0.052, 0.040, 0.048, Math.abs(s.zWindTop - s.zRearTop) * 0.76, Math.abs(s.zWindTop - s.zRearTop) * 0.70, HEX_TRIM, SURF_TRIM, 0.72, 0.96)
    }
    // Subtle tucked rear tailgate roof spoiler lip
    b.addTaperedBlock(0, yRoofEdge + 0.015, s.zRearTop - 0.04, wTop * 1.84, wTop * 1.76, 0.05, 0.10, 0.09, HEX_WHITE, SURF_PAINT, 0.88, 0.98)
  }

  if (s.cabSign || s.farConditionalSign) {
    const flag = s.farConditionalSign ? 1 : 0
    const signZ = lerp(s.zWindTop, s.zRearTop, 0.38)
    const signBaseY = yRoofMidEdge + s.roofArch * 0.88
    if (near) {
      // Dark contoured mounting plinth
      b.addTaperedBlock(0, signBaseY + 0.024, signZ, 0.68, 0.64, 0.048, 0.24, 0.21, HEX_TRIM, SURF_TRIM, 0.65, 0.82, flag)
    }
    // Illuminated transverse NYC taxi medallion lightbox (wider across X than Z)
    b.addTaperedBlock(0, signBaseY + (near ? 0.112 : 0.088), signZ, 0.62, 0.50, 0.145, 0.20, 0.14, HEX_CAB_SIGN, SURF_AMBER, 0.95, 1.0, flag)
    if (near) {
      // Crisp dark side caps on roof medallion
      for (const side of [-1, 1] as const) {
        b.addTaperedBlock(side * 0.30, signBaseY + 0.112, signZ, 0.045, 0.04, 0.15, 0.205, 0.145, HEX_TRIM, SURF_TRIM, 0.7, 0.9, flag)
      }
      const x = s.halfW + .025
      for (let i = 0; i < 15; i++) {
        const z = (i - 7.5) * .091
        const y = .582 + (i % 2) * .091
        b.addMirroredQuad([x, y, z], [x, y + .091, z], [x, y + .091, z + .091], [x, y, z + .091], HEX_TRIM, .94, SURF_TRIM)
      }
    }
  }

  // 9. Four individual sculpted spinning wheels inside wheel arches
  const wheelSegs = near ? 14 : 6
  const xWheelOut = s.halfW - 0.022
  for (const side of [-1, 1] as const) {
    b.addWheel(xWheelOut, s.wheelR, s.zFront, s.wheelR, s.tireW, side, wheelSegs, HEX_RIM, near)
    b.addWheel(xWheelOut, s.wheelR, s.zRear, s.wheelR, s.tireW, side, wheelSegs, HEX_RIM, near)
  }

  return b.build()
}

export function buildVanGeometry(): THREE.BufferGeometry {
  const b = new VehicleMeshBuilder()
  const halfW = 1.02
  const halfL = 2.72
  const zRear = -1.66
  const zFront = 1.66
  const wheelR = 0.39
  const tireW = 0.24
  const sillY = 0.29
  const archR = wheelR + 0.068
  const archCy = wheelR + 0.015
  const beltY = 1.24
  const roofY = 2.24
  const roofW = 0.87

  const sinA0 = THREE.MathUtils.clamp((sillY - archCy) / archR, -0.82, 0.2)
  const a0 = Math.asin(sinA0)
  const archAngles = [Math.PI - a0, Math.PI * 0.84, Math.PI * 0.67, Math.PI * 0.5, Math.PI * 0.33, Math.PI * 0.16, a0]

  const widthAt = (z: number) => {
    if (z > 2.02) {
      const t = THREE.MathUtils.clamp((z - 2.02) / (halfL - 2.02), 0, 1)
      return halfW * (1 - 0.14 * t * t)
    }
    if (z < -2.35) {
      const t = THREE.MathUtils.clamp((-2.35 - z) / (halfL - 2.35), 0, 1)
      return halfW * (1 - 0.07 * t * t)
    }
    return halfW
  }
  const beltAt = (z: number) => {
    if (z > 1.88) {
      const t = THREE.MathUtils.clamp((z - 1.88) / (halfL - 1.88), 0, 1)
      return lerp(beltY, 1.00, Math.pow(t, 1.35))
    }
    return beltY
  }

  const stations: BodyStation[] = []
  const push = (z: number, yBot: number, arch = false) => {
    stations.push({ z, yBot, yBelt: beltAt(z), halfW: widthAt(z), arch })
  }

  push(-halfL, 0.37)
  push(-halfL + 0.12, 0.32)
  const rStart = stations.length
  for (const ang of archAngles) push(zRear + archR * Math.cos(ang), Math.max(sillY, archCy + archR * Math.sin(ang)), true)
  const rEnd = stations.length - 1
  push(-0.55, sillY)
  push(0.55, sillY)
  const fStart = stations.length
  for (const ang of archAngles) push(zFront + archR * Math.cos(ang), Math.max(sillY, archCy + archR * Math.sin(ang)), true)
  const fEnd = stations.length - 1
  push(halfL - 0.14, 0.32)
  push(halfL, 0.38)

  // Sculpted lower van sides with dark rugged lower trim
  const sideRings: LoftPoint[][] = stations.map(st => {
    const h = Math.max(0.08, st.yBelt - st.yBot)
    return [
      { x: st.halfW - 0.06, y: st.yBot, z: st.z, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM },
      { x: st.halfW - 0.005, y: st.yBot + h * 0.24, z: st.z, hex: st.arch ? HEX_WHITE : HEX_TRIM, ao: 0.72, surf: st.arch ? SURF_PAINT_SATIN : SURF_TRIM },
      { x: st.halfW + 0.015, y: st.yBot + h * 0.62, z: st.z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
      { x: st.halfW - 0.015, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT_SATIN },
    ]
  })
  b.addMirroredLoft(sideRings, false)

  // Short sloped forward-cab hood (bows slightly at front nose to meet front fascia seamlessly)
  const hoodStations = stations.filter(st => st.z >= 1.75)
  const hoodRings: LoftPoint[][] = hoodStations.map((st, idx) => {
    const zBow = idx === hoodStations.length - 1 ? 0.055 : 0
    return [
      { x: st.halfW - 0.015, y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
      { x: 0, y: st.yBelt + 0.055, z: st.z + zBow, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT_SATIN },
      { x: -(st.halfW - 0.015), y: st.yBelt, z: st.z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
    ]
  })
  b.addLoft(hoodRings, false)

  // Upper side cabin body & roof (from rear to windshield top)
  const upZs = [-halfL, -2.58, -2.35, -1.5, 0, .98, 1.18]
  const shoulder = (z: number) => roofW - Math.max(0, -z - 2.35) * .14
  const header = (z: number) => roofY - .06 - (z < -2.58 ? .066 : z > 1 ? .029 : 0)
  const upRings: LoftPoint[][] = upZs.map(z => {
    const wB = widthAt(z) - 0.015
    const wT = shoulder(z)
    return [
      { x: wB, y: beltY, z, hex: HEX_WHITE, ao: 0.95, surf: SURF_PAINT_SATIN },
      { x: wB - .035, y: 1.69, z, hex: HEX_WHITE, ao: .99, surf: SURF_PAINT_SATIN },
      { x: wT + .048, y: header(z) - .11, z, hex: HEX_WHITE, ao: .99, surf: SURF_PAINT_SATIN },
      { x: wT + .029, y: header(z) - .034, z, hex: HEX_WHITE, ao: 1, surf: SURF_PAINT_SATIN },
      { x: wT, y: header(z), z, hex: HEX_WHITE, ao: 1, surf: SURF_PAINT_SATIN },
    ]
  })
  b.addMirroredLoft(upRings, false)

  // Gently crowned van roof + longitudinal stiffening ribs
  const roofRings: LoftPoint[][] = upZs.map(z => {
    const rw = shoulder(z)
    const yEdge = header(z)
    return [
      { x: rw, y: yEdge, z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
      { x: rw * 0.5, y: yEdge + 0.045, z, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT_SATIN },
      { x: 0, y: yEdge + 0.06, z, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT_SATIN },
      { x: -rw * 0.5, y: yEdge + 0.045, z, hex: HEX_WHITE, ao: 1.0, surf: SURF_PAINT_SATIN },
      { x: -rw, y: yEdge, z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
    ]
  })
  b.addLoft(roofRings, false)
  for (const side of [-1, 1] as const) {
    for (const x of [.21, .49]) {
      b.addTaperedBlock(side*x, roofY - .008 - x*x*.06, -.78, .065, .039, .034, 3.18, 3.1, HEX_WHITE, SURF_PAINT_SATIN, .74, 1)
    }
  }

  // Tall curved front windshield (outward +Z,+Y -> flip = false)
  const wsU = [-1, -0.5, 0, 0.5, 1]
  b.addLoft([
    wsU.map(u => {
      const c = 1 - u * u
      return { x: u * (halfW - 0.04), y: beltY - 0.02 + c * 0.04, z: 1.90 + c * 0.08, hex: HEX_GLASS, ao: 0.86, surf: SURF_GLASS }
    }),
    wsU.map(u => {
      const c = 1 - u * u
      return { x: u * (roofW - 0.02), y: roofY - 0.08 + c * 0.055, z: 1.18 + c * 0.06, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS }
    }),
  ], false)

  // Side cab window + painted slanted A-pillar closing the windshield corner
  b.addMirroredQuad(
    [halfW - 0.014, beltY, 1.14],
    [roofW - 0.005, roofY - 0.08, 1.14],
    [roofW - 0.005, roofY - 0.08, 1.22],
    [halfW - 0.014, beltY, 1.88],
    HEX_GLASS,
    0.96,
    SURF_GLASS,
  )
  b.addMirroredQuad(
    [halfW - 0.002, beltY - 0.01, 1.82],
    [roofW + 0.01, roofY - 0.07, 1.14],
    [roofW + 0.01, roofY - 0.07, 1.24],
    [halfW - 0.002, beltY - 0.01, 1.92],
    HEX_WHITE,
    0.96,
    SURF_PAINT_SATIN,
  )
  for (const [rear, front] of [[-2.42, -1.26], [-1.18, -.11], [.014, 1.16]]) {
    const edges = [rear, rear+.064, front-.064, front]
    b.addMirroredLoft(edges.map((z, i) => {
      const corner = i === 0 || i === 3
      return [
        { x: 1.018, y: corner ? 1.403 : 1.338, z, hex: HEX_GLASS_DARK, ao: .8, surf: SURF_GLASS },
        { x: .994, y: 1.69, z, hex: HEX_GLASS, ao: .93, surf: SURF_GLASS },
        { x: .938, y: corner ? 1.979 : 2.043, z, hex: HEX_GLASS, ao: 1, surf: SURF_GLASS },
      ]
    }))
    b.addMirroredQuad([1.037, 1.121, rear+.12], [1.037, 1.161, rear+.12],
      [1.037, 1.161, rear+.31], [1.037, 1.121, rear+.31], HEX_TRIM, .95, SURF_TRIM)
    if (rear > -2) {
      const z = rear-.05
      b.addMirroredQuad([1.038, .47, z], [1.03, 1.29, z], [1.03, 1.29, z+.017], [1.038, .47, z+.017], HEX_TRIM, .91, SURF_TRIM)
    }
  }
  b.addMirroredQuad([1.04, .95, -2.49], [1.04, 1.02, -2.49], [1.04, 1.02, 1.98], [1.04, .95, 1.98], HEX_TRIM, .91, SURF_TRIM)

  // Front fascia, dark rugged bumper, grille & headlights (outward +Z -> flip = false)
  const fW = widthAt(halfL) - 0.01
  const frontCols = [-1, -0.5, 0.5, 1]
  b.addLoft([
    frontCols.map(u => ({ x: u * fW * 0.95, y: 0.34, z: halfL - 0.05 + (1 - u * u) * 0.06, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM })),
    frontCols.map(u => ({ x: u * fW, y: 0.62, z: halfL + 0.02 + (1 - u * u) * 0.07, hex: HEX_TRIM, ao: 0.72, surf: SURF_TRIM })),
    frontCols.map(u => ({ x: u * fW, y: 1.00 + (1 - u * u) * 0.05, z: halfL - 0.01 + (1 - u * u) * 0.06, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN })),
  ], false)
  b.addTaperedBlock(0, 0.79, halfL + 0.075, fW * 1.05, fW * 1.12, 0.28, 0.05, 0.05, HEX_TRIM_DARK, SURF_TRIM, 0.48, 0.66)
  b.addMirroredQuad(
    [fW * 0.56, 0.72, halfL + 0.06],
    [fW * 0.96, 0.74, halfL + 0.01],
    [fW * 0.96, 0.95, halfL - 0.01],
    [fW * 0.56, 0.94, halfL + 0.05],
    HEX_HEADLIGHT,
    1.0,
    SURF_HEADLIGHT,
  )

  // Rear fascia, split-door seam, rear windows & tall vertical taillights (outward -Z -> flip = true)
  const rW = widthAt(-halfL) - 0.01
  b.addLoft([
    frontCols.map(u => ({ x: u * rW * 0.96, y: 0.34, z: -halfL + 0.04 - (1 - u * u) * 0.04, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM })),
    frontCols.map(u => ({ x: u * rW, y: 0.60, z: -halfL - 0.02 - (1 - u * u) * 0.04, hex: HEX_TRIM, ao: 0.68, surf: SURF_TRIM })),
    frontCols.map(u => ({ x: u * rW, y: beltY, z: -halfL - 0.01 - (1 - u * u) * 0.03, hex: HEX_WHITE, ao: 0.92, surf: SURF_PAINT_SATIN })),
    frontCols.map(u => ({ x: u * shoulder(-halfL), y: header(-halfL) + (1 - u * u) * .06, z: -halfL, hex: HEX_WHITE, ao: .98, surf: SURF_PAINT_SATIN })),
  ], true)
  // Twin rear glass panes & vertical taillights
  b.addMirroredQuad(
    [0.74, beltY + 0.14, -halfL - 0.042],
    [0.06, beltY + 0.14, -halfL - 0.052],
    [0.06, roofY - 0.22, -halfL - 0.017],
    [0.70, roofY - 0.22, -halfL - 0.014],
    HEX_GLASS_DARK,
    0.92,
    SURF_GLASS,
  )
  b.addMirroredQuad(
    [rW * 0.96, 0.72, -halfL - 0.02],
    [rW * 0.80, 0.72, -halfL - 0.035],
    [rW * 0.80, 1.38, -halfL - 0.025],
    [rW * 0.95, 1.38, -halfL - 0.01],
    HEX_TAILLIGHT,
    1.0,
    SURF_TAILLIGHT,
  )

  b.addTaperedBlock(0, .91, -halfL-.057, .021, .021, .73, .021, .021, HEX_TRIM, SURF_TRIM)
  b.addTaperedBlock(0, .83, -halfL-.063, .34, .34, .15, .019, .019, 0xdfd1ae, SURF_BODY_FIXED)
  b.addTaperedBlock(0, .41, -halfL-.058, 1.85, 1.88, .176, .103, .115, HEX_TRIM, SURF_TRIM)
  b.addTaperedBlock(0, 2.085, -halfL-.017, .39, .38, .042, .018, .018, HEX_TAILLIGHT, SURF_TAILLIGHT)
  // Side wing mirrors
  for (const side of [-1, 1] as const) {
    b.addTaperedBlock(side * (halfW + 0.095), beltY + 0.16, 1.72, 0.12, 0.11, 0.21, 0.08, 0.07, HEX_TRIM, SURF_TRIM, 0.65, 0.85)
  }

  // Wheel arches, wells & 4 wheels
  addWheelWellAndArch(b, stations, [rStart, rEnd], tireW + 0.14, true, zRear, archCy, sillY)
  addWheelWellAndArch(b, stations, [fStart, fEnd], tireW + 0.14, true, zFront, archCy, sillY)
  b.addQuad([-0.82, sillY + 0.03, zRear], [0.82, sillY + 0.03, zRear], [0.82, sillY + 0.03, zFront], [-0.82, sillY + 0.03, zFront], HEX_WELL, 0.4, SURF_WELL)
  for (const side of [-1, 1] as const) {
    b.addWheel(halfW - 0.02, wheelR, zFront, wheelR, tireW, side, 10, HEX_RIM_STEEL, true)
    b.addWheel(halfW - 0.02, wheelR, zRear, wheelR, tireW, side, 10, HEX_RIM_STEEL, true)
  }

  return b.build()
}

function buildBusGeometry(): THREE.BufferGeometry {
  const b = new VehicleMeshBuilder()
  const halfW = 1.26
  const halfL = 5.70
  const zRear = -3.15
  const zFront = 3.35
  const wheelR = 0.49
  const tireW = 0.30
  const sillY = 0.34
  const archR = wheelR + 0.085
  const archCy = wheelR + 0.015
  const beltY = 1.48
  const roofY = 3.04
  const roofW = 1.15

  const sinA0 = THREE.MathUtils.clamp((sillY - archCy) / archR, -0.82, 0.2)
  const a0 = Math.asin(sinA0)
  const archAngles = [Math.PI - a0, Math.PI * 0.84, Math.PI * 0.67, Math.PI * 0.5, Math.PI * 0.33, Math.PI * 0.16, a0]

  const widthAt = (z: number) => {
    if (z > 5.15) {
      const t = THREE.MathUtils.clamp((z - 5.15) / (halfL - 5.15), 0, 1)
      return halfW * (1 - 0.075 * t * t)
    }
    if (z < -5.3) {
      const t = THREE.MathUtils.clamp((-5.3 - z) / (halfL - 5.3), 0, 1)
      return halfW * (1 - 0.045 * t * t)
    }
    return halfW
  }

  const stations: BodyStation[] = []
  const push = (z: number, yBot: number, arch = false) => {
    stations.push({ z, yBot, yBelt: beltY, halfW: widthAt(z), arch })
  }

  push(-halfL, 0.44)
  push(-halfL + 0.16, 0.38)
  const rStart = stations.length
  for (const ang of archAngles) push(zRear + archR * Math.cos(ang), Math.max(sillY, archCy + archR * Math.sin(ang)), true)
  const rEnd = stations.length - 1
  push(-0.8, sillY)
  push(1.2, sillY)
  const fStart = stations.length
  for (const ang of archAngles) push(zFront + archR * Math.cos(ang), Math.max(sillY, archCy + archR * Math.sin(ang)), true)
  const fEnd = stations.length - 1
  push(halfL - 0.16, 0.38)
  push(halfL, 0.44)

  // Lower NYC metropolitan transit bus body: dark skirt -> cobalt blue livery stripe -> warm white upper belt
  const sideRings: LoftPoint[][] = stations.map(st => {
    const h = Math.max(0.12, beltY - st.yBot)
    return [
      { x: st.halfW - 0.05, y: st.yBot, z: st.z, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM },
      { x: st.halfW + 0.008, y: st.yBot + h * 0.25, z: st.z, hex: HEX_WHITE, ao: 0.88, surf: SURF_PAINT_SATIN },
      { x: st.halfW + 0.014, y: st.yBot + h * 0.62, z: st.z, hex: HEX_WHITE, ao: 0.96, surf: SURF_PAINT_SATIN },
      { x: st.halfW, y: beltY, z: st.z, hex: HEX_BUS_WHITE, ao: 1.0, surf: SURF_BODY_FIXED },
    ]
  })
  b.addMirroredLoft(sideRings, false)

  // Upper side body (white transit shell flanking continuous tinted window band)
  const upZs = [-halfL + 0.08, -3.0, 0.0, 3.2, halfL - 0.24]
  const upRings: LoftPoint[][] = upZs.map(z => {
    const w = widthAt(z)
    const rw = z > 5.0 ? roofW * 0.95 : roofW
    return [
      { x: w, y: beltY, z, hex: HEX_BUS_WHITE, ao: 0.96, surf: SURF_BODY_FIXED },
      { x: lerp(w, rw, 0.72), y: roofY - 0.24, z, hex: HEX_BUS_WHITE, ao: 0.99, surf: SURF_BODY_FIXED },
      { x: rw, y: roofY - 0.05, z, hex: HEX_BUS_WHITE, ao: 1.0, surf: SURF_BODY_FIXED },
    ]
  })
  b.addMirroredLoft(upRings, false)

  // Crowned white transit roof
  const roofRings: LoftPoint[][] = upZs.map(z => {
    const rw = z > 5.0 ? roofW * 0.95 : roofW
    return [
      { x: rw, y: roofY - 0.05, z, hex: HEX_BUS_WHITE, ao: 0.97, surf: SURF_BODY_FIXED },
      { x: rw * 0.5, y: roofY + 0.03, z, hex: HEX_BUS_WHITE, ao: 1.0, surf: SURF_BODY_FIXED },
      { x: 0, y: roofY + 0.055, z, hex: HEX_BUS_WHITE, ao: 1.0, surf: SURF_BODY_FIXED },
      { x: -rw * 0.5, y: roofY + 0.03, z, hex: HEX_BUS_WHITE, ao: 1.0, surf: SURF_BODY_FIXED },
      { x: -rw, y: roofY - 0.05, z, hex: HEX_BUS_WHITE, ao: 0.97, surf: SURF_BODY_FIXED },
    ]
  })
  b.addLoft(roofRings, false)

  // Twin roof pods seen from the tram.
  b.addTaperedBlock(0, roofY + 0.19, 1.05, 1.88, 1.62, 0.30, 3.05, 2.75, HEX_BUS_WHITE, SURF_BODY_FIXED, 0.85, 1.0)
  b.addTaperedBlock(0, roofY + 0.17, -2.55, 1.92, 1.68, 0.27, 2.65, 2.38, HEX_BUS_WHITE, SURF_BODY_FIXED, 0.84, 0.98)
  b.addTaperedBlock(0, roofY + 0.21, -2.55, 1.38, 1.32, 0.24, 1.10, 1.02, HEX_TRIM, SURF_TRIM, 0.65, 0.82)

  // Continuous flush dark-tinted passenger window band along both sides + vertical mullions
  b.addMirroredQuad(
    [halfW + 0.008, beltY + 0.06, -4.85],
    [lerp(halfW, roofW, 0.62) + 0.015, roofY - 0.34, -4.85],
    [lerp(halfW, roofW, 0.62) + 0.015, roofY - 0.34, 4.95],
    [halfW + 0.008, beltY + 0.06, 4.95],
    HEX_GLASS_DARK,
    0.96,
    SURF_BUS_GLASS,
  )
  for (const zm of [-3.6, -2.2, -0.8, 0.6, 2.0, 3.55]) {
    b.addMirroredQuad(
      [halfW + 0.018, beltY + 0.05, zm - 0.055],
      [lerp(halfW, roofW, 0.62) + 0.025, roofY - 0.33, zm - 0.055],
      [lerp(halfW, roofW, 0.62) + 0.025, roofY - 0.33, zm + 0.055],
      [halfW + 0.018, beltY + 0.05, zm + 0.055],
      HEX_TRIM_DARK,
      0.85,
      SURF_TRIM,
    )
  }

  // Rounded aerodynamic front bus fascia, panoramic windshield & amber destination header glow (outward +Z -> flip = false)
  const fW = widthAt(halfL)
  const cols = [-1, -0.55, 0, 0.55, 1]
  b.addLoft([
    cols.map(u => ({ x: u * fW * 0.96, y: 0.42, z: halfL - 0.04 + (1 - u * u) * 0.10, hex: HEX_TRIM, ao: 0.5, surf: SURF_TRIM })),
    cols.map(u => ({ x: u * fW, y: 0.72, z: halfL + 0.02 + (1 - u * u) * 0.11, hex: HEX_TRIM, ao: 0.72, surf: SURF_TRIM })),
    cols.map(u => ({ x: u * fW, y: 1.24, z: halfL + 0.01 + (1 - u * u) * 0.10, hex: HEX_WHITE, ao: 0.95, surf: SURF_PAINT_SATIN })),
    cols.map(u => ({ x: u * fW * 0.98, y: 1.48, z: halfL - 0.03 + (1 - u * u) * 0.09, hex: HEX_BUS_WHITE, ao: 0.94, surf: SURF_BODY_FIXED })),
  ], false)
  // Panoramic raked front windshield
  b.addLoft([
    cols.map(u => ({ x: u * fW * 0.96, y: 1.48, z: halfL - 0.03 + (1 - u * u) * 0.09, hex: HEX_GLASS, ao: 0.88, surf: SURF_GLASS })),
    cols.map(u => ({ x: u * roofW * 0.95, y: roofY - 0.36, z: halfL - 0.18 + (1 - u * u) * 0.07, hex: HEX_GLASS, ao: 1.0, surf: SURF_GLASS })),
  ], false)
  // Upper front destination header brow + illuminated amber matrix bar (clean abstract glow, no text)
  b.addLoft([
    cols.map(u => ({ x: u * roofW * 0.95, y: roofY - 0.36, z: halfL - 0.18 + (1 - u * u) * 0.07, hex: HEX_TRIM_DARK, ao: 0.72, surf: SURF_TRIM })),
    cols.map(u => ({ x: u * roofW * 0.94, y: roofY - 0.05 + (1 - u * u) * 0.05, z: halfL - 0.24 + (1 - u * u) * 0.06, hex: HEX_BUS_WHITE, ao: 0.95, surf: SURF_BODY_FIXED })),
  ], false)
  b.addTaperedBlock(0, roofY - 0.22, halfL - 0.14, 1.38, 1.34, 0.15, 0.05, 0.05, HEX_AMBER, SURF_AMBER, 0.95, 1.0)
  // Front headlights & upper amber clearance markers
  b.addMirroredQuad(
    [0.68, 0.80, halfL + 0.08],
    [1.08, 0.80, halfL + 0.03],
    [1.08, 1.00, halfL + 0.03],
    [0.68, 1.00, halfL + 0.08],
    HEX_HEADLIGHT,
    1.0,
    SURF_HEADLIGHT,
  )
  // Oversized transit mirrors on forward arms
  for (const side of [-1, 1] as const) {
    b.addTaperedBlock(side * (halfW + 0.13), 2.02, halfL - 0.12, 0.13, 0.12, 0.34, 0.10, 0.09, HEX_TRIM, SURF_TRIM, 0.65, 0.88)
  }

  // Rear fascia, dark bumper, engine vent panel & vertical brake light clusters (outward -Z -> flip = true)
  const rW = widthAt(-halfL)
  b.addLoft([
    cols.map(u => ({ x: u * rW * 0.96, y: 0.42, z: -halfL + 0.04 - (1 - u * u) * 0.04, hex: HEX_TRIM, ao: 0.48, surf: SURF_TRIM })),
    cols.map(u => ({ x: u * rW, y: 0.72, z: -halfL - 0.02 - (1 - u * u) * 0.04, hex: HEX_TRIM, ao: 0.68, surf: SURF_TRIM })),
    cols.map(u => ({ x: u * rW, y: beltY, z: -halfL - 0.01 - (1 - u * u) * 0.03, hex: HEX_WHITE, ao: 0.94, surf: SURF_PAINT_SATIN })),
    cols.map(u => ({ x: u * roofW, y: roofY - 0.05 + (1 - u * u) * 0.05, z: -halfL + 0.08 - (1 - u * u) * 0.03, hex: HEX_BUS_WHITE, ao: 0.94, surf: SURF_BODY_FIXED })),
  ], true)
  b.addTaperedBlock(0, 1.10, -halfL - 0.025, 1.62, 1.56, 0.52, 0.04, 0.04, HEX_TRIM, SURF_TRIM, 0.52, 0.70)
  b.addMirroredQuad(
    [rW * 0.95, 0.84, -halfL - 0.025],
    [rW * 0.78, 0.84, -halfL - 0.04],
    [rW * 0.78, 1.58, -halfL - 0.03],
    [rW * 0.95, 1.58, -halfL - 0.015],
    HEX_TAILLIGHT,
    1.0,
    SURF_TAILLIGHT,
  )
  b.addTaperedBlock(0, roofY - 0.20, -halfL + 0.04, 1.10, 1.06, 0.08, 0.05, 0.05, HEX_TAILLIGHT, SURF_TAILLIGHT, 0.95, 1.0)

  // Deep wheel arches, dark wells & 4 heavy transit wheels
  addWheelWellAndArch(b, stations, [rStart, rEnd], tireW + 0.16, true, zRear, archCy, sillY)
  addWheelWellAndArch(b, stations, [fStart, fEnd], tireW + 0.16, true, zFront, archCy, sillY)
  b.addQuad([-1.0, sillY + 0.04, zRear], [1.0, sillY + 0.04, zRear], [1.0, sillY + 0.04, zFront], [-1.0, sillY + 0.04, zFront], HEX_WELL, 0.4, SURF_WELL)
  for (const side of [-1, 1] as const) {
    b.addWheel(halfW - 0.025, wheelR, zFront, wheelR, tireW, side, 10, HEX_RIM_STEEL, true)
    b.addWheel(halfW - 0.025, wheelR, zRear, wheelR, tireW, side, 10, HEX_RIM_STEEL, true)
  }

  return b.build()
}

const streetLight = `
  uniform sampler2D streetShade;
  float streetLight(vec3 p) {
    float height = 510.*textureLod(streetShade,(p.xz-vec2(0.,480.))/4096.+.5,0.).r;
    float shade = smoothstep(-1.,4.,height-p.y);
    float bridge = abs(p.x+15.394+.047*p.z-(45.5-p.y)*1.29);
    float deck = (1.-smoothstep(13.,17.,bridge))*smoothstep(375.,415.,p.z);
    return 1.-max(shade,deck);
  }`

function createVehicleMaterial(shade: THREE.Texture | undefined, blueHour: THREE.IUniform<boolean>): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.35,
    envMapIntensity: 1.05,
  })
  mat.customProgramCacheKey = () => shade ? 'nyc-avenue-pbr' : 'nyc-bridge-pbr'
  mat.onBeforeCompile = shader => {
    if (shade) shader.uniforms.streetShade = { value: shade }
    shader.uniforms.blueHour = blueHour
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSurface;
        attribute vec3 aAxle;
        attribute vec4 aState;
        varying vec4 vSurface;
        varying vec2 vState;
        varying vec3 vWorldNormal;
        varying vec3 vWorldAt;
        varying float vDaylight;
        ${shade ? streetLight : ''}`,
      )
      .replace(
        '#include <color_vertex>',
        `vColor = color;
        #ifdef USE_INSTANCING_COLOR
          vColor *= mix( vec3( 1.0 ), instanceColor.xyz, aSurface.z );
        #endif
        vSurface = aSurface;
        vState = aState.xy;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 objectNormal = vec3( normal );
        if ( aAxle.x > 0.001 ) {
          float cw = cos( aState.z ), sw = sin( aState.z );
          objectNormal = vec3(
            objectNormal.x,
            objectNormal.y * cw - objectNormal.z * sw,
            objectNormal.y * sw + objectNormal.z * cw
          );
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
        if ( aAxle.x > 0.001 ) {
          float dy = transformed.y - aAxle.x;
          float dz = transformed.z - aAxle.y;
          float cw = cos( aState.z ), sw = sin( aState.z );
          transformed.y = aAxle.x + dy * cw - dz * sw;
          transformed.z = aAxle.y + dy * sw + dz * cw;
        }
        if ( aAxle.z > 0.5 && aState.w < 0.5 ) {
          transformed = vec3( 0.0, 0.85, 0.0 );
        }`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        mat3 instNMat = mat3( modelMatrix );
        #ifdef USE_INSTANCING
          instNMat = instNMat * mat3( instanceMatrix );
        #endif
        vWorldNormal = normalize( instNMat * objectNormal );
        vWorldAt = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
        vDaylight = ${shade ? 'streetLight(instanceMatrix[3].xyz + vec3(0.,1.,0.))' : '1.'};`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform bool blueHour;
        varying vec4 vSurface;
        varying vec2 vState;
        varying float vDaylight;
        varying vec3 vWorldNormal;
        varying vec3 vWorldAt;
        ${shade ? 'uniform sampler2D streetShade;' : ''}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if ( vState.y < 0.995 ) {
          ivec2 px = ivec2( mod( gl_FragCoord.xy, 4.0 ) );
          int bIdx = px.x + px.y * 4;
          float bThresh = (
            bIdx == 0 ? 0.5 : bIdx == 1 ? 8.5 : bIdx == 2 ? 2.5 : bIdx == 3 ? 10.5 :
            bIdx == 4 ? 12.5 : bIdx == 5 ? 4.5 : bIdx == 6 ? 14.5 : bIdx == 7 ? 6.5 :
            bIdx == 8 ? 3.5 : bIdx == 9 ? 11.5 : bIdx == 10 ? 1.5 : bIdx == 11 ? 9.5 :
            bIdx == 12 ? 15.5 : bIdx == 13 ? 7.5 : bIdx == 14 ? 13.5 : 5.5
          ) / 16.0;
          if ( vState.y < bThresh ) discard;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp( vSurface.x, 0.04, 0.98 );',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        'float metalnessFactor = clamp( vSurface.y, 0.0, 0.98 );',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float surfTag = vState.x < 0.0 ? 0.0 : vSurface.w;
        if ( surfTag > 0.12 && surfTag < 0.38 ) {
          totalEmissiveRadiance += blueHour ? vec3( 2.85, 2.55, 2.00 ) : vec3( 1.35, 1.22, 0.96 );
        } else if ( surfTag >= 0.38 && surfTag < 0.62 ) {
          totalEmissiveRadiance += vColor * ( blueHour ? 2.65 : 1.05 );
        } else if ( surfTag >= 0.62 && surfTag < 0.88 ) {
          float brk = clamp( vState.x, 0.0, 1.0 );
          totalEmissiveRadiance += blueHour
            ? vec3( 0.98 + 2.55 * brk, 0.07 + 0.28 * brk, 0.03 + 0.08 * brk )
            : vec3( 0.52 + 1.45 * brk, 0.05 + 0.14 * brk, 0.04 + 0.05 * brk );
        } else if ( blueHour && surfTag >= 0.91 && surfTag < 0.97 ) {
          totalEmissiveRadiance += vec3( 0.22, 0.14, 0.055 );
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float dayLight = blueHour ? 1.0 : vDaylight;
        reflectedLight.directDiffuse *= mix(.15,1.,dayLight);
        reflectedLight.directSpecular *= mix(.06,1.,dayLight);
        float ndotv = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
        float fresnel = pow( 1.0 - ndotv, 3.0 );
        float skyFacing = smoothstep( -0.15, 0.80, vWorldNormal.y );
        if ( vSurface.w >= 0.88 ) {
          vec3 ray = reflect(normalize(vWorldAt-cameraPosition),normalize(vWorldNormal));
          float sky = smoothstep(-.26,.36,ray.y);
          ${shade ? `
          // Sample the height field in the direction of the reflected street.
          // Tight blocks interrupt the broad sky reflection on the windows.
          vec3 hit = vWorldAt + ray*21.;
          float h = textureLod(streetShade,(hit.xz-vec2(0.,480.))/4096.+.5,.5).r*510.;
          sky *= 1.-.78*smoothstep(-3.,6.,h-hit.y);` : ''}
          if ( blueHour ) {
            reflectedLight.indirectSpecular *= 0.85 + .45*fresnel;
            reflectedLight.indirectSpecular += mix(vec3(.006,.009,.018),vec3(.022,.038,.072),sky)*(.55+fresnel);
            reflectedLight.indirectSpecular += vec3(.042,.068,.122)*fresnel*skyFacing;
          } else {
            reflectedLight.indirectSpecular *= 1.28 + .55*fresnel;
            reflectedLight.indirectSpecular += mix(vec3(.009,.012,.017),vec3(.048,.078,.104),sky)*(.68+fresnel);
            reflectedLight.indirectSpecular += vec3(.13,.18,.25)*fresnel*skyFacing;
          }
        } else if ( vSurface.z > 0.5 && vSurface.x < 0.32 ) {
          reflectedLight.indirectSpecular += ( blueHour ? vec3( 0.022, 0.034, 0.060 ) : vec3( 0.055, 0.070, 0.090 ) ) * fresnel * skyFacing;
        }`,
      )
  }
  return mat
}

function createShadowMaterial(shade: THREE.Texture | undefined, blueHour: THREE.IUniform<boolean>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: shade ? { streetShade: { value: shade }, blueHour } : { blueHour },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      ${shade ? streetLight : ''}
      attribute vec4 aShadow;
      varying vec2 vLocal;
      varying vec2 vHalf;
      varying vec2 vCast;
      varying float vFade;
      varying float vVis;
      varying float vDaylight;
      const vec3 SUN = normalize( vec3( -0.86, 0.68, -0.42 ) );
      void main() {
        vec3 rightW = normalize( instanceMatrix[0].xyz );
        vec3 upW = normalize( instanceMatrix[1].xyz );
        vec3 fwdW = normalize( instanceMatrix[2].xyz );
        float sunUp = max( 0.32, dot( SUN, upW ) );
        vec2 castDir = -vec2( dot( SUN, rightW ), dot( SUN, fwdW ) ) / sunUp;
        vec2 castShift = castDir * aShadow.z;
        vec2 halfSize = aShadow.xy;
        vec2 minXZ = min( -halfSize, -halfSize + castShift ) - vec2( 0.55 );
        vec2 maxXZ = max(  halfSize,  halfSize + castShift ) + vec2( 0.55 );
        vec2 localXZ = mix( minXZ, maxXZ, vec2( uv.x, 1.0 - uv.y ) );
        vec4 worldPos = modelMatrix * instanceMatrix * vec4( localXZ.x, 0.0, localXZ.y, 1.0 );
        vec3 delta = worldPos.xyz - cameraPosition;
        vLocal = localXZ;
        vHalf = halfSize;
        vCast = castShift;
        vFade = aShadow.w;
        vDaylight = ${shade ? 'streetLight(instanceMatrix[3].xyz + vec3(0.,1.,0.))' : '1.'};
        vVis = exp( -dot( delta, delta ) * 0.00031 * 0.00031 );
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }`,
    fragmentShader: `
      uniform bool blueHour;
      varying vec2 vLocal;
      varying vec2 vHalf;
      varying vec2 vCast;
      varying float vFade;
      varying float vVis;
      varying float vDaylight;
      float sdRoundedBox( vec2 p, vec2 b, float r ) {
        vec2 q = abs( p ) - b + vec2( r );
        return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r;
      }
      void main() {
        float corner = min( 0.42, vHalf.x * 0.45 );
        float dContact = sdRoundedBox( vLocal, vHalf * vec2( 0.96, 0.97 ), corner );
        float contact = ( 1.0 - smoothstep( -0.14, 0.34, dContact ) ) * 0.62;
        float core = ( 1.0 - smoothstep( -0.26, 0.04, dContact ) ) * 0.24;
        float alpha;
        vec3 tint;
        if ( blueHour ) {
          alpha = clamp( ( contact + core ) * 0.78, 0.0, 0.68 ) * vVis * vFade;
          tint = vec3( 0.022, 0.028, 0.046 );
        } else {
          // Directional sun shadow projected from lower body and tapered greenhouse
          float dBodySun = sdRoundedBox( vLocal - vCast * 0.38, vHalf * vec2( 0.94, 0.95 ), corner );
          float dCabSun = sdRoundedBox( vLocal - vCast * 0.86, vHalf * vec2( 0.78, 0.68 ), corner * 0.85 );
          float bodySun = 1.0 - smoothstep( -0.06, 0.26, dBodySun );
          float cabSun = 1.0 - smoothstep( -0.04, 0.38, dCabSun );
          float sunAlpha = max( bodySun * 0.52, cabSun * 0.45 ) * vDaylight;
          alpha = clamp( contact + core + sunAlpha * ( 1.0 - ( contact + core ) * 0.80 ), 0.0, 0.80 );
          alpha *= vVis * vFade;
          tint = mix( vec3( 0.075, 0.090, 0.125 ), vec3( 0.035, 0.040, 0.052 ), clamp( ( contact + core ) * 1.3, 0.0, 1.0 ) );
        }
        if ( alpha < 0.004 ) discard;
        gl_FragColor = vec4( tint, alpha );
      }`,
  })
}

// Five billboarded emitter quads per moving vehicle: FL/FR headlamps, RL/RR taillights, and taxi/bus roof sign.
function buildVehicleLampGeometry(): THREE.BufferGeometry {
  const slots: [side: number, end: number, type: number][] = [
    [-1, 1, 0],
    [1, 1, 0],
    [-1, -1, 1],
    [1, -1, 1],
    [0, 0, 2],
  ]
  const positions: number[] = []
  const slotAttrs: number[] = []
  const indices: number[] = []
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (let q = 0; q < slots.length; q++) {
    const [side, end, type] = slots[q]
    const base = q * 4
    for (const [cx, cy] of corners) {
      positions.push(cx, cy, 0)
      slotAttrs.push(side, end, type, 0)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('aSlot', new THREE.Float32BufferAttribute(slotAttrs, 4))
  geo.setIndex(indices)
  return geo
}

// View-space optical billboards keep exact physical/angular scale across 2x2 print tiles and zoom.
function createVehicleLampMaterial(blueHour: THREE.IUniform<boolean>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { blueHour },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform bool blueHour;
      attribute vec4 aSlot;
      attribute vec4 aFront;
      attribute vec4 aRear;
      attribute vec4 aMeta;
      attribute float aBrake;
      varying vec3 vLight;
      varying vec2 vOffset;
      void main() {
        if ( !blueHour ) {
          gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
          return;
        }
        float slot = aSlot.z;
        if ( slot > 1.5 && aMeta.z < 0.5 ) {
          gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
          return;
        }
        vec3 localPos;
        if ( slot < 0.5 ) {
          localPos = vec3( aSlot.x * aFront.x, aFront.y, aFront.z );
        } else if ( slot < 1.5 ) {
          localPos = vec3( aSlot.x * aRear.x, aRear.y, aRear.z );
        } else {
          localPos = vec3( 0.0, aMeta.x, aMeta.y );
        }
        mat4 worldMat = modelMatrix * instanceMatrix;
        vec4 worldPos = worldMat * vec4( localPos, 1.0 );
        vec3 fwdW = normalize( mat3( worldMat ) * vec3( 0.0, 0.0, 1.0 ) );
        vec3 toCam = normalize( cameraPosition - worldPos.xyz );
        float viewDot = dot( fwdW, toCam );

        vec4 at = viewMatrix * worldPos;
        float d = length( at.xyz );
        float scaleM = length( modelMatrix[0].xyz );
        float fade = aMeta.w;
        float core;
        float gain;
        vec3 tint;
        vec2 stretch = vec2( 1.0 );

        if ( slot < 0.5 ) {
          float dir = smoothstep( -0.22, 0.28, viewDot );
          if ( dir < 0.004 ) {
            gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
            return;
          }
          float dazzle = 0.54 + 0.46 * smoothstep( -0.05, 0.55, viewDot ) + 0.34 * smoothstep( 0.62, 0.98, viewDot );
          core = 0.137 * aRear.w * scaleM;
          tint = mix( vec3( 0.83, 0.93, 1.0 ), vec3( 1.0, 0.83, 0.58 ), aFront.w );
          gain = 1.12 * dir * dazzle * fade;
        } else if ( slot < 1.5 ) {
          float dir = smoothstep( -0.26, 0.22, -viewDot );
          if ( dir < 0.004 ) {
            gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
            return;
          }
          float brk = clamp( aBrake, 0.0, 1.0 );
          float backBoost = 0.58 + 0.42 * smoothstep( -0.05, 0.55, -viewDot );
          core = ( 0.112 + 0.036 * brk ) * aRear.w * scaleM;
          tint = mix( vec3( 1.0, 0.13, 0.05 ), vec3( 1.0, 0.23, 0.08 ), brk );
          gain = ( 0.66 + 0.84 * brk ) * dir * backBoost * fade;
        } else if ( aMeta.z < 1.5 ) {
          core = 0.095 * scaleM;
          tint = vec3( 1.0, 0.77, 0.32 );
          float elev = 0.76 + 0.24 * ( 1.0 - abs( toCam.y ) );
          gain = 0.64 * elev * fade;
          stretch = mix( vec2( 1.28, 0.88 ), vec2( 1.0 ), smoothstep( 60.0, 180.0, d ) );
        } else {
          float dir = smoothstep( -0.15, 0.32, viewDot );
          if ( dir < 0.004 ) {
            gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
            return;
          }
          core = 0.125 * scaleM;
          tint = vec3( 1.0, 0.66, 0.18 );
          gain = 0.56 * dir * fade;
          stretch = mix( vec2( 1.55, 0.72 ), vec2( 1.0 ), smoothstep( 60.0, 180.0, d ) );
        }

        float radius = max( core, d * 0.00132 );
        at.xyz *= 1.0 - min( 0.25, core * 1.45 / max( d, 0.01 ) );
        vOffset = position.xy * 8.5;
        at.xy += vOffset * radius * stretch;
        vLight = tint * gain * min( 1.0, 3.4 * core / radius ) * exp( -0.00048 * d );
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      varying vec3 vLight;
      varying vec2 vOffset;
      void main() {
        float r2 = dot( vOffset, vOffset );
        float glow = 1.45 * exp( -1.55 * r2 ) + 0.22 * exp( -0.28 * r2 ) + 0.055 * exp( -0.048 * r2 );
        if ( glow < 0.002 ) discard;
        gl_FragColor = vec4( vLight * glow, 1.0 );
      }`,
  })
}

function createVehicleSpillMaterial(blueHour: THREE.IUniform<boolean>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { blueHour },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    vertexShader: `
      uniform bool blueHour;
      attribute vec4 aSpill;
      attribute float aWarmth;
      varying vec2 vLocal;
      varying vec2 vHalf;
      varying float vBrake;
      varying float vFade;
      varying float vWarmth;
      varying float vVis;
      void main() {
        if ( !blueHour ) {
          gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
          return;
        }
        vec2 halfSize = aSpill.xy;
        vec2 minXZ = vec2( -halfSize.x - 2.5, -halfSize.y - 3.6 );
        vec2 maxXZ = vec2(  halfSize.x + 2.5,  halfSize.y + 9.8 );
        vec2 localXZ = mix( minXZ, maxXZ, vec2( uv.x, 1.0 - uv.y ) );
        vec4 worldPos = modelMatrix * instanceMatrix * vec4( localXZ.x, 0.015, localXZ.y, 1.0 );
        float d = length( worldPos.xyz - cameraPosition );
        vLocal = localXZ;
        vHalf = halfSize;
        vBrake = clamp( aSpill.z, 0.0, 1.0 );
        vFade = aSpill.w;
        vWarmth = aWarmth;
        vVis = exp( -0.0014 * d );
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }`,
    fragmentShader: `
      varying vec2 vLocal;
      varying vec2 vHalf;
      varying float vBrake;
      varying float vFade;
      varying float vWarmth;
      varying float vVis;
      void main() {
        vec3 col = vec3( 0.0 );
        float zf = vLocal.y - vHalf.y;
        if ( zf > -0.25 ) {
          float tF = max( 0.0, zf );
          float spread = 0.62 + 0.23 * tF;
          float xL = ( vLocal.x + vHalf.x * 0.62 ) / spread;
          float xR = ( vLocal.x - vHalf.x * 0.62 ) / spread;
          float lobe = min( 1.35, exp( -1.65 * xL * xL ) + exp( -1.65 * xR * xR ) );
          float reach = smoothstep( -0.20, 0.85, zf ) * exp( -0.27 * tF ) * ( 1.0 - smoothstep( 5.8, 9.6, tF ) );
          vec3 headTint = mix( vec3( 1.0, 0.94, 0.84 ), vec3( 1.0, 0.82, 0.56 ), vWarmth );
          col += headTint * lobe * reach * 0.29;
        }
        float zr = -vHalf.y - vLocal.y;
        if ( zr > -0.25 ) {
          float tR = max( 0.0, zr );
          float spread = 0.66 + 0.30 * tR;
          float xL = ( vLocal.x + vHalf.x * 0.62 ) / spread;
          float xR = ( vLocal.x - vHalf.x * 0.62 ) / spread;
          float lobe = min( 1.30, exp( -1.55 * xL * xL ) + exp( -1.55 * xR * xR ) );
          float reach = smoothstep( -0.18, 0.50, zr ) * exp( -0.62 * tR ) * ( 1.0 - smoothstep( 2.1, 3.5, tR ) );
          vec3 tailTint = vec3( 1.0, 0.15 + 0.06 * vBrake, 0.04 );
          col += tailTint * lobe * reach * ( 0.075 + 0.135 * vBrake );
        }
        col *= vFade * vVis;
        if ( col.r + col.g + col.b < 0.003 ) discard;
        gl_FragColor = vec4( col, 1.0 );
      }`,
  })
}

function makeInstancedFleetMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  bounds: THREE.Sphere,
  receiveShadow: boolean,
): { mesh: THREE.InstancedMesh; states: Float32Array; stateAttr: THREE.InstancedBufferAttribute } {
  const states = new Float32Array(Math.max(1, capacity) * 4)
  const stateAttr = new THREE.InstancedBufferAttribute(states, 4)
  stateAttr.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aState', stateAttr)

  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity))
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.boundingSphere = bounds
  // The fleet casts its own grade-aligned shadow quads. Don't render all
  // the wheels again into the small passenger shadow map.
  mesh.receiveShadow = receiveShadow
  mesh.count = 0
  mesh.visible = false
  return { mesh, states, stateAttr }
}

export const avenueSignal = { cycle: 48, offset: 32 }
const { cycle, offset: signalOffset } = avenueSignal
const red = 8
const ramp = 4
type Motion = { distance: number, brake: number }

export function avenueLight(seconds: number) {
  const phase = THREE.MathUtils.euclideanModulo(seconds+signalOffset,cycle)
  return phase < red ? 'red' : phase < cycle-3 ? 'green' : 'amber'
}

// Integrate a smooth acceleration ramp, then mirror it into the next stop.
// Following cars stop a bumper gap farther back and start a little later.
function driveToLight(flow: LaneFlow, car: FleetAgent, seconds: number, motion: Motion) {
  const t = seconds + signalOffset - car.reaction
  const lap = Math.floor(t / cycle)
  const now = t - lap*cycle
  const moving = cycle-red-ramp
  const leg = flow.lane.length/2
  const elapsed = Math.max(0,now-red)
  const front = elapsed < ramp
  const u = (front ? elapsed : cycle-now)/ramp
  const ease = ramp*u*u*u*(1-.5*u)
  const distance = front ? ease : now > cycle-ramp ? moving-ease : elapsed-ramp*.5
  motion.distance = car.phase + leg * (lap+distance/moving)
  motion.brake = now > cycle-ramp ? smoothstep(cycle-ramp,cycle-ramp+.48,now) : 1-smoothstep(red-.18,red+.16,now)
}

function evalFlow(flow: LaneFlow, phase: number, t: number, motion: Motion) {
  if (flow.speed === 0) {
    motion.distance = phase
    motion.brake = -1 // Ignition off: no running lights at the curb.
    return
  }
  const { speed, pulse1, pulse2, freq1, freq2, phase1, phase2, waveK, waveAmp, waveFreq, wavePhase } = flow
  const L = flow.lane.length
  const stream = speed * (
    t
    - (pulse1 / freq1) * (Math.cos(freq1 * t + phase1) - Math.cos(phase1))
    - (pulse2 / freq2) * (Math.cos(freq2 * t + phase2) - Math.cos(phase2))
  )
  const u = phase + stream
  const tau = (2 * Math.PI * waveK) / L
  const theta = tau * u - waveFreq * t + wavePhase
  const unwrapped = u + waveAmp * Math.sin(theta)

  // Analytical instantaneous acceleration for realistic brake-light response
  const du = speed * (1 + pulse1 * Math.sin(freq1 * t + phase1) + pulse2 * Math.sin(freq2 * t + phase2))
  const ddu = speed * (pulse1 * freq1 * Math.cos(freq1 * t + phase1) + pulse2 * freq2 * Math.cos(freq2 * t + phase2))
  const dTheta = tau * du - waveFreq
  const ddTheta = tau * ddu
  const accel = ddu + waveAmp * (Math.cos(theta) * ddTheta - Math.sin(theta) * dTheta * dTheta)
  motion.distance = unwrapped
  motion.brake = smoothstep(-0.22, -1.05, accel)
}

export function createTrafficFleet(
  lanes: TrafficLane[],
  seed: number,
  bounds: THREE.Sphere,
  initialEye = new THREE.Vector3(0, 35, 220),
  shade?: THREE.Texture,
  blueHour: THREE.IUniform<boolean> = { value: false },
): TrafficSystem {
  const rand = seeded(seed)
  const lightRand = seeded((seed ^ 0x517cc1b7) >>> 0)
  const flows: LaneFlow[] = []
  const agents: FleetAgent[] = []

  for (let laneIndex = 0; laneIndex < lanes.length; laneIndex++) {
    const lane = lanes[laneIndex]
    const pulse1 = lane.flowPulse
    const pulse2 = lane.flowPulse * 0.42
    const freq1 = 0.085 + rand() * 0.045
    const freq2 = 0.19 + rand() * 0.07
    const waveK = Math.max(1, lane.waveCount)
    // Limit the lane wave's slope so it can compress, but never reverse, the flow.
    const waveAmp = (0.22 * lane.length) / (2 * Math.PI * waveK)
    flows.push({
      lane,
      speed: lane.speed,
      pulse1,
      pulse2,
      freq1,
      freq2,
      phase1: rand() * Math.PI * 2,
      phase2: rand() * Math.PI * 2,
      waveK,
      waveAmp,
      waveFreq: 0.18 + rand() * 0.12,
      wavePhase: rand() * Math.PI * 2,
    })

    const count = Math.max(1, lane.count)
    const kinds: VehicleKind[] = []
    let busAssigned = 0
    const maxBuses = lane.allowBus ? (lane.length > 1400 ? 2 : 1) : 0
    for (let i = 0; i < count; i++) {
      const r = rand()
      if (busAssigned < maxBuses && i === Math.floor((count * (busAssigned + 0.35)) / Math.max(1, maxBuses))) {
        kinds.push('bus')
        busAssigned++
      } else if (lane.allowVan && r < 0.12) {
        kinds.push('van')
      } else if (lane.speed > 0 && r < 0.34) {
        kinds.push('cab')
      } else if (r < 0.65) {
        kinds.push('suv')
      } else {
        kinds.push('sedan')
      }
    }

    // Reserve the bumper gap under maximum compression, then vary the spare room.
    const minCenterGaps: number[] = []
    const weights: number[] = []
    let minSum = 0
    let weightSum = 0
    for (let i = 0; i < count; i++) {
      const cur = VEHICLE_DIMS[kinds[i]]
      const next = VEHICLE_DIMS[kinds[(i + 1) % count]]
      const minBumperClearance = lane.speed === 0 ? .65 : lane.speed > 13 ? 4.8 : 3.2
      const required = (cur.halfL + next.halfL + minBumperClearance) / (lane.speed ? .78 : 1)
      minCenterGaps.push(required)
      minSum += required
      const w = 0.45 + 1.15 * Math.pow(rand(), 1.45)
      weights.push(w)
      weightSum += w
    }
    const slack = lane.length - minSum
    if (slack < 0) throw new Error('Not enough room between vehicles on this lane.')
    let cursor = lane.speed === 0 ? 3.5 : rand() * (lane.length / count)
    let queue = 0, reaction = 0
    for (let i = 0; i < count; i++) {
      const kind = kinds[i]
      const palette =
        kind === 'cab' ? CAB_PALETTE :
        kind === 'suv' ? SUV_PALETTE :
        kind === 'van' ? VAN_PALETTE :
        kind === 'bus' ? BUS_PALETTE :
        SEDAN_PALETTE
      const colorHex = lane.shuttle && kind === 'bus' ? 0xb04132 : palette[Math.floor(rand() * palette.length)]
      const scaleYZ = kind === 'bus' ? 1.0 : 0.97 + rand() * 0.06
      const scaleX = kind === 'bus' ? 1.0 : 0.98 + rand() * 0.04
      if (lane.signal) {
        // Each of two alternating platoons advances half a loop per green.
        // The front bumper rests just before the Second Avenue stop bar.
        if (i % (count/2) === 0) {
          queue = i === 0 ? 0 : lane.length/2
          reaction = .18 + laneIndex*.36
        }
        const half = VEHICLE_DIMS[kind].halfL*scaleYZ
        cursor = 333.4 - half - queue
        queue += 2*half + 2.38 + weights[i]
      }
      const warmthRoll = lightRand()
      const lampWarmth = kind === 'bus' || kind === 'cab'
        ? 0.45 + 0.55 * warmthRoll
        : warmthRoll < 0.45 ? warmthRoll * 0.4 : 0.45 + (warmthRoll - 0.45)
      agents.push({
        laneIndex,
        kind,
        phase: ((cursor % lane.length) + lane.length) % lane.length,
        reaction,
        colorHex,
        scaleX,
        scaleYZ,
        latOffset: (rand() - 0.5) * 0.24,
        latFreq: 0.14 + rand() * 0.10,
        latPhase: rand() * Math.PI * 2,
        lampWarmth,
        dims: VEHICLE_DIMS[kind],
      })
      if (lane.signal) reaction += .93+.28*weights[i]
      cursor += minCenterGaps[i] + (slack * weights[i]) / weightSum
    }
  }

  let sedanCap = 0, cabCap = 0, suvCap = 0, vanCap = 0, busCap = 0, movingCap = 0
  for (const a of agents) {
    if (a.kind === 'sedan') sedanCap++
    else if (a.kind === 'cab') cabCap++
    else if (a.kind === 'suv') suvCap++
    else if (a.kind === 'van') vanCap++
    else busCap++
    if (flows[a.laneIndex].speed > 0) movingCap++
  }

  const mat = createVehicleMaterial(shade, blueHour)
  const shadowMat = createShadowMaterial(shade, blueHour)

  const sedanNear = makeInstancedFleetMesh(buildPassengerCarGeometry('sedan', true), mat, sedanCap, bounds, true)
  const cabNear = makeInstancedFleetMesh(buildPassengerCarGeometry('cab', true), mat, cabCap, bounds, true)
  const suvNear = makeInstancedFleetMesh(buildPassengerCarGeometry('suv', true), mat, suvCap, bounds, true)
  const carFar = makeInstancedFleetMesh(buildPassengerCarGeometry('sedan', false, true), mat, sedanCap + cabCap, bounds, false)
  const suvFar = makeInstancedFleetMesh(buildPassengerCarGeometry('suv', false), mat, suvCap, bounds, false)
  const vanBucket = makeInstancedFleetMesh(buildVanGeometry(), mat, vanCap, bounds, true)
  const busBucket = makeInstancedFleetMesh(buildBusGeometry(), mat, busCap, bounds, true)

  // Grounded contact + world-projected sun shadows (1 draw call)
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const shadowData = new Float32Array(Math.max(1, agents.length) * 4)
  const shadowAttr = new THREE.InstancedBufferAttribute(shadowData, 4)
  shadowAttr.setUsage(THREE.DynamicDrawUsage)
  shadowGeo.setAttribute('aShadow', shadowAttr)
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, Math.max(1, agents.length))
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  shadows.boundingSphere = bounds
  shadows.renderOrder = 1

  // Blue-hour moving-vehicle pavement light spill (1 transparent additive draw call)
  const litCap = Math.max(1, movingCap)
  const spillGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const spillData = new Float32Array(litCap * 4)
  const spillWarmth = new Float32Array(litCap)
  const spillAttr = new THREE.InstancedBufferAttribute(spillData, 4)
  const spillWarmthAttr = new THREE.InstancedBufferAttribute(spillWarmth, 1)
  spillAttr.setUsage(THREE.DynamicDrawUsage)
  spillWarmthAttr.setUsage(THREE.DynamicDrawUsage)
  spillGeo.setAttribute('aSpill', spillAttr)
  spillGeo.setAttribute('aWarmth', spillWarmthAttr)
  const spills = new THREE.InstancedMesh(spillGeo, createVehicleSpillMaterial(blueHour), litCap)
  spills.name = 'Road light spill'
  spills.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  spills.boundingSphere = bounds
  spills.renderOrder = 2
  spills.count = 0
  spills.visible = false

  // Blue-hour moving-vehicle headlamp, taillight, brake & taxi-sign billboards (1 transparent draw call)
  const lampGeo = buildVehicleLampGeometry()
  const lampFront = new Float32Array(litCap * 4)
  const lampRear = new Float32Array(litCap * 4)
  const lampMeta = new Float32Array(litCap * 4)
  const lampBrake = new Float32Array(litCap)
  const lampFrontAttr = new THREE.InstancedBufferAttribute(lampFront, 4)
  const lampRearAttr = new THREE.InstancedBufferAttribute(lampRear, 4)
  const lampMetaAttr = new THREE.InstancedBufferAttribute(lampMeta, 4)
  const lampBrakeAttr = new THREE.InstancedBufferAttribute(lampBrake, 1)
  lampFrontAttr.setUsage(THREE.DynamicDrawUsage)
  lampRearAttr.setUsage(THREE.DynamicDrawUsage)
  lampMetaAttr.setUsage(THREE.DynamicDrawUsage)
  lampBrakeAttr.setUsage(THREE.DynamicDrawUsage)
  lampGeo.setAttribute('aFront', lampFrontAttr)
  lampGeo.setAttribute('aRear', lampRearAttr)
  lampGeo.setAttribute('aMeta', lampMetaAttr)
  lampGeo.setAttribute('aBrake', lampBrakeAttr)
  const lamps = new THREE.InstancedMesh(lampGeo, createVehicleLampMaterial(blueHour), litCap)
  lamps.name = 'Vehicle lamps'
  lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  lamps.boundingSphere = bounds
  lamps.renderOrder = 3
  lamps.count = 0
  lamps.visible = false

  const group = new THREE.Group()
  const allVehicleBuckets = [sedanNear, cabNear, suvNear, carFar, suvFar, vanBucket, busBucket]
  for (const b of allVehicleBuckets) group.add(b.mesh)
  group.add(shadows, spills, lamps)

  // Reuse pose matrices across every lane.
  const frontPos = new THREE.Vector3()
  const rearPos = new THREE.Vector3()
  const midPos = new THREE.Vector3()
  const fwd = new THREE.Vector3()
  const pose = new THREE.Object3D()
  const colorScratch = new THREE.Color()
  const envelope = new THREE.Sphere(midPos)
  const motion = { distance: 0, brake: 0 }

  function pushInstance(
    bucket: { mesh: THREE.InstancedMesh; states: Float32Array },
    idx: number,
    matrix: THREE.Matrix4,
    hex: number,
    brake: number,
    fade: number,
    wheelAngle: number,
    showSign: number,
  ) {
    bucket.mesh.setMatrixAt(idx, matrix)
    bucket.mesh.setColorAt(idx, colorScratch.setHex(hex))
    const o = idx * 4
    bucket.states[o] = brake
    bucket.states[o + 1] = fade
    bucket.states[o + 2] = wheelAngle
    bucket.states[o + 3] = showSign
  }

  function update(t: number, eye: THREE.Vector3, frustum?: THREE.Frustum) {
    let nSedan = 0, nCab = 0, nSuv = 0, nCarFar = 0, nSuvFar = 0, nVan = 0, nBus = 0, nShadow = 0, nLit = 0
    const evening = blueHour.value

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i]
      const flow = flows[a.laneIndex]
      const lane = flow.lane
      const L = lane.length
      if (lane.signal) driveToLight(flow,a,t,motion)
      else evalFlow(flow, a.phase, t, motion)
      const { distance: unwrapped, brake } = motion
      const s = ((unwrapped % L) + L) % L

      let fade = 1.0
      if (lane.fadeStart > 0 && s < lane.fadeStart) {
        fade = Math.min(fade, smoothstep(0.3, lane.fadeStart, s))
      }
      if (lane.fadeEnd > 0 && L - s < lane.fadeEnd) {
        fade = Math.min(fade, smoothstep(0.3, lane.fadeEnd, L - s))
      }
      if (fade < 0.01) continue

      const lateral = lane.speed === 0 ? a.latOffset : a.latOffset + 0.08 * Math.sin(a.latFreq * unwrapped / lane.speed + a.latPhase)
      lane.sample(s, lateral, midPos)
      // Allow the headlight beam to enter the view before the bumper.
      envelope.radius = a.dims.halfL + (evening && brake >= 0 ? 10.8 : a.dims.height*1.6 + 1)
      if (frustum && !frustum.intersectsSphere(envelope)) continue
      const halfWb = a.dims.wheelbase * a.scaleYZ * 0.5
      lane.sample(Math.min(L, s + halfWb), lateral, frontPos)
      lane.sample(Math.max(0, s - halfWb), lateral, rearPos)

      fwd.subVectors(frontPos, rearPos)
      const chordLen = fwd.length()
      if (chordLen < 1e-4) continue
      fwd.multiplyScalar(1 / chordLen)

      const yaw = Math.atan2(fwd.x, fwd.z)
      const pitch = -Math.asin(THREE.MathUtils.clamp(fwd.y, -0.45, 0.45))
      const roadY = Math.max(0.5 * (frontPos.y + rearPos.y), midPos.y - 0.02)

      pose.position.set(midPos.x, roadY, midPos.z)
      pose.rotation.set(pitch, yaw, 0, 'YXZ')
      pose.scale.set(a.scaleX, a.scaleYZ, a.scaleYZ)
      pose.updateMatrix()

      const distSq = pose.position.distanceToSquared(eye)
      const wheelAngle = unwrapped / (a.dims.wheelR * a.scaleYZ)

      if (a.kind === 'van') {
        pushInstance(vanBucket, nVan++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 0)
      } else if (a.kind === 'bus') {
        pushInstance(busBucket, nBus++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 0)
      } else if (distSq < NEAR_DIST_SQ) {
        if (a.kind === 'sedan') pushInstance(sedanNear, nSedan++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 0)
        else if (a.kind === 'cab') pushInstance(cabNear, nCab++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 1)
        else pushInstance(suvNear, nSuv++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 0)
      } else {
        if (a.kind === 'suv') pushInstance(suvFar, nSuvFar++, pose.matrix, a.colorHex, brake, fade, wheelAngle, 0)
        else pushInstance(carFar, nCarFar++, pose.matrix, a.colorHex, brake, fade, wheelAngle, a.kind === 'cab' ? 1 : 0)
      }

      const lit = evening && brake >= 0
      if (lit) {
        lamps.setMatrixAt(nLit, pose.matrix)
        const spec = VEHICLE_LIGHTS[a.kind]
        const lo = nLit * 4
        lampFront[lo] = spec.hlX
        lampFront[lo + 1] = spec.hlY
        lampFront[lo + 2] = spec.hlZ
        lampFront[lo + 3] = a.lampWarmth
        lampRear[lo] = spec.tlX
        lampRear[lo + 1] = spec.tlY
        lampRear[lo + 2] = spec.tlZ
        lampRear[lo + 3] = spec.coreScale
        lampMeta[lo] = spec.extraY
        lampMeta[lo + 1] = spec.extraZ
        lampMeta[lo + 2] = spec.extraType
        lampMeta[lo + 3] = fade
        lampBrake[nLit] = brake
      }

      // Grounded road-grade shadow quad
      pose.position.y += lane.shadowLift
      pose.scale.setScalar(1)
      pose.updateMatrix()
      shadows.setMatrixAt(nShadow, pose.matrix)
      const so = nShadow * 4
      shadowData[so] = a.dims.halfW * a.scaleX
      shadowData[so + 1] = a.dims.halfL * a.scaleYZ
      shadowData[so + 2] = a.dims.height * a.scaleYZ
      shadowData[so + 3] = fade
      nShadow++

      if (lit) {
        spills.setMatrixAt(nLit, pose.matrix)
        const po = nLit * 4
        spillData[po] = a.dims.halfW * a.scaleX
        spillData[po + 1] = a.dims.halfL * a.scaleYZ
        spillData[po + 2] = brake
        spillData[po + 3] = fade
        spillWarmth[nLit] = a.lampWarmth
        nLit++
      }
    }

    const counts = [nSedan, nCab, nSuv, nCarFar, nSuvFar, nVan, nBus]
    for (let i = 0; i < allVehicleBuckets.length; i++) {
      const b = allVehicleBuckets[i]
      const c = counts[i]
      b.mesh.count = c
      b.mesh.visible = c > 0
      if (c > 0) {
        b.mesh.instanceMatrix.needsUpdate = true
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true
        b.stateAttr.needsUpdate = true
      }
    }

    shadows.count = nShadow
    shadows.visible = nShadow > 0
    if (nShadow > 0) {
      shadows.instanceMatrix.needsUpdate = true
      shadowAttr.needsUpdate = true
    }

    lamps.count = nLit
    lamps.visible = nLit > 0
    spills.count = nLit
    spills.visible = nLit > 0
    if (nLit > 0) {
      lamps.instanceMatrix.needsUpdate = true
      lampFrontAttr.needsUpdate = true
      lampRearAttr.needsUpdate = true
      lampMetaAttr.needsUpdate = true
      lampBrakeAttr.needsUpdate = true
      spills.instanceMatrix.needsUpdate = true
      spillAttr.needsUpdate = true
      spillWarmthAttr.needsUpdate = true
    }
  }

  update(0, initialEye)
  return { group, update }
}

interface AvenueProfile {
  xs: Float32Array
  ys: Float32Array
  zs: Float32Array
  cumLen: Float32Array
  length: number
}

function parseAvenueProfiles(buffer: ArrayBuffer): { profiles: AvenueProfile[]; bounds: THREE.Sphere } {
  const data = new Int16Array(buffer)
  const samples = 121
  if (!data.length || data.length % (samples * 3)) throw new Error('Invalid avenue data.')
  const laneCount = data.length / (samples * 3)
  const profiles: AvenueProfile[] = []
  const box = new THREE.Box3()
  const pt = new THREE.Vector3()

  for (let i = 0; i < laneCount; i++) {
    const xs = new Float32Array(samples)
    const rawYs = new Float32Array(samples)
    const ys = new Float32Array(samples)
    const zs = new Float32Array(samples)
    const cumLen = new Float32Array(samples)

    for (let j = 0; j < samples; j++) {
      const base = (i * samples + j) * 3
      xs[j] = data[base] * 0.1
      rawYs[j] = data[base + 1] * 0.1
      zs[j] = data[base + 2] * 0.1
      pt.set(xs[j], rawYs[j], zs[j])
      box.expandByPoint(pt)
    }

    // Smooth the decimetre steps in the surveyed profile.
    ys[0] = rawYs[0]
    ys[samples - 1] = rawYs[samples - 1]
    for (let j = 1; j < samples - 1; j++) {
      ys[j] = 0.25 * rawYs[j - 1] + 0.5 * rawYs[j] + 0.25 * rawYs[j + 1]
    }

    let total = 0
    for (let j = 1; j < samples; j++) {
      total += Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1], zs[j] - zs[j - 1])
      cumLen[j] = total
    }
    if (!total) throw new Error('Empty street lane.')
    profiles.push({ xs, ys, zs, cumLen, length: total })
  }

  const bounds = new THREE.Sphere()
  box.getBoundingSphere(bounds)
  bounds.radius += 16
  return { profiles, bounds }
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (
    2 * p1
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  )
}

function sampleProfile(profile: AvenueProfile, s: number, lateral: number, out: THREE.Vector3) {
  const { xs, ys, zs, cumLen, length } = profile
  const n = cumLen.length
  const clamped = THREE.MathUtils.clamp(s, 0, length)
  let lo = 0
  let hi = n - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (cumLen[mid] <= clamped) lo = mid
    else hi = mid - 1
  }
  const segLen = Math.max(1e-4, cumLen[lo + 1] - cumLen[lo])
  const u = (clamped - cumLen[lo]) / segLen
  const i0 = Math.max(0, lo - 1)
  const i1 = lo
  const i2 = Math.min(n - 1, lo + 1)
  const i3 = Math.min(n - 1, lo + 2)

  const x = catmullRom(xs[i0], xs[i1], xs[i2], xs[i3], u)
  const y = lerp(ys[i1], ys[i2], u)
  const z = catmullRom(zs[i0], zs[i1], zs[i2], zs[i3], u)

  const dx = xs[i2] - xs[i1]
  const dz = zs[i2] - zs[i1]
  const hLen = Math.hypot(dx, dz) || 1
  const rx = -dz / hLen
  const rz = dx / hLen
  out.set(x + rx * lateral, y, z + rz * lateral)
}

export function avenueTraffic(
  buffer: ArrayBuffer,
  shade?: THREE.Texture,
  blueHour: THREE.IUniform<boolean> = { value: false },
): TrafficSystem {
  const { profiles, bounds } = parseAvenueProfiles(buffer)
  // The last three profiles are divided by intersections along East 60th.
  const parking = { speed: 0, spacing: 10.8, allowBus: false, allowVan: true, pulse: 0 }
  const laneSpecs = [
    { speed: 8.6, spacing: 26, allowBus: true, allowVan: true, pulse: 0.25 },
    { speed: 10.3, spacing: 27, allowBus: false, allowVan: true, pulse: 0.24 },
    { speed: 9.0, spacing: 26, allowBus: true, allowVan: true, pulse: 0.25 },
    { speed: 9.2, spacing: 27, allowBus: true, allowVan: true, pulse: 0.24 },
    { speed: 10.9, spacing: 28, allowBus: false, allowVan: true, pulse: 0.23 },
    { speed: 8.8, spacing: 27, allowBus: true, allowVan: true, pulse: 0.24 },
    { speed: 9.4, spacing: 29, allowBus: true, allowVan: true, pulse: 0.20 },
    { speed: 9.8, spacing: 29, allowBus: true, allowVan: true, pulse: 0.20 },
    { speed: 16.0, spacing: 35, allowBus: false, allowVan: false, pulse: 0.11 },
    { speed: 15.2, spacing: 35, allowBus: false, allowVan: false, pulse: 0.11 },
    { speed: 5.3, spacing: 49, allowBus: true, allowVan: false, pulse: 0.21 },
    { speed: 6.2, spacing: 58, allowBus: false, allowVan: true, pulse: 0.18 },
    { speed: 7.1, spacing: 33, allowBus: false, allowVan: true, pulse: 0.16 },
    parking, parking, parking,
  ]

  if (profiles.length !== laneSpecs.length) throw new Error('Missing New York street lanes.')
  const lanes: TrafficLane[] = profiles.map((profile, idx) => {
    const spec = laneSpecs[idx]
    return {
      length: profile.length,
      speed: spec.speed,
      count: idx < 3 ? 2*Math.round(profile.length/(2*spec.spacing)) : Math.round(profile.length / spec.spacing),
      allowBus: spec.allowBus,
      allowVan: spec.allowVan,
      shuttle: idx === 10,
      signal: idx < 3,
      flowPulse: spec.pulse,
      waveCount: profile.length > 600 ? 2 : 1,
      fadeStart: spec.speed ? 8.5 : 0,
      fadeEnd: spec.speed ? 8.5 : 0,
      shadowLift: 0.08,
      sample(s: number, lateral: number, out: THREE.Vector3) {
        sampleProfile(profile, s, lateral, out)
      },
    }
  })

  return createTrafficFleet(lanes, 196059, bounds, new THREE.Vector3(0, 28, 24), shade, blueHour)
}
