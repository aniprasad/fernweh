import * as THREE from 'three'
import { boatyard } from './boatyard.ts'
import { halos, type Lamp } from './lamps.ts'
import type { CoastField } from './rioBayCoast'

// Subtle Atlantic/Guanabara swell shared between water shader and hull motion.
// Kept gentle so 300 m views show silky facets rather than giant cartoon waves.
export const RIO_SWELL = [
  [74, 0.36, 0.072],
  [43, -0.48, 0.052],
  [27, 0.94, 0.032],
].map(([length, heading, amplitude]) => {
  const k = (2 * Math.PI) / length
  const x = k * Math.cos(heading)
  const z = k * Math.sin(heading)
  return new THREE.Vector4(x, z, Math.sqrt(9.81 * k), amplitude)
})

export function rioWaveHeight(x: number, z: number, time: number): number {
  let height = 0
  for (let i = 0; i < RIO_SWELL.length; i++) {
    const w = RIO_SWELL[i]
    height += w.w * Math.sin(x * w.x + z * w.y - time * w.z + 1.9 * i)
  }
  return height
}

export const MAX_WAKES = 13

function createVesselBuilder() {
  const { shell, face: tri, geometry } = boatyard()

  function box(x: number, y: number, z: number, w: number, h: number, d: number, paint: number) {
    shell(x,z,w,d,[[-1,1],[1,1]],[[y-h*.5,1,0,paint],[y+h*.5,1,0,paint]])
  }

  // Gently cambered 3D triangular sail so it catches afternoon sunlight from any heading.
  function sail(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    belly: number,
    paint: number,
  ) {
    const p0 = new THREE.Vector3(x0, y0, z0)
    const p1 = new THREE.Vector3(x1, y1, z1)
    const p2 = new THREE.Vector3(x2, y2, z2)
    const mid01 = p0.clone().lerp(p1, 0.5)
    const mid12 = p1.clone().lerp(p2, 0.5)
    const mid20 = p2.clone().lerp(p0, 0.5)
    const center = p0.clone().add(p1).add(p2).multiplyScalar(1 / 3)
    center.x += belly
    mid01.x += belly * 0.48
    mid12.x += belly * 0.58
    mid20.x += belly * 0.25
    tri(p0, mid01, center, paint)
    tri(mid01, p1, center, paint)
    tri(p1, mid12, center, paint)
    tri(mid12, p2, center, paint)
    tri(p2, mid20, center, paint)
    tri(mid20, p0, center, paint)
  }

  function finish(doubleSide = false): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: doubleSide ? 0.72 : 0.42,
      metalness: doubleSide ? 0.0 : 0.14,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    })
    return new THREE.Mesh(geometry(), mat)
  }

  return { shell, box, sail, finish, geometry }
}

const HULL_PLAN: [number, number][] = [
  [-1, 0.72],
  [-0.86, 0.94],
  [-0.45, 1.0],
  [0.25, 0.98],
  [0.58, 0.84],
  [0.82, 0.52],
  [0.95, 0.22],
  [1, 0.03],
]

const CABIN_PLAN: [number, number][] = [
  [-1, 0.9],
  [-0.9, 1.0],
  [0.55, 1.0],
  [0.86, 0.78],
  [1, 0.44],
]

const SAIL_HULL_PLAN: [number, number][] = [
  [-1, 0.52],
  [-0.78, 0.84],
  [-0.25, 1.0],
  [0.32, 0.94],
  [0.68, 0.66],
  [0.9, 0.28],
  [1, 0.02],
]

function buildCoaster() {
  const b = createVesselBuilder()
  const hull = 0x27313a, paint = 0xe5dfd0
  b.shell(0,0,18.7,118,HULL_PLAN,[
    [-2,.92,-.67,0x743723],[1.86,.97,-.23,0xb55737],[7,1,0,hull],[7.23,1,0,0x7c6c58],
  ])
  for (const z of [-21,2,25]) {
    b.box(0,8.1,z,13.1,1.89,19.4,0x784c39)
    b.box(0,9.17,z,13.4,.39,19.4,0x9c6749)
    b.box(-3.6,14,z+10,.71,14,.89,0xdac68c)
    b.box(-3.6,20.46,z+1,.65,.96,19,0xccb88d)
  }
  b.box(0,12.37,-41,12.1,10.29,12,paint)
  b.box(0,17.79,-41,17.41,2.1,9.11,0x363f43)
  b.box(0,19.06,-41,17.62,.82,9.52,paint)
  b.box(0,23.05,-41,.56,9.1,.68,paint)
  b.box(0,24.3,-41,6.44,.52,.67,paint)
  b.box(0,14,-51,5,14,5.8,0x933726)
  b.box(0,20,-51,5.1,2.68,5.86,hull)
  const group = new THREE.Group()
  group.add(b.finish())
  return group
}

function buildFerryMesh(stripe: number): THREE.Group {
  const b = createVesselBuilder()
  const white = 0xeeeae0
  const deck = 0xc5ccd0
  const navy = 0x1a3348
  const glass = 0x1d3b4d
  const roof = 0xdce1e4

  // Twin catamaran hulls + main passenger deck
  for (const hx of [-3.4, 3.4]) {
    b.shell(hx, 0, 2.5, 34, HULL_PLAN, [
      [-1.0, 0.78, -0.8, navy],
      [0.3, 0.94, -0.3, navy],
      [0.7, 0.98, -0.1, stripe],
      [1.75, 1.0, 0, white],
    ])
  }
  b.shell(0, -0.4, 9.6, 33.4, HULL_PLAN, [
    [1.6, 0.98, 0, navy],
    [2.1, 1.0, 0, stripe],
    [2.45, 1.0, 0, white],
    [2.55, 0.99, 0, deck],
  ])
  // Lower saloon
  b.shell(0, -1.2, 8.4, 24.5, CABIN_PLAN, [
    [2.5, 1.0, 0, white],
    [3.2, 0.99, 0, white],
    [4.45, 0.95, -0.35, glass],
    [4.75, 0.97, -0.4, white],
    [4.88, 1.02, -0.42, roof],
  ])
  // Upper deck + pilothouse
  b.shell(0, 1.8, 6.2, 14.5, CABIN_PLAN, [
    [4.85, 0.96, 0, white],
    [5.4, 0.96, 0, stripe],
    [6.45, 0.92, -0.2, glass],
    [6.75, 0.98, -0.2, white],
    [6.88, 1.0, -0.2, roof],
  ])
  b.box(0, 8.2, 3.4, 0.28, 2.8, 0.28, navy)
  b.box(0, 8.6, 3.4, 2.6, 0.24, 0.28, white)

  const group = new THREE.Group()
  group.add(b.finish())
  return group
}

function buildCruiserMesh(hullColor: number, trimColor: number): THREE.Group {
  const b = createVesselBuilder()
  const white = 0xf2eee6
  const teak = 0xb5885b
  const glass = 0x1a3545

  b.shell(0, 0, 5.2, 18.5, HULL_PLAN, [
    [-0.75, 0.72, -0.6, 0x152736],
    [0.2, 0.9, -0.25, hullColor],
    [1.15, 0.98, 0, hullColor],
    [1.45, 1.0, 0, trimColor],
    [1.75, 1.0, 0, white],
    [1.82, 0.96, 0, teak],
  ])
  b.shell(0, -0.8, 3.9, 10.6, CABIN_PLAN, [
    [1.8, 1.0, 0, white],
    [2.35, 0.97, -0.1, white],
    [3.2, 0.9, -0.35, glass],
    [3.52, 0.96, -0.45, white],
    [3.6, 0.96, -0.45, 0xe4e6e4],
  ])
  // Flybridge bimini top
  b.box(0, 4.45, -1.6, 3.1, 0.16, 4.6, white)
  b.box(-1.35, 3.95, -3.5, 0.12, 1.0, 0.12, 0xcfd6da)
  b.box(1.35, 3.95, -3.5, 0.12, 1.0, 0.12, 0xcfd6da)
  b.box(0, 5.1, -0.2, 0.14, 1.4, 0.14, white)

  const group = new THREE.Group()
  group.add(b.finish())
  return group
}

function buildSpeedboatMesh(accent: number): THREE.Group {
  const b = createVesselBuilder()
  const white = 0xf4f1ea
  const glass = 0x162b3a
  const deck = 0xd6d9d7

  b.shell(0, 0, 3.3, 11.4, HULL_PLAN, [
    [-0.55, 0.68, -0.45, 0x182b3a],
    [0.12, 0.88, -0.2, white],
    [0.52, 0.96, -0.05, accent],
    [1.02, 1.0, 0, white],
    [1.1, 0.94, 0, deck],
  ])
  b.shell(0, 0.4, 2.35, 4.3, CABIN_PLAN, [
    [1.05, 1.0, 0, white],
    [1.62, 0.88, -0.35, glass],
    [1.76, 0.85, -0.42, white],
  ])
  // Twin stern outboards
  b.box(-0.48, 0.95, -5.65, 0.34, 0.82, 0.56, 0x26313a)
  b.box(0.48, 0.95, -5.65, 0.34, 0.82, 0.56, 0x26313a)

  const group = new THREE.Group()
  group.add(b.finish())
  return group
}

function buildSailboatMesh(hullPaint: number, sailTint: number, jibTint: number): THREE.Group {
  const hull = createVesselBuilder()
  const white = 0xf3f0e8
  const deck = 0xd8d5cc
  const mast = 0xc9d0d4

  hull.shell(0, 0, 3.7, 13.0, SAIL_HULL_PLAN, [
    [-0.8, 0.64, -0.35, 0x152734],
    [0.15, 0.88, -0.1, hullPaint],
    [0.98, 1.0, 0, hullPaint],
    [1.18, 1.0, 0, white],
    [1.26, 0.94, 0, deck],
  ])
  hull.shell(0, -0.6, 2.3, 5.6, CABIN_PLAN, [
    [1.22, 1.0, 0, white],
    [1.68, 0.9, -0.1, 0x2a4350],
    [1.82, 0.9, -0.12, white],
  ])
  // Mast and boom
  hull.box(0, 9.5, 0.75, 0.19, 16.4, 0.19, mast)
  hull.box(0, 2.55, -2.05, 0.16, 0.18, 5.7, mast)

  const sails = createVesselBuilder()
  // Crisp billowed mainsail + foresail jib
  sails.sail(0.06, 2.65, 0.62, 0.14, 17.2, 0.68, 0.28, 2.65, -4.85, 0.72, sailTint)
  sails.sail(0.06, 2.05, 5.95, 0.12, 16.3, 0.95, 0.26, 2.35, 1.05, 0.66, jibTint)

  const group = new THREE.Group()
  group.add(hull.finish(), sails.finish(true))
  return group
}

function createMooredGeometries(): { hull: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const hull = createVesselBuilder()
  hull.shell(0, 0, 3.6, 11.8, SAIL_HULL_PLAN, [
    [-0.6, 0.66, -0.25, 0x1b3344],
    [0.18, 0.9, -0.08, 0xf6f3ec],
    [1.04, 1.0, 0, 0xfaf7f0],
    [1.14, 0.94, 0, 0xe7e4dc],
  ])
  hull.shell(0, -0.5, 2.25, 5.1, CABIN_PLAN, [
    [1.1, 1.0, 0, 0xfaf8f2],
    [1.56, 0.9, -0.08, 0x264150],
    [1.68, 0.88, -0.1, 0xf9f6ef],
  ])
  hull.box(0, 7.6, 0.5, 0.22, 13.0, 0.22, 0xe3e8eb)

  const trim = createVesselBuilder()
  // Furled boom sail cover + bright sunlit cockpit sun bimini
  trim.box(0, 2.45, -1.9, 0.42, 0.42, 5.0, 0x2a5878)
  trim.box(0, 2.85, -3.3, 2.5, 0.16, 2.5, 0xfaf6ec)

  return { hull: hull.geometry(), trim: trim.geometry() }
}

interface EllipticalRoute {
  cx: number
  cz: number
  rx: number
  rz: number
  cosA: number
  sinA: number
  dir: 1 | -1
  speed: number
  phase: number
  avgCircumference: number
}

interface MovingVessel {
  body: THREE.Group
  route: EllipticalRoute
  length: number
  beam: number
  heelRad: number
  trimPitchRad: number
  wakeIndex: number
  wakeLength: number
  wakeWidth: number
  wakeIntensity: number
}

interface RouteSpec {
  cx: number
  cz: number
  rx: number
  rz: number
  angle: number
  dir: 1 | -1
  speed: number
  phase: number
  clearance: number
}

function ellipsePoint(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  cosA: number,
  sinA: number,
  theta: number,
): [number, number] {
  const lx = rx * Math.cos(theta)
  const lz = rz * Math.sin(theta)
  return [cx + lx * cosA - lz * sinA, cz + lx * sinA + lz * cosA]
}

function isLoopClear(
  coast: CoastField,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  cosA: number,
  sinA: number,
  clearance: number,
): boolean {
  const samples = Math.ceil(2*Math.PI*Math.max(rx,rz)/12)
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2
    const [x, z] = ellipsePoint(cx, cz, rx, rz, cosA, sinA, theta)
    if (coast.elevation(x, z) > 0.02 || coast.shoreDistance(x, z) < clearance) {
      return false
    }
  }
  return true
}

function resolveLoop(coast: CoastField, spec: RouteSpec): EllipticalRoute | null {
  const cosA = Math.cos(spec.angle)
  const sinA = Math.sin(spec.angle)

  const makeRoute = (cx: number, cz: number, rx: number, rz: number): EllipticalRoute => {
    // Ramanujan ellipse circumference approximation
    const h = ((rx - rz) * (rx - rz)) / ((rx + rz) * (rx + rz))
    const circ = Math.PI * (rx + rz) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)))
    return { cx, cz, rx, rz, cosA, sinA, dir: spec.dir, speed: spec.speed, phase: spec.phase, avgCircumference: circ }
  }

  if (isLoopClear(coast, spec.cx, spec.cz, spec.rx, spec.rz, cosA, sinA, spec.clearance)) {
    return makeRoute(spec.cx, spec.cz, spec.rx, spec.rz)
  }

  // Try nudging center offshore and/or gently tightening the oval so real coastlines never clip routes.
  const baseCenter = coast.nudgeOffshore(spec.cx, spec.cz, spec.clearance + 40) ?? [spec.cx, spec.cz]
  const scales = [1.0, 0.85, 0.7, 0.56]
  const offsets: [number, number][] = [
    [0, 0],
    [160, 0],
    [-160, 0],
    [0, -160],
    [0, 160],
    [220, -220],
    [-220, -220],
    [220, 220],
    [-220, 220],
    [0, -420],
    [420, 0],
    [-420, 0],
    [0, 420],
  ]

  for (const s of scales) {
    const rx = Math.max(115, spec.rx * s)
    const rz = Math.max(75, spec.rz * s)
    for (const [ox, oz] of offsets) {
      const cx = baseCenter[0] + ox
      const cz = baseCenter[1] + oz
      if (isLoopClear(coast, cx, cz, rx, rz, cosA, sinA, spec.clearance)) {
        return makeRoute(cx, cz, rx, rz)
      }
    }
  }
  return null
}

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

export interface RioFleet {
  readonly group: THREE.Group
  readonly wakePosDir: THREE.Vector4[]
  readonly wakeParams: THREE.Vector4[]
  update(seconds: number): void
}

export function rioBayFleet(coast: CoastField, lights: THREE.IUniform<number>): RioFleet {
  const group = new THREE.Group()
  group.name = 'Rio Bay fleet'

  const wakePosDir: THREE.Vector4[] = Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(0, 0, 1, 0))
  const wakeParams: THREE.Vector4[] = Array.from({ length: MAX_WAKES }, () => new THREE.Vector4(1, 1, 0, 0))

  const vessels: MovingVessel[] = []
  let nextWake = 0

  function addVessel(
    body: THREE.Group,
    spec: RouteSpec,
    length: number,
    beam: number,
    heelRad: number,
    trimPitchRad: number,
    wakeLength: number,
    wakeWidth: number,
    wakeIntensity: number,
  ) {
    const route = resolveLoop(coast, spec)
    if (!route) return
    const mast = length > 40 ? 27.6 : length > 12 ? 9.5 : heelRad ? 10 : length > 8 ? 5.7 : 2.1
    const running: Lamp[] = [
      [0,mast,0,0xfff3da,.62,1.7],
      [-beam*.85,1.86,0,0x60e4a6,.33,1.05], [beam*.85,1.86,0,0xff3924,.33,1.05],
    ]
    if (length>40) {
      for (const x of [-6.13,6.13]) running.push([x,16.1,-40,0xffd8ab,1.31,2.28])
    } else if (length > 12) {
      for (const x of [-4.21,4.21]) for (let z=-11;z<=9;z+=2.5) running.push([x,3.7,z,0xffbc70,.78,1.12])
    }
    body.add(halos(running,lights))
    const wakeIndex = wakeIntensity > 0 && nextWake < MAX_WAKES ? nextWake++ : -1
    group.add(body)
    vessels.push({
      body,
      route,
      length,
      beam,
      heelRad,
      trimPitchRad,
      wakeIndex,
      wakeLength,
      wakeWidth,
      wakeIntensity,
    })
  }

  // Ferry routes in the bay and off Flamengo.
  addVessel(
    buildFerryMesh(0x286796),
    { cx: 1080, cz: -1580, rx: 320, rz: 960, angle: -0.22, dir: 1, speed: 10.6, phase: 4.95, clearance: 120 },
    16, 4.8, 0, 0.008, 1.35, 1.3, 1.0,
  )
  addVessel(
    buildFerryMesh(0xd49c2a),
    { cx: -1150, cz: -2050, rx: 280, rz: 920, angle: 0.14, dir: -1, speed: 9.8, phase: 1.38, clearance: 110 },
    16, 4.8, 0, 0.008, 1.28, 1.22, 0.96,
  )

  // Cruisers off Urca, Botafogo, the headland and Praia Vermelha.
  addVessel(
    buildCruiserMesh(0x1e4059, 0xd8a852),
    { cx: 120, cz: -940, rx: 560, rz: 240, angle: -0.18, dir: 1, speed: 8.6, phase: 2.65, clearance: 85 },
    9, 2.6, 0, 0.025, 0.95, 0.88, 0.88,
  )
  addVessel(
    buildCruiserMesh(0x28565b, 0xebebe4),
    { cx: -1180, cz: -1020, rx: 460, rz: 260, angle: 0.25, dir: -1, speed: 8.0, phase: 0.82, clearance: 80 },
    9, 2.6, 0, 0.025, 0.9, 0.85, 0.85,
  )
  addVessel(
    buildCruiserMesh(0x243b55, 0xc96342),
    { cx: 1320, cz: 260, rx: 360, rz: 680, angle: 0.12, dir: 1, speed: 8.4, phase: 3.7, clearance: 100 },
    9, 2.6, 0, 0.025, 0.92, 0.86, 0.86,
  )
  addVessel(
    buildCruiserMesh(0x1c4a52, 0xe0d9c8),
    { cx: -140, cz: 550, rx: 160, rz: 51, angle: .12, dir: 1, speed: 4.4, phase: 1.38, clearance: 60 },
    9, 2.6, 0, 0.017, .72, .83, .88,
  )
  addVessel(
    buildCoaster(),
    { cx:412, cz:2390, rx:546, rz:159, angle:.01, dir:1, speed:5.1, phase:3.11, clearance:245 },
    58,9.3,0,0,2.64,2.06,.39,
  )

  // Smaller launches are faster and leave narrower wakes.
  addVessel(
    buildSpeedboatMesh(0xc94a38),
    { cx: -140, cz: -660, rx: 420, rz: 155, angle: -0.15, dir: 1, speed: 12.8, phase: 5.75, clearance: 70 },
    5.6, 1.7, 0, 0.055, 0.82, 0.72, 0.94,
  )
  addVessel(
    buildSpeedboatMesh(0x1e6d8a),
    { cx: 740, cz: -840, rx: 310, rz: 460, angle: 0.28, dir: -1, speed: 12.2, phase: 2.05, clearance: 75 },
    5.6, 1.7, 0, 0.055, 0.8, 0.7, 0.92,
  )
  addVessel(
    buildSpeedboatMesh(0x234c70),
    { cx: -1580, cz: -1480, rx: 360, rz: 250, angle: -0.35, dir: 1, speed: 11.8, phase: 0.45, clearance: 75 },
    5.6, 1.7, 0, 0.055, 0.78, 0.68, 0.9,
  )
  addVessel(
    buildSpeedboatMesh(0xd97d32),
    { cx: 365, cz: 1460, rx: 125, rz: 320, angle: .09, dir: 1, speed: 10.4, phase: 4.1, clearance: 80 },
    5.6, 1.7, 0, 0.055, 0.8, 0.7, 0.9,
  )

  // Reserve two wakes for sails nearest the line.
  const sailSpecs: [number, number, number, RouteSpec, number][] = [
    [0x1d405c, 0xfaf6ec, 0xf5efe2, { cx: -520, cz: -780, rx: 250, rz: 150, angle: 0.12, dir: 1, speed: 3.6, phase: 1.9, clearance: 65 }, 0.36],
    [0x7d2d31, 0xfbf8f0, 0xf4ede0, { cx: 360, cz: -1180, rx: 340, rz: 210, angle: -0.25, dir: -1, speed: 3.8, phase: 4.3, clearance: 70 }, 0.36],
    [0x1e5756, 0xfaf7ee, 0xf2ecdf, { cx: -1380, cz: -860, rx: 270, rz: 175, angle: 0.32, dir: 1, speed: 3.4, phase: 0.7, clearance: 65 }, 0],
    [0x243b57, 0xfbf8f1, 0xf5f0e4, { cx: -1820, cz: -1240, rx: 320, rz: 220, angle: -0.18, dir: -1, speed: 3.5, phase: 3.1, clearance: 65 }, 0],
    [0xf0ece2, 0xfbf8f1, 0xf5efe3, { cx: -680, cz: -1620, rx: 380, rz: 240, angle: 0.2, dir: 1, speed: 3.9, phase: 5.2, clearance: 75 }, 0],
    [0x1c4866, 0xfaf7ee, 0xf3ede0, { cx: 1020, cz: 760, rx: 340, rz: 230, angle: -0.3, dir: 1, speed: 3.7, phase: 2.4, clearance: 85 }, 0],
    [0x78462c,0xfff1d5,0xeab76d,{cx:200,cz:700,rx:222,rz:66,angle:.17,dir:1,speed:3.1,phase:.37,clearance:84},0],
    [0x153455,0xfaf9ef,0xeee8da,{cx:825,cz:1050,rx:173,rz:160,angle:.3,dir:-1,speed:3.7,phase:4.2,clearance:98},0],
  ]

  for (const [hullColor, mainTint, jibTint, spec, wakeAmt] of sailSpecs) {
    addVessel(
      buildSailboatMesh(hullColor, mainTint, jibTint),
      spec,
      6.4,
      1.9,
      0.13 * spec.dir,
      0,
      0.48,
      0.42,
      wakeAmt,
    )
  }

  // Scale the normalized ellipse by its smaller radius for a conservative
  // lower bound on clearance, including the part behind the passenger.
  function inChannel(x: number, z: number) {
    return vessels.some(({ route: r, length }) => {
      const u = (x - r.cx) * r.cosA + (z - r.cz) * r.sinA
      const v = (z - r.cz) * r.cosA - (x - r.cx) * r.sinA
      const distance = Math.abs(Math.hypot(u/r.rx, v/r.rz) - 1) * Math.min(r.rx, r.rz)
      return distance < 28 + length
    })
  }

  // Denser shelter behind the yacht club, a few boats off Praia da Urca.
  const rand = seeded(229502)
  const mooringSites: { x: number; z: number; yaw: number; scale: number; phase: number }[] = []
  const zones: [minX: number, maxX: number, minZ: number, maxZ: number, target: number][] = [
    [-2310, -1560, -1100, -400, 85],
    [-1600, -975, -1090, -390, 32],
    [-920, -240, -680, -200, 10],
  ]

  for (const [minX, maxX, minZ, maxZ, target] of zones) {
    let added = 0
    for (let attempt = 0; attempt < 420 && added < target; attempt++) {
      const x = minX + rand() * (maxX - minX)
      const z = minZ + rand() * (maxZ - minZ)
      if (coast.elevation(x, z) > 0.02 || inChannel(x,z)) continue
      const d = coast.shoreDistance(x, z)
      if (d < 62 || d > 420) continue
      let clear = true
      for (const other of mooringSites) {
        if ((x - other.x) ** 2 + (z - other.z) ** 2 < 37 * 37) {
          clear = false
          break
        }
      }
      if (!clear) continue
      // Weathervane gently into the southeast bay breeze with subtle individual spread.
      const yaw = -0.68 + (rand() - 0.5) * 0.42
      const scale = 0.85 + rand() * 0.36
      mooringSites.push({ x, z, yaw, scale, phase: rand() * Math.PI * 2 })
      added++
    }
  }

  let mooredHulls: THREE.InstancedMesh | null = null
  let mooredTrims: THREE.InstancedMesh | null = null
  if (mooringSites.length > 0) {
    group.add(halos(mooringSites.map(({x,z,scale}) => [x,8.4*scale,z,0xffe7c3,.46,1.23]),lights))
    const geos = createMooredGeometries()
    const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 })
    const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0 })
    mooredHulls = new THREE.InstancedMesh(geos.hull, hullMat, mooringSites.length)
    mooredTrims = new THREE.InstancedMesh(geos.trim, trimMat, mooringSites.length)
    mooredHulls.name = 'Moored bay sailboats'
    mooredTrims.name = 'Moored sailboat canopies'
    mooredHulls.frustumCulled = false
    mooredTrims.frustumCulled = false
    group.add(mooredHulls, mooredTrims)
  }

  const dummy = new THREE.Object3D()

  function update(seconds: number) {
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i]
      const r = v.route
      // Pure function of ride seconds (frozen cleanly when paused or time=0).
      const theta = r.phase + (r.dir * seconds * r.speed * Math.PI * 2) / r.avgCircumference
      const ct = Math.cos(theta)
      const st = Math.sin(theta)
      const lx = r.rx * ct
      const lz = r.rz * st
      const x = r.cx + lx * r.cosA - lz * r.sinA
      const z = r.cz + lx * r.sinA + lz * r.cosA

      // Analytic velocity & acceleration for exact tangent and signed curvature.
      const vxL = -r.rx * st * r.dir
      const vzL = r.rz * ct * r.dir
      const axL = -r.rx * ct
      const azL = -r.rz * st
      const vx = vxL * r.cosA - vzL * r.sinA
      const vz = vxL * r.sinA + vzL * r.cosA
      const ax = axL * r.cosA - azL * r.sinA
      const az = axL * r.sinA + azL * r.cosA
      const speedParam = Math.hypot(vx, vz)
      const dx = vx / speedParam
      const dz = vz / speedParam
      // Signed curvature kappa = (vx*az - vz*ax) / |v|^3 for bending the Kelvin wake smoothly.
      const kappa = (vx * az - vz * ax) / (speedParam * speedParam * speedParam)

      const yaw = Math.atan2(dx, dz)
      const bow = rioWaveHeight(x + dx * v.length, z + dz * v.length, seconds)
      const stern = rioWaveHeight(x - dx * v.length, z - dz * v.length, seconds)
      const port = rioWaveHeight(x - dz * v.beam, z + dx * v.beam, seconds)
      const stbd = rioWaveHeight(x + dz * v.beam, z - dx * v.beam, seconds)

      v.body.position.set(x, (bow + stern + port + stbd) * 0.25, z)
      v.body.rotation.set(
        (stern - bow) / (v.length * 2) - v.trimPitchRad,
        yaw,
        (stbd - port) / (v.beam * 2) + v.heelRad,
        'YXZ',
      )

      if (v.wakeIndex >= 0) {
        wakePosDir[v.wakeIndex].set(x, z, dx, dz)
        wakeParams[v.wakeIndex].set(v.wakeLength, v.wakeWidth, v.wakeIntensity, kappa)
      }
    }

    if (mooredHulls && mooredTrims) {
      for (let i = 0; i < mooringSites.length; i++) {
        const m = mooringSites[i]
        const h = rioWaveHeight(m.x, m.z, seconds)
        const rock = Math.sin(seconds * 0.85 + m.phase) * 0.04
        const pitch = Math.cos(seconds * 0.68 + m.phase * 1.3) * 0.028
        const swing = Math.sin(seconds * 0.14 + m.phase) * 0.09
        dummy.position.set(m.x, h, m.z)
        dummy.rotation.set(pitch, m.yaw + swing, rock, 'YXZ')
        dummy.scale.setScalar(m.scale)
        dummy.updateMatrix()
        mooredHulls.setMatrixAt(i, dummy.matrix)
        mooredTrims.setMatrixAt(i, dummy.matrix)
      }
      mooredHulls.instanceMatrix.needsUpdate = true
      mooredTrims.instanceMatrix.needsUpdate = true
    }
  }

  return { group, wakePosDir, wakeParams, update }
}
