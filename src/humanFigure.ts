import * as THREE from 'three'

type Archetype = 'urban' | 'hiker'
type TopStyle = 'tee' | 'shirt' | 'overshirt' | 'shell' | 'dress'
type BottomStyle = 'trousers' | 'shorts' | 'skirt'
type SleeveStyle = 'short' | 'rolled' | 'long'
type HairStyle = 'short' | 'parted' | 'bob' | 'bun' | 'ponytail' | 'curly' | 'cap' | 'beanie'
type BagStyle = 'none' | 'tote' | 'crossbody' | 'daypack' | 'hikingPack'

export interface FigureSpec {
  archetype: Archetype
  seed: number
  height: number
  widthScale: number
  waistPinch: number
  hipRatio: number
  topStyle: TopStyle
  bottomStyle: BottomStyle
  sleeveStyle: SleeveStyle
  hairStyle: HairStyle
  bagStyle: BagStyle
  bagSide: 1 | -1
  phone: boolean
  stance: number
  skin: number
  hair: number
  hat: number
  top: number
  innerTop: number
  bottom: number
  shoe: number
  sole: number
  bag: number
}

export interface FigureRig {
  spec: FigureSpec
  hScale: number
  wScale: number
  pelvis: THREE.Bone
  torso: THREE.Bone
  neckHead: THREE.Bone
  lUpperArm: THREE.Bone
  lForearm: THREE.Bone
  rUpperArm: THREE.Bone
  rForearm: THREE.Bone
  lThigh: THREE.Bone
  lShin: THREE.Bone
  lFoot: THREE.Bone
  rThigh: THREE.Bone
  rShin: THREE.Bone
  rFoot: THREE.Bone
  bag: THREE.Bone
}

const BONES_PER_FIGURE = 14

// Canonical 1.72m adult landmarks (y = 0 at bottom of shoe sole)
const REF_HEIGHT = 1.72
const PELVIS_Y = 0.925
const HIP_Y = 0.905
const KNEE_Y = 0.485
const ANKLE_Y = 0.082
const THIGH_L = HIP_Y - KNEE_Y
const SHIN_L = KNEE_Y - ANKLE_Y
const TORSO_Y = 1.035
const SHOULDER_Y = 1.398
const ELBOW_Y = 1.122
const NECK_PIVOT_Y = 1.498
const HIP_X = 0.089
const SHOULDER_X = 0.184
const ELBOW_X = 0.198

const SKIN_TONES = [0xe8c4a8, 0xdcb191, 0xcfa07e, 0xbc8863, 0x9c6b49, 0x7a4e33, 0x593826]
const HAIR_TONES = [0x1e1b19, 0x2f251f, 0x493528, 0x684c36, 0x8c6d4b, 0xa88f68, 0x8a8782]
const URBAN_TOPS = [
  0xe4dfd5, 0xd8ccb8, 0x9eb0be, 0x4b6278, 0x2e3b4c, 0x5d6e5c, 0x8e9686,
  0xb57a5c, 0x8f4e45, 0xc7a76c, 0x4a4c52, 0x867c74, 0xb89693, 0x3b5c5b,
]
const INNER_TOPS = [0xeae6de, 0xdad4c8, 0x383e47, 0xc9d1d8]
const URBAN_BOTTOMS = [0x2d3a4b, 0x4d627a, 0x32353b, 0x272e3a, 0xa89b84, 0x7d7363, 0x4d5446, 0x594d47]
const HIKER_BOTTOMS = [0x333940, 0x434942, 0x3e3b36, 0x2f3a44]
const DRESS_COLORS = [0x32465a, 0x5c6f60, 0x9a5948, 0xc8baa5, 0x474950, 0x7c5a60]
const URBAN_SHOES: [number, number][] = [
  [0xdcd7cd, 0xc8c2b6], [0x35383e, 0xd4d0c7], [0x2c3a4c, 0xd7d2c8],
  [0x6b4730, 0x2a231e], [0x3a2d26, 0x231e1b], [0x595753, 0xd1cdc4],
]
const HIKER_BOOTS: [number, number][] = [
  [0x4b3b2f, 0x22201e], [0x3c3e42, 0x202124], [0x5e4633, 0x25201c],
]
const TOTE_COLORS = [0xd8cfbe, 0x354659, 0x4a5b4a, 0x8c5642, 0x615950]
const CROSSBODY_COLORS = [0x3a322c, 0x6b4a33, 0x2f363d, 0x525747]
const DAYPACK_COLORS = [0x2f353d, 0x3b4d5e, 0x4c5446, 0x6d4b3a]
const HIKER_PACKS = [0x29394b, 0x7d3d2c, 0x3c4d44, 0x45484e]
const HAT_COLORS = [0x2d3a4b, 0x4d5949, 0xd4cab7, 0x383a3f, 0x7a4235, 0x554b42]

export function hashInt(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}

function rand(seed: number, salt: number): number {
  return hashInt(Math.imul(seed + 17, 2654435761) ^ Math.imul(salt + 31, 2246822519)) / 4294967296
}

function hashSigned(n: number): number {
  return (hashInt(n) / 4294967296) * 2 - 1
}

function pick<T>(arr: readonly T[], r: number): T {
  return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))]
}

function hexLuminance(hex: number): number {
  const r = ((hex >> 16) & 255) / 255
  const g = ((hex >> 8) & 255) / 255
  const b = (hex & 255) / 255
  return 0.299 * r + 0.587 * g + 0.114 * b
}

export function resolveFigureSpec(
  seed: number,
  archetype: Archetype,
  topOverride?: number,
  forBystander = false,
): FigureSpec {
  const s = Math.floor(Math.abs(seed))
  const feminine = rand(s, 1) < 0.48
  const height = feminine
    ? 1.60 + rand(s, 2) * 0.14
    : 1.71 + rand(s, 2) * 0.15
  const widthScale = feminine
    ? 0.90 + rand(s, 3) * 0.11
    : 0.98 + rand(s, 3) * 0.13
  const waistPinch = feminine
    ? 0.80 + rand(s, 4) * 0.08
    : 0.90 + rand(s, 4) * 0.09
  const hipRatio = feminine ? 1.07 : 0.97

  const skin = pick(SKIN_TONES, rand(s, 5))
  const hairPool = rand(s, 6) < 0.12 ? 6 : Math.floor(rand(s, 7) * 6)
  const hair = HAIR_TONES[hairPool]
  const hat = pick(HAT_COLORS, rand(s, 8))

  // Sequential integer styles map evenly across all 8 standing stances
  const stance = forBystander ? ((s * 5 + Math.floor(s / 8) * 3) % 8) : 0
  const phone = forBystander && (stance === 2 || stance === 3)

  if (archetype === 'hiker') {
    const top = topOverride ?? pick([0xd34822, 0x21809b, 0xd6a035, 0x367563], rand(s, 9))
    const bottom = pick(HIKER_BOTTOMS, rand(s, 10))
    const [shoe, sole] = pick(HIKER_BOOTS, rand(s, 11))
    const bag = pick(HIKER_PACKS, rand(s, 12))
    const hikerHair: HairStyle = pick(
      feminine ? ['cap', 'ponytail', 'beanie', 'bob'] : ['cap', 'short', 'beanie', 'parted'],
      rand(s, 13),
    )
    return {
      archetype,
      seed: s,
      height,
      widthScale,
      waistPinch,
      hipRatio,
      topStyle: 'shell',
      bottomStyle: 'trousers',
      sleeveStyle: 'long',
      hairStyle: hikerHair,
      bagStyle: 'hikingPack',
      bagSide: rand(s, 14) < 0.5 ? 1 : -1,
      phone: false,
      stance,
      skin,
      hair,
      hat,
      top,
      innerTop: INNER_TOPS[0],
      bottom,
      shoe,
      sole,
      bag,
    }
  }

  // Summer NYC urban pedestrian / bystander
  const dressRoll = rand(s, 20)
  const isDress = feminine && dressRoll < 0.30 && topOverride === undefined
  const isSkirt = !isDress && feminine && dressRoll < 0.52
  const isShorts = !isDress && !isSkirt && rand(s, 21) < 0.28

  let topStyle: TopStyle
  let sleeveStyle: SleeveStyle
  if (isDress) {
    topStyle = 'dress'
    sleeveStyle = 'short'
  } else {
    const tr = rand(s, 22)
    if (tr < 0.38) {
      topStyle = 'tee'
      sleeveStyle = 'short'
    } else if (tr < 0.68) {
      topStyle = 'shirt'
      sleeveStyle = rand(s, 23) < 0.55 ? 'short' : 'rolled'
    } else {
      topStyle = 'overshirt'
      sleeveStyle = rand(s, 24) < 0.55 ? 'rolled' : 'long'
    }
  }
  const bottomStyle: BottomStyle = isDress || isSkirt ? 'skirt' : isShorts ? 'shorts' : 'trousers'

  const top = topOverride ?? (isDress
    ? pick(DRESS_COLORS, rand(s, 25))
    : URBAN_TOPS[(s * 5 + Math.floor(rand(s, 25) * URBAN_TOPS.length)) % URBAN_TOPS.length])
  const innerTop = hexLuminance(top) > 0.58 ? INNER_TOPS[2] : INNER_TOPS[s % 2]
  let bottom = isDress
    ? top
    : isSkirt
      ? pick(DRESS_COLORS, rand(s, 26))
      : pick(URBAN_BOTTOMS, rand(s, 26))
  // Prevent accidental flat monochrome unless intentional dress
  if (!isDress && top === bottom) {
    bottom = URBAN_BOTTOMS[(Math.floor(rand(s, 27) * URBAN_BOTTOMS.length) + 3) % URBAN_BOTTOMS.length]
  }

  const [shoe, sole] = pick(URBAN_SHOES, rand(s, 28))
  const hairChoices: readonly HairStyle[] = feminine
    ? ['bob', 'bun', 'ponytail', 'parted', 'curly', 'cap']
    : ['short', 'parted', 'curly', 'cap', 'short', 'parted']
  const hairStyle = pick(hairChoices, rand(s, 29))

  const bagRoll = rand(s, 30)
  const bagStyle: BagStyle = bagRoll < 0.28
    ? 'none'
    : bagRoll < 0.56
      ? 'tote'
      : bagRoll < 0.80
        ? 'crossbody'
        : 'daypack'
  const bagSide: 1 | -1 = rand(s, 31) < 0.5 ? 1 : -1
  const bag = bagStyle === 'tote'
    ? pick(TOTE_COLORS, rand(s, 32))
    : bagStyle === 'crossbody'
      ? pick(CROSSBODY_COLORS, rand(s, 32))
      : pick(DAYPACK_COLORS, rand(s, 32))

  return {
    archetype,
    seed: s,
    height,
    widthScale,
    waistPinch,
    hipRatio,
    topStyle,
    bottomStyle,
    sleeveStyle,
    hairStyle,
    bagStyle,
    bagSide,
    phone,
    stance,
    skin,
    hair,
    hat,
    top,
    innerTop,
    bottom,
    shoe,
    sole,
    bag,
  }
}

interface RingSpec {
  y: number
  cx: number
  cz: number
  rx: number
  rz: number
  color: number
  rough: number
  ao: number
  b0: number
  w0: number
  b1?: number
  w1?: number
  shape?: (ang: number, seg: number, rx: number, rz: number) => [number, number]
  segWeights?: (seg: number, x: number) => [number, number, number, number, number, number]
}

const tmpCol = new THREE.Color()

class SkinnedBuilder {
  readonly pos: number[] = []
  readonly col: number[] = []
  readonly rough: number[] = []
  readonly surface: number[] = []
  readonly skinIdx: number[] = []
  readonly skinWgt: number[] = []
  readonly idx: number[] = []

  pushVertex(
    x: number, y: number, z: number,
    hex: number, ao: number, roughness: number,
    b0: number, w0: number, b1 = 0, w1 = 0, b2 = 0, w2 = 0,
  ): number {
    const id = this.pos.length / 3
    this.pos.push(x, y, z)
    tmpCol.setHex(hex)
    const shade = Math.max(0.45, Math.min(1.12, ao))
    this.col.push(tmpCol.r * shade, tmpCol.g * shade, tmpCol.b * shade)
    this.rough.push(roughness)
    const sum = w0 + w1 + w2 || 1
    this.skinIdx.push(b0, b1, b2, 0)
    this.skinWgt.push(w0 / sum, w1 / sum, w2 / sum, 0)
    return id
  }

  /** Emit a ring of `segs` vertices around Y. seg=0 is +Z, advancing CCW toward +X. */
  emitRing(segs: number, r: RingSpec): number[] {
    const verts: number[] = []
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2
      let dx: number
      let dz: number
      if (r.shape) {
        [dx, dz] = r.shape(ang, s, r.rx, r.rz)
      } else {
        dx = Math.sin(ang) * r.rx
        dz = Math.cos(ang) * r.rz
      }
      const x = r.cx + dx
      const z = r.cz + dz
      let b0 = r.b0, w0 = r.w0, b1 = r.b1 ?? 0, w1 = r.w1 ?? 0, b2 = 0, w2 = 0
      if (r.segWeights) {
        [b0, w0, b1, w1, b2, w2] = r.segWeights(s, x)
      }
      verts.push(this.pushVertex(x, r.y, z, r.color, r.ao, r.rough, b0, w0, b1, w1, b2, w2))
    }
    return verts
  }

  connectRings(lo: number[], hi: number[], wrap = true): void {
    const n = lo.length
    const end = wrap ? n : n - 1
    for (let s = 0; s < end; s++) {
      const sn = (s + 1) % n
      this.idx.push(lo[s], lo[sn], hi[sn], lo[s], hi[sn], hi[s])
    }
  }

  capBottom(ring: number[], cx: number, y: number, cz: number, hex: number, ao: number, rough: number, b0: number, w0: number, b1 = 0, w1 = 0): void {
    const center = this.pushVertex(cx, y, cz, hex, ao, rough, b0, w0, b1, w1)
    const n = ring.length
    for (let s = 0; s < n; s++) {
      const sn = (s + 1) % n
      this.idx.push(center, ring[sn], ring[s])
    }
  }

  capTop(ring: number[], cx: number, y: number, cz: number, hex: number, ao: number, rough: number, b0: number, w0: number, b1 = 0, w1 = 0): void {
    const center = this.pushVertex(cx, y, cz, hex, ao, rough, b0, w0, b1, w1)
    const n = ring.length
    for (let s = 0; s < n; s++) {
      const sn = (s + 1) % n
      this.idx.push(center, ring[s], ring[sn])
    }
  }

  loft(segs: number, rings: RingSpec[], capLo = false, capHi = false): void {
    let prev: number[] | null = null
    for (const r of rings) {
      const cur = this.emitRing(segs, r)
      if (prev) this.connectRings(prev, cur)
      prev = cur
    }
    if (capLo && rings.length > 0) {
      const r0 = rings[0]
      const loRing = this.emitRing(segs, { ...r0, ao: r0.ao * 0.88 })
      this.capBottom(loRing, r0.cx, r0.y, r0.cz, r0.color, r0.ao * 0.82, r0.rough, r0.b0, r0.w0, r0.b1 ?? 0, r0.w1 ?? 0)
    }
    if (capHi && rings.length > 0) {
      const rh = rings[rings.length - 1]
      const hiRing = this.emitRing(segs, rh)
      this.capTop(hiRing, rh.cx, rh.y, rh.cz, rh.color, rh.ao * 1.02, rh.rough, rh.b0, rh.w0, rh.b1 ?? 0, rh.w1 ?? 0)
    }
  }

  /** Emit an open partial-angle jacket/overshirt shell wrapping from +gapAng around back to -gapAng. */
  loftOpenArc(segs: number, gapAng: number, rings: RingSpec[]): void {
    let prev: number[] | null = null
    const span = Math.PI * 2 - gapAng * 2
    for (const r of rings) {
      const cur: number[] = []
      for (let s = 0; s <= segs; s++) {
        const ang = gapAng + (s / segs) * span
        const [dx, dz] = r.shape
          ? r.shape(ang, s, r.rx, r.rz)
          : [Math.sin(ang) * r.rx, Math.cos(ang) * r.rz]
        const edgeAo = (s === 0 || s === segs) ? r.ao * 0.90 : r.ao
        cur.push(this.pushVertex(r.cx + dx, r.y, r.cz + dz, r.color, edgeAo, r.rough, r.b0, r.w0, r.b1 ?? 0, r.w1 ?? 0))
      }
      if (prev) this.connectRings(prev, cur, false)
      prev = cur
    }
  }

  addBox(
    cx: number, cy: number, cz: number,
    sx: number, sy: number, sz: number,
    hex: number, rough: number,
    b0: number, w0: number, b1 = 0, w1 = 0,
    tiltX = 0, tiltZ = 0, topTaper = 1,
  ): void {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5
    const ctX = Math.cos(tiltX), stX = Math.sin(tiltX)
    const ctZ = Math.cos(tiltZ), stZ = Math.sin(tiltZ)
    const xf = (lx: number, ly: number, lz: number): [number, number, number] => {
      const taper = ly > 0 ? topTaper : 1
      const tx = lx * taper
      const tz = lz * taper
      // Rotate around Z then X
      const rx = tx * ctZ - ly * stZ
      const ry0 = tx * stZ + ly * ctZ
      const ry = ry0 * ctX - tz * stX
      const rz = ry0 * stX + tz * ctX
      return [cx + rx, cy + ry, cz + rz]
    }
    // 6 faces with separate flat-shaded vertices + subtle vertical AO
    const faces: [number[], number[], number[], number[], number][] = [
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], 1.0],      // +Z
      [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], 0.92], // -Z
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], 0.94],     // +X
      [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], 0.94], // -X
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], 1.05],     // +Y
      [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], 0.74], // -Y
    ]
    for (const [p0, p1, p2, p3, faceAo] of faces) {
      const pts = [p0, p1, p2, p3]
      const ids = pts.map(([lx, ly, lz]) => {
        const [wx, wy, wz] = xf(lx, ly, lz)
        const vAo = faceAo * (ly > 0 ? 1.02 : 0.93)
        return this.pushVertex(wx, wy, wz, hex, vAo, rough, b0, w0, b1, w1)
      })
      this.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3])
    }
  }

  /** Emit a sculpted quad-strip strap hugging a sequence of center points with width & thickness. */
  addStrap(
    pts: [number, number, number][],
    halfW: number,
    thick: number,
    hex: number,
    rough: number,
    b0: number, w0: number, b1 = 0, w1 = 0,
  ): void {
    const n = pts.length
    if (n < 2) return
    const rings: number[][] = []
    for (let i = 0; i < n; i++) {
      const p = pts[i]
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(n - 1, i + 1)]
      let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2]
      const tl = Math.hypot(tx, ty, tz) || 1
      tx /= tl; ty /= tl; tz /= tl
      // Outward normal roughly away from spine center (0, y, 0), tilting slightly upward at collarbone
      let nx = p[0], ny = p[1] > 1.38 ? 0.5 : 0, nz = p[2]
      const nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      // Side vector = tangent x normal
      let sx = ty * nz - tz * ny
      let sy = tz * nx - tx * nz
      let sz = tx * ny - ty * nx
      const sl = Math.hypot(sx, sy, sz) || 1
      sx /= sl; sy /= sl; sz /= sl
      // Re-orthogonalize outward normal = side x tangent
      nx = sy * tz - sz * ty
      ny = sz * tx - sx * tz
      nz = sx * ty - sy * tx
      const ao = 0.88 + 0.08 * (p[1] / 1.5)
      const v0 = this.pushVertex(p[0] - sx * halfW, p[1] - sy * halfW, p[2] - sz * halfW, hex, ao * 0.88, rough, b0, w0, b1, w1)
      const v1 = this.pushVertex(p[0] - sx * halfW + nx * thick, p[1] - sy * halfW + ny * thick, p[2] - sz * halfW + nz * thick, hex, ao * 1.03, rough, b0, w0, b1, w1)
      const v2 = this.pushVertex(p[0] + sx * halfW + nx * thick, p[1] + sy * halfW + ny * thick, p[2] + sz * halfW + nz * thick, hex, ao * 1.03, rough, b0, w0, b1, w1)
      const v3 = this.pushVertex(p[0] + sx * halfW, p[1] + sy * halfW, p[2] + sz * halfW, hex, ao * 0.88, rough, b0, w0, b1, w1)
      rings.push([v0, v1, v2, v3])
    }
    for (let i = 0; i < n - 1; i++) {
      const a = rings[i], b = rings[i + 1]
      // 3 visible outward-facing walls (left side, outer face, right side); skip hidden body-facing back
      for (let k = 0; k < 3; k++) {
        this.idx.push(a[k], a[k + 1], b[k + 1], a[k], b[k + 1], b[k])
      }
    }
  }

  finger(from: THREE.Vector3, knuckle: THREE.Vector3, tip: THREE.Vector3, radius: number, skin: number, bone: number) {
    const axis = tip.clone().sub(from).normalize()
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    const offset = new THREE.Vector3()
    let previous: number[] = []
    for (const center of [from, knuckle, tip]) {
      const r = radius * (center === tip ? .68 : 1)
      const ring = []
      for (let i = 0; i < 5; i++) {
        const angle = 2 * Math.PI * i / 5
        offset.set(Math.sin(angle) * r, 0, Math.cos(angle) * r).applyQuaternion(rotation).add(center)
        ring.push(this.pushVertex(offset.x, offset.y, offset.z, skin, center === from ? .76 : .96, .66, bone, 1))
      }
      if (previous.length) this.connectRings(previous, ring)
      previous = ring
    }
    const end = offset.copy(tip).addScaledVector(axis, radius * .46)
    this.capTop(previous, end.x, end.y, end.z, skin, 1, .62, bone, 1)
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    geo.setAttribute('aRough', new THREE.Float32BufferAttribute(this.rough, 1))
    geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.surface, 4))
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIdx, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWgt, 4))
    geo.setIndex(this.idx)
    geo.computeVertexNormals()
    return geo
  }
}

function buildFigureMesh(mb: SkinnedBuilder, spec: FigureSpec, boneBase: number): void {
  const H = spec.height / REF_HEIGHT
  const W = spec.widthScale
  const wp = spec.waistPinch
  const hr = spec.hipRatio
  // Keep creases and features attached to the bind pose, not the moving
  // world-space mesh. The last component selects the finish in the shader.
  function finish(kind: number, width = W) {
    for (let i = mb.surface.length / 4; i < mb.pos.length / 3; i++) {
      mb.surface.push(mb.pos[3*i]/width,mb.pos[3*i+1]/H,mb.pos[3*i+2]/width,kind)
    }
  }

  const B_PELVIS = boneBase + 0
  const B_TORSO = boneBase + 1
  const B_HEAD = boneBase + 2
  const B_L_UARM = boneBase + 3
  const B_L_FARM = boneBase + 4
  const B_R_UARM = boneBase + 5
  const B_R_FARM = boneBase + 6
  const B_L_THIGH = boneBase + 7
  const B_L_SHIN = boneBase + 8
  const B_L_FOOT = boneBase + 9
  const B_R_THIGH = boneBase + 10
  const B_R_SHIN = boneBase + 11
  const B_R_FOOT = boneBase + 12
  const B_BAG = boneBase + 13

  const skinR = 0.62
  const hairR = 0.68
  const topR = spec.topStyle === 'shell' ? 0.56 : 0.85
  const botR = spec.archetype === 'hiker' ? 0.72 : 0.86
  const shoeR = spec.archetype === 'hiker' ? 0.66 : 0.48
  const bagR = spec.bagStyle === 'crossbody' ? 0.48 : 0.76

  const torsoShape = (chestFull: number, backHollow: number, glute: number) =>
    (ang: number, _seg: number, rx: number, rz: number): [number, number] => {
      const s = Math.sin(ang)
      const c = Math.cos(ang)
      // Gently squared shoulders/chest, flatter back with subtle spine dimple, natural glute curve
      const sq = 1 + 0.065 * Math.pow(Math.sin(2 * ang), 2)
      const x = s * rx * sq
      let z = c * rz * sq
      if (c > 0) z += chestFull * Math.pow(c, 1.5) * H
      if (c < 0) {
        const back = -c
        z -= glute * Math.pow(back, 1.8) * H
        z += backHollow * Math.pow(back, 4) * H
      }
      return [x, z]
    }

  const hipBaseY = 0.805 * H
  const isOpen = spec.topStyle === 'overshirt'
  const isShell = spec.topStyle === 'shell'
  const hemY = (isShell || isOpen ? 0.905 : 0.962) * H
  const pelvisColor = spec.topStyle === 'dress' ? spec.top : spec.bottom
  const baseTopColor = isOpen ? spec.innerTop : spec.top

  // Lower pelvis smoothly joining upper thighs
  mb.loft(10, [
    { y: hipBaseY, cx: 0, cz: -0.005 * H, rx: 0.146 * W * hr, rz: 0.095 * W, color: pelvisColor, rough: botR, ao: 0.76, b0: B_PELVIS, w0: 1, shape: torsoShape(0, 0.004, 0.012) },
    { y: 0.885 * H, cx: 0, cz: -0.006 * H, rx: 0.162 * W * hr, rz: 0.108 * W, color: pelvisColor, rough: botR, ao: 0.90, b0: B_PELVIS, w0: 0.95, b1: B_TORSO, w1: 0.05, shape: torsoShape(0, 0.005, 0.017) },
    { y: hemY + 0.012 * H, cx: 0, cz: -0.004 * H, rx: 0.151 * W * hr, rz: 0.102 * W, color: pelvisColor, rough: botR, ao: 0.78, b0: B_PELVIS, w0: 0.75, b1: B_TORSO, w1: 0.25, shape: torsoShape(0, 0.006, 0.010) },
  ], true, false)

  finish(1)
  const collarTopY = (isShell ? 1.505 : spec.topStyle === 'shirt' ? 1.482 : 1.470) * H
  mb.loft(10, [
    { y: hemY, cx: 0, cz: -0.004 * H, rx: 0.149 * W * hr, rz: 0.101 * W, color: baseTopColor, rough: topR, ao: 0.74, b0: B_PELVIS, w0: 0.78, b1: B_TORSO, w1: 0.22, shape: torsoShape(0, 0.004, 0) },
    { y: hemY + 0.012 * H, cx: 0, cz: -0.004 * H, rx: 0.161 * W * hr, rz: 0.111 * W, color: baseTopColor, rough: topR, ao: 0.92, b0: B_PELVIS, w0: 0.72, b1: B_TORSO, w1: 0.28, shape: torsoShape(0.004, 0.005, 0) },
    { y: 1.055 * H, cx: 0, cz: 0.002 * H, rx: 0.146 * W * wp, rz: 0.102 * W * wp, color: baseTopColor, rough: topR, ao: 0.95, b0: B_PELVIS, w0: 0.28, b1: B_TORSO, w1: 0.72, shape: torsoShape(0.008, 0.008, 0) },
    { y: 1.190 * H, cx: 0, cz: 0.004 * H, rx: 0.165 * W, rz: 0.112 * W, color: baseTopColor, rough: topR, ao: 0.98, b0: B_TORSO, w0: 1, shape: torsoShape(0.016, 0.007, 0) },
    { y: 1.325 * H, cx: 0, cz: 0.002 * H, rx: 0.176 * W, rz: 0.113 * W, color: baseTopColor, rough: topR, ao: 1.00, b0: B_TORSO, w0: 1, shape: torsoShape(0.020, 0.006, 0) },
    { y: 1.410 * H, cx: 0, cz: -0.002 * H, rx: 0.156 * W, rz: 0.088 * W, color: baseTopColor, rough: topR, ao: 1.02, b0: B_TORSO, w0: 0.96, b1: B_HEAD, w1: 0.04, shape: torsoShape(0.008, 0.003, 0) },
    { y: 1.456 * H, cx: 0, cz: 0.004 * H, rx: 0.084 * W, rz: 0.070 * W, color: baseTopColor, rough: topR, ao: 1.00, b0: B_TORSO, w0: 0.80, b1: B_HEAD, w1: 0.20 },
    { y: collarTopY, cx: 0, cz: 0.008 * H, rx: (isShell ? 0.066 : 0.061) * W, rz: (isShell ? 0.064 : 0.060) * W, color: baseTopColor, rough: topR, ao: 0.94, b0: B_TORSO, w0: 0.55, b1: B_HEAD, w1: 0.45 },
  ], false, false)

  finish(spec.topStyle === 'shirt' ? 2 : spec.topStyle === 'tee' && spec.seed%3 === 1 ? 3 : 1)
  if (isOpen) {
    const pad = 0.015 * W
    mb.loftOpenArc(10, 0.34, [
      { y: hemY - 0.015 * H, cx: 0, cz: -0.004 * H, rx: 0.163 * W * hr + pad, rz: 0.113 * W + pad, color: spec.top, rough: topR, ao: 0.88, b0: B_PELVIS, w0: 0.72, b1: B_TORSO, w1: 0.28, shape: torsoShape(0.005, 0.005, 0) },
      { y: 1.055 * H, cx: 0, cz: 0.002 * H, rx: 0.148 * W * wp + pad, rz: 0.104 * W * wp + pad, color: spec.top, rough: topR, ao: 0.94, b0: B_PELVIS, w0: 0.28, b1: B_TORSO, w1: 0.72, shape: torsoShape(0.009, 0.007, 0) },
      { y: 1.190 * H, cx: 0, cz: 0.004 * H, rx: 0.167 * W + pad, rz: 0.114 * W + pad, color: spec.top, rough: topR, ao: 0.98, b0: B_TORSO, w0: 1, shape: torsoShape(0.017, 0.006, 0) },
      { y: 1.325 * H, cx: 0, cz: 0.002 * H, rx: 0.178 * W + pad, rz: 0.115 * W + pad, color: spec.top, rough: topR, ao: 1.00, b0: B_TORSO, w0: 1, shape: torsoShape(0.021, 0.005, 0) },
      { y: 1.410 * H, cx: 0, cz: -0.002 * H, rx: 0.158 * W + pad * 0.85, rz: 0.091 * W + pad * 0.85, color: spec.top, rough: topR, ao: 1.02, b0: B_TORSO, w0: 0.96, b1: B_HEAD, w1: 0.04, shape: torsoShape(0.009, 0.003, 0) },
      { y: 1.462 * H, cx: 0, cz: 0.005 * H, rx: 0.086 * W + pad * 0.65, rz: 0.074 * W + pad * 0.65, color: spec.top, rough: topR, ao: 0.98, b0: B_TORSO, w0: 0.75, b1: B_HEAD, w1: 0.25 },
    ])
  } else if (isShell) {
    mb.addStrap([
      [0, hemY + 0.02 * H, 0.115 * W],
      [0, 1.06 * H, 0.112 * W * wp + 0.008 * H],
      [0, 1.20 * H, 0.116 * W + 0.018 * H],
      [0, 1.34 * H, 0.115 * W + 0.022 * H],
      [0, 1.46 * H, 0.076 * W],
    ], 0.007 * W, 0.005, 0x262a30, 0.65, B_TORSO, 1)
  }

  finish(1)
  const neckBaseY = (isShell ? 1.495 : 1.464) * H
  mb.loft(8, [
    { y: neckBaseY, cx: 0, cz: 0.008 * H, rx: 0.052 * W, rz: 0.054 * W, color: spec.skin, rough: skinR, ao: 0.80, b0: B_TORSO, w0: 0.55, b1: B_HEAD, w1: 0.45 },
    { y: 1.515 * H, cx: 0, cz: 0.011 * H, rx: 0.049 * W, rz: 0.051 * W, color: spec.skin, rough: skinR, ao: 0.88, b0: B_TORSO, w0: 0.18, b1: B_HEAD, w1: 0.82 },
    { y: 1.555 * H, cx: 0, cz: 0.009 * H, rx: 0.050 * W, rz: 0.054 * W, color: spec.skin, rough: skinR, ao: 0.78, b0: B_HEAD, w0: 1 },
  ], false, false)

  finish(0)
  if (spec.bottomStyle === 'skirt') {
    const skirtColor = spec.topStyle === 'dress' ? spec.top : spec.bottom
    const skirtTopY = (spec.topStyle === 'dress' ? 1.030 : 0.975) * H
    const skirtBotY = 0.405 * H
    const skirtWeights = (_seg: number, x: number): [number, number, number, number, number, number] => {
      // Smoothly follow left/right thigh swing without tearing down the midline
      if (x > 0.03 * W) return [B_PELVIS, 0.45, B_L_THIGH, 0.55, 0, 0]
      if (x < -0.03 * W) return [B_PELVIS, 0.45, B_R_THIGH, 0.55, 0, 0]
      return [B_PELVIS, 0.56, B_L_THIGH, 0.22, B_R_THIGH, 0.22]
    }
    mb.loft(10, [
      { y: skirtBotY, cx: 0, cz: -0.004 * H, rx: 0.212 * W * hr, rz: 0.176 * W, color: skirtColor, rough: botR, ao: 0.84, b0: B_PELVIS, w0: 1, segWeights: skirtWeights },
      { y: 0.560 * H, cx: 0, cz: -0.004 * H, rx: 0.194 * W * hr, rz: 0.155 * W, color: skirtColor, rough: botR, ao: 0.92, b0: B_PELVIS, w0: 1, segWeights: skirtWeights },
      { y: 0.735 * H, cx: 0, cz: -0.005 * H, rx: 0.180 * W * hr, rz: 0.135 * W, color: skirtColor, rough: botR, ao: 0.96, b0: B_PELVIS, w0: 1, segWeights: skirtWeights },
      { y: 0.885 * H, cx: 0, cz: -0.005 * H, rx: 0.168 * W * hr, rz: 0.118 * W, color: skirtColor, rough: botR, ao: 0.98, b0: B_PELVIS, w0: 0.92, b1: B_TORSO, w1: 0.08 },
      { y: skirtTopY, cx: 0, cz: 0, rx: 0.154 * W * wp, rz: 0.106 * W * wp, color: skirtColor, rough: botR, ao: 0.92, b0: B_PELVIS, w0: 0.55, b1: B_TORSO, w1: 0.45 },
    ], false, false)
  }

  finish(1)
  const HS = .5 * (H + W)
  const jaw = .86 + .22 * rand(spec.seed, 77)
  const nose = .75 + .32 * rand(spec.seed, 72)
  const profile = [
    // Height, forward centre, half width, half depth, nose projection, occlusion.
    [1.509, .058, .023, .021, 0, .66],
    [1.519, .046, .041, .041, 0, .83],
    [1.539, .023, .057, .068, 0, .91],
    [1.553, .016, .063, .078, 0, .95],
    [1.571, .010, .069, .085, .002, .97],
    [1.579, .008, .071, .087, .013, .98],
    [1.586, .007, .0725, .088, .018, .98],
    [1.612, .004, .075, .090, .011, .96],
    [1.631, .001, .077, .093, .003, .98],
    [1.671, -.003, .074, .095, 0, .96],
    [1.703, -.004, .054, .069, 0, .94],
    [1.716, -.005, .024, .032, 0, .90],
  ]
  mb.loft(24, profile.map(([y, cz, rx, rz, projection, ao]) => ({
    y: y*H, cx: 0, cz: cz*HS, rx: rx*HS, rz: rz*HS, color: spec.skin, rough: skinR, ao, b0: B_HEAD, w0: 1,
    shape(angle, _seg, w, d) {
      const c = Math.cos(angle), s = Math.sin(angle)
      const x = s * w * (y < 1.55 ? jaw : 1)
      const bridge = c > 0 ? nose * projection * Math.exp(-((s/.19)**2)) * HS : 0
      return [x, c*d + bridge]
    },
  })), true, true)

  finish(4+rand(spec.seed,71)*.95,HS)
  for (const sign of [-1,1]) {
    const ear = { cx: sign*.072*HS, cz:.004*HS, color:spec.skin, rough:skinR, b0:B_HEAD, w0:1 }
    mb.loft(6, [
      { ...ear, y:1.567*H, rx:.004*HS, rz:.006*HS, ao:.69 },
      { ...ear, y:1.596*H, rx:.012*HS, rz:.017*HS, ao:.89 },
      { ...ear, y:1.621*H, rx:.008*HS, rz:.013*HS, ao:.97 },
    ],true,true)
  }
  finish(0)
  buildHairAndHat(mb, spec, H, HS, B_HEAD, B_TORSO, hairR)
  finish(5,HS)

  // 5. ARMS + SLEEVES + BENT-ELBOW JOINTS + SCULPTED HANDS
  for (const side of [1, -1] as const) {
    const bU = side === 1 ? B_L_UARM : B_R_UARM
    const bF = side === 1 ? B_L_FARM : B_R_FARM
    const sx = side * SHOULDER_X * W
    const ex = side * ELBOW_X * W
    const wx = side * (ELBOW_X + 0.006) * W
    const topSleeveColor = spec.top
    const shortEnd = 1.245 * H
    const rolledEnd = 1.075 * H
    const longEnd = 0.905 * H
    const sleeveEnd = spec.sleeveStyle === 'short' ? shortEnd : spec.sleeveStyle === 'rolled' ? rolledEnd : longEnd

    // Upper sleeve segment (shoulder cap curving smoothly into torso deltoid -> sleeve cuff)
    const sleeveRings: RingSpec[] = [
      { y: sleeveEnd, cx: THREE.MathUtils.lerp(sx, ex, Math.min(1, (SHOULDER_Y * H - sleeveEnd) / ((SHOULDER_Y - ELBOW_Y) * H))), cz: -0.006 * H, rx: (spec.sleeveStyle === 'short' ? 0.056 : 0.044) * W, rz: (spec.sleeveStyle === 'short' ? 0.058 : 0.045) * W, color: topSleeveColor, rough: topR, ao: 0.86, b0: sleeveEnd > ELBOW_Y * H ? bU : bF, w0: sleeveEnd > ELBOW_Y * H ? 1 : 0.85, b1: sleeveEnd > ELBOW_Y * H ? 0 : bU, w1: sleeveEnd > ELBOW_Y * H ? 0 : 0.15 },
    ]
    if (spec.sleeveStyle === 'long') {
      sleeveRings.push(
        { y: 0.985 * H, cx: THREE.MathUtils.lerp(ex, wx, 0.55), cz: -0.004 * H, rx: 0.046 * W, rz: 0.047 * W, color: topSleeveColor, rough: topR, ao: 0.95, b0: bF, w0: 1 },
        { y: 1.095 * H, cx: ex, cz: -0.006 * H, rx: 0.050 * W, rz: 0.052 * W, color: topSleeveColor, rough: topR, ao: 0.96, b0: bU, w0: 0.22, b1: bF, w1: 0.78 },
        { y: ELBOW_Y * H, cx: ex, cz: -0.008 * H, rx: 0.052 * W, rz: 0.053 * W, color: topSleeveColor, rough: topR, ao: 0.96, b0: bU, w0: 0.50, b1: bF, w1: 0.50 },
        { y: 1.175 * H, cx: THREE.MathUtils.lerp(sx, ex, 0.86), cz: -0.008 * H, rx: 0.054 * W, rz: 0.056 * W, color: topSleeveColor, rough: topR, ao: 0.97, b0: bU, w0: 0.82, b1: bF, w1: 0.18 },
      )
    } else if (spec.sleeveStyle === 'rolled') {
      sleeveRings.push(
        { y: 1.105 * H, cx: ex, cz: -0.007 * H, rx: 0.051 * W, rz: 0.052 * W, color: topSleeveColor, rough: topR, ao: 0.96, b0: bU, w0: 0.28, b1: bF, w1: 0.72 },
        { y: ELBOW_Y * H, cx: ex, cz: -0.008 * H, rx: 0.052 * W, rz: 0.053 * W, color: topSleeveColor, rough: topR, ao: 0.96, b0: bU, w0: 0.52, b1: bF, w1: 0.48 },
        { y: 1.175 * H, cx: THREE.MathUtils.lerp(sx, ex, 0.86), cz: -0.008 * H, rx: 0.055 * W, rz: 0.057 * W, color: topSleeveColor, rough: topR, ao: 0.97, b0: bU, w0: 0.84, b1: bF, w1: 0.16 },
      )
    }
    sleeveRings.push(
      { y: 1.300 * H, cx: THREE.MathUtils.lerp(sx, ex, 0.36), cz: -0.007 * H, rx: 0.052 * W, rz: 0.054 * W, color: topSleeveColor, rough: topR, ao: 0.97, b0: bU, w0: 0.94, b1: B_TORSO, w1: 0.06 },
      { y: 1.368 * H, cx: sx - side * 0.012 * W, cz: -0.006 * H, rx: 0.053 * W, rz: 0.055 * W, color: topSleeveColor, rough: topR, ao: 1.00, b0: bU, w0: 0.65, b1: B_TORSO, w1: 0.35 },
      { y: 1.416 * H, cx: sx - side * 0.046 * W, cz: -0.004 * H, rx: 0.038 * W, rz: 0.046 * W, color: topSleeveColor, rough: topR, ao: 1.01, b0: bU, w0: 0.25, b1: B_TORSO, w1: 0.75 },
      { y: 1.43 * H, cx: side * .109 * W, cz: 0, rx: .019 * W, rz: .036 * W, color: topSleeveColor, rough: topR, ao: 1.01, b0: B_TORSO, w0: 1 },
    )
    mb.loft(9, sleeveRings, true, true)
    finish(1)

    const armSkinRings: RingSpec[] = []
    armSkinRings.push(
      { y: 0.795 * H, cx: wx, cz: 0.007 * H, rx: 0.012 * W, rz: 0.032 * W, color: spec.skin, rough: skinR, ao: 0.87, b0: bF, w0: 1 },
      { y: 0.824 * H, cx: wx, cz: 0.008 * H, rx: 0.020 * W, rz: 0.042 * W, color: spec.skin, rough: skinR, ao: 0.96, b0: bF, w0: 1 },
      { y: 0.855 * H, cx: wx, cz: 0.005 * H, rx: 0.023 * W, rz: 0.040 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bF, w0: 1 },
      { y: 0.892 * H, cx: wx, cz: -0.002 * H, rx: 0.028 * W, rz: 0.031 * W, color: spec.skin, rough: skinR, ao: 0.90, b0: bF, w0: 1 },
    )
    if (spec.sleeveStyle === 'long') {
      // Slight tuck into cuff
      armSkinRings.push(
        { y: longEnd + 0.014 * H, cx: wx, cz: -0.003 * H, rx: 0.030 * W, rz: 0.033 * W, color: spec.skin, rough: skinR, ao: 0.78, b0: bF, w0: 1 },
      )
    } else if (spec.sleeveStyle === 'rolled') {
      armSkinRings.push(
        { y: 0.990 * H, cx: THREE.MathUtils.lerp(ex, wx, 0.55), cz: -0.003 * H, rx: 0.037 * W, rz: 0.039 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bF, w0: 1 },
        { y: rolledEnd + 0.016 * H, cx: ex, cz: -0.006 * H, rx: 0.041 * W, rz: 0.042 * W, color: spec.skin, rough: skinR, ao: 0.78, b0: bF, w0: 0.86, b1: bU, w1: 0.14 },
      )
    } else {
      armSkinRings.push(
        { y: 0.995 * H, cx: THREE.MathUtils.lerp(ex, wx, 0.52), cz: -0.003 * H, rx: 0.038 * W, rz: 0.040 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bF, w0: 1 },
        { y: 1.098 * H, cx: ex, cz: -0.006 * H, rx: 0.041 * W, rz: 0.043 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bU, w0: 0.20, b1: bF, w1: 0.80 },
        { y: ELBOW_Y * H, cx: ex, cz: -0.008 * H, rx: 0.043 * W, rz: 0.044 * W, color: spec.skin, rough: skinR, ao: 0.98, b0: bU, w0: 0.50, b1: bF, w1: 0.50 },
        { y: 1.174 * H, cx: THREE.MathUtils.lerp(sx, ex, 0.86), cz: -0.007 * H, rx: 0.045 * W, rz: 0.047 * W, color: spec.skin, rough: skinR, ao: 0.98, b0: bU, w0: 0.82, b1: bF, w1: 0.18 },
        { y: shortEnd + 0.016 * H, cx: THREE.MathUtils.lerp(sx, ex, 0.60), cz: -0.007 * H, rx: 0.047 * W, rz: 0.049 * W, color: spec.skin, rough: skinR, ao: 0.78, b0: bU, w0: 1 },
      )
    }
    mb.loft(8, armSkinRings, true, false)
    const wrist = (x: number, y: number, z: number) => new THREE.Vector3(wx - side*x*W,y*H,z*W)
    const digit = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r: number) =>
      mb.finger(a,b,c,r*W,spec.skin,bF)
    if (side === -1 && spec.phone) {
      // The local frame of the phone keeps the display facing the owner
      // and the fingertips wrapped around the case as the arm moves.
      const angle = spec.stance === 3 ? 2.11 : 1.14
      const phone = (x: number, y: number, z: number) => new THREE.Vector3(x,y,z)
        .applyAxisAngle(new THREE.Vector3(1,0,0),angle).add(wrist(.049,.779,.021))
      const body = phone(0,0,0), screen = phone(0,0,-.006), lens = phone(-.021,.052,.007)
      mb.addBox(body.x,body.y,body.z,.074,.145,.011,0x1b2028,.24,bF,1,0,0,angle)
      mb.addBox(screen.x,screen.y,screen.z,.066,.126,.003,0x668694,.18,bF,1,0,0,angle)
      mb.addBox(lens.x,lens.y,lens.z,.019,.029,.005,0x090d13,.21,bF,1,0,0,angle)
      for (let i = 0; i < 4; i++) {
        const h = -.05 + i*.018
        digit(wrist(.002,.812,-.019+i*.017),phone(-.038,h,.014),phone(-.009+i*.004,h+.005,.013),.009)
      }
      digit(wrist(.006,.851,.025),phone(-.038,-.012,-.017),phone(-.012,.012,-.015),.012)
    } else {
      for (let i = 0; i < 4; i++) {
        const along = -.021 + i*.018
        const tip = .731 + (i-2)**2*.005
        digit(wrist(0,.814,along),wrist(.008,.77,along),wrist(.024,tip,along-.006),.009)
      }
      digit(wrist(.004,.854,.027),wrist(.017,.823,.048),wrist(.034,.796,.042),.012)
    }
    finish(0)
  }

  // 6. LEGS (trousers / shorts / bare lower legs under skirt) + SCULPTED SHOES
  for (const side of [1, -1] as const) {
    const bT = side === 1 ? B_L_THIGH : B_R_THIGH
    const bS = side === 1 ? B_L_SHIN : B_R_SHIN
    const bFt = side === 1 ? B_L_FOOT : B_R_FOOT
    const hx = side * HIP_X * W
    const fx = side * (HIP_X + 0.004) * W

    if (spec.bottomStyle === 'trousers') {
      mb.loft(7, [
        { y: 0.092 * H, cx: fx, cz: -0.004 * H, rx: 0.056 * W, rz: 0.058 * W, color: spec.bottom, rough: botR, ao: 0.84, b0: bS, w0: 0.92, b1: bFt, w1: 0.08 },
        { y: 0.250 * H, cx: fx, cz: -0.008 * H, rx: 0.063 * W, rz: 0.067 * W, color: spec.bottom, rough: botR, ao: 0.93, b0: bS, w0: 1 },
        { y: 0.448 * H, cx: hx, cz: -0.003 * H, rx: 0.066 * W, rz: 0.068 * W, color: spec.bottom, rough: botR, ao: 0.96, b0: bT, w0: 0.20, b1: bS, w1: 0.80 },
        { y: KNEE_Y * H, cx: hx, cz: 0.002 * H, rx: 0.068 * W, rz: 0.070 * W, color: spec.bottom, rough: botR, ao: 0.97, b0: bT, w0: 0.50, b1: bS, w1: 0.50 },
        { y: 0.525 * H, cx: hx, cz: 0.000 * H, rx: 0.071 * W, rz: 0.074 * W, color: spec.bottom, rough: botR, ao: 0.97, b0: bT, w0: 0.82, b1: bS, w1: 0.18 },
        { y: 0.720 * H, cx: hx, cz: -0.003 * H, rx: 0.078 * W * hr, rz: 0.084 * W, color: spec.bottom, rough: botR, ao: 0.95, b0: bT, w0: 0.96, b1: B_PELVIS, w1: 0.04 },
        { y: 0.880 * H, cx: hx - side * 0.010 * W, cz: -0.004 * H, rx: 0.082 * W * hr, rz: 0.092 * W, color: spec.bottom, rough: botR, ao: 0.90, b0: bT, w0: 0.55, b1: B_PELVIS, w1: 0.45 },
      ], true, false)
    } else {
      // Bare lower leg & sculpted calf (either under shorts or under midi skirt)
      const skinTopY = spec.bottomStyle === 'shorts' ? 0.560 * H : 0.475 * H
      if (spec.bottomStyle === 'shorts') {
        mb.loft(7, [
          { y: 0.542 * H, cx: hx, cz: -0.002 * H, rx: 0.076 * W, rz: 0.080 * W, color: spec.bottom, rough: botR, ao: 0.86, b0: bT, w0: 0.90, b1: bS, w1: 0.10 },
          { y: 0.715 * H, cx: hx, cz: -0.003 * H, rx: 0.081 * W * hr, rz: 0.087 * W, color: spec.bottom, rough: botR, ao: 0.95, b0: bT, w0: 0.95, b1: B_PELVIS, w1: 0.05 },
          { y: 0.880 * H, cx: hx - side * 0.010 * W, cz: -0.004 * H, rx: 0.084 * W * hr, rz: 0.094 * W, color: spec.bottom, rough: botR, ao: 0.90, b0: bT, w0: 0.55, b1: B_PELVIS, w1: 0.45 },
        ], true, false)
      }
      // Subtle low sock + sculpted bare ankle/calf/knee
      const legRings: RingSpec[] = [
        { y: 0.082 * H, cx: fx, cz: -0.004 * H, rx: 0.039 * W, rz: 0.043 * W, color: 0xdad5cc, rough: 0.86, ao: 0.86, b0: bS, w0: 0.80, b1: bFt, w1: 0.20 },
        { y: 0.118 * H, cx: fx, cz: -0.004 * H, rx: 0.039 * W, rz: 0.043 * W, color: 0xdad5cc, rough: 0.86, ao: 0.92, b0: bS, w0: 1 },
        { y: 0.120 * H, cx: fx, cz: -0.004 * H, rx: 0.037 * W, rz: 0.041 * W, color: spec.skin, rough: skinR, ao: 0.88, b0: bS, w0: 1 },
        { y: 0.305 * H, cx: fx, cz: -0.011 * H, rx: 0.052 * W, rz: 0.057 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bS, w0: 1 },
        { y: 0.448 * H, cx: hx, cz: -0.002 * H, rx: 0.051 * W, rz: 0.054 * W, color: spec.skin, rough: skinR, ao: 0.97, b0: bT, w0: 0.22, b1: bS, w1: 0.78 },
      ]
      if (spec.bottomStyle === 'shorts') {
        legRings.push(
          { y: KNEE_Y * H, cx: hx, cz: 0.003 * H, rx: 0.054 * W, rz: 0.057 * W, color: spec.skin, rough: skinR, ao: 0.98, b0: bT, w0: 0.50, b1: bS, w1: 0.50 },
          { y: skinTopY, cx: hx, cz: 0.000 * H, rx: 0.062 * W, rz: 0.065 * W, color: spec.skin, rough: skinR, ao: 0.78, b0: bT, w0: 0.90, b1: bS, w1: 0.10 },
        )
      } else {
        legRings.push(
          { y: skinTopY, cx: hx, cz: 0.002 * H, rx: 0.054 * W, rz: 0.057 * W, color: spec.skin, rough: skinR, ao: 0.74, b0: bT, w0: 0.50, b1: bS, w1: 0.50 },
        )
      }
      mb.loft(7, legRings, false, false)
    }

    finish(spec.bottomStyle === 'trousers' ? 1 : 0)
    buildShoe(mb, fx, H, W, spec.shoe, spec.sole, shoeR, spec.archetype === 'hiker', bFt, bS)
    finish(0)
  }

  buildBag(mb, spec, H, W, B_PELVIS, B_TORSO, B_BAG, bagR)
  finish(1)
}

function buildHairAndHat(
  mb: SkinnedBuilder,
  spec: FigureSpec,
  H: number,
  HS: number,
  bHead: number,
  bTorso: number,
  hairR: number,
): void {
  const hc = spec.hair
  const hatC = spec.hat

  if (spec.hairStyle === 'cap') {
    // Tucked nape/side hair beneath cap
    mb.loft(8, [
      { y: 1.568 * H, cx: 0, cz: -0.022 * H, rx: 0.075 * HS, rz: 0.076 * HS, color: hc, rough: hairR, ao: 0.80, b0: bHead, w0: 1 },
      { y: 1.638 * H, cx: 0, cz: -0.014 * H, rx: 0.080 * HS, rz: 0.086 * HS, color: hc, rough: hairR, ao: 0.86, b0: bHead, w0: 1 },
    ], false, false)
    mb.loft(14, [
      { y: 1.638 * H, cx: 0, cz: -0.002 * H, rx: 0.086 * HS, rz: 0.109 * HS, color: hatC, rough: 0.85, ao: 0.90, b0: bHead, w0: 1 },
      { y: 1.682 * H, cx: 0, cz: -0.004 * H, rx: 0.085 * HS, rz: 0.104 * HS, color: hatC, rough: 0.85, ao: 0.98, b0: bHead, w0: 1 },
      { y: 1.720 * H, cx: 0, cz: -0.005 * H, rx: 0.052 * HS, rz: 0.065 * HS, color: hatC, rough: 0.85, ao: 1.04, b0: bHead, w0: 1 },
    ], false, true)
    // Sleek narrower curved forward visor bill
    mb.addBox(0, 1.638 * H, 0.112 * HS, 0.116 * HS, 0.010 * HS, 0.068 * HS, hatC, 0.85, bHead, 1, 0, 0, 0.16, 0, 0.80)
    return
  }

  if (spec.hairStyle === 'beanie') {
    // Hair at nape
    mb.loft(8, [
      { y: 1.568 * H, cx: 0, cz: -0.022 * H, rx: 0.074 * HS, rz: 0.075 * HS, color: hc, rough: hairR, ao: 0.80, b0: bHead, w0: 1 },
      { y: 1.635 * H, cx: 0, cz: -0.014 * H, rx: 0.079 * HS, rz: 0.084 * HS, color: hc, rough: hairR, ao: 0.85, b0: bHead, w0: 1 },
    ], false, false)
    // Folded-cuff alpine knit beanie
    mb.loft(10, [
      { y: 1.628 * H, cx: 0, cz: -0.005 * H, rx: 0.088 * HS, rz: 0.104 * HS, color: hatC, rough: 0.90, ao: 0.88, b0: bHead, w0: 1 },
      { y: 1.662 * H, cx: 0, cz: -0.006 * H, rx: 0.089 * HS, rz: 0.105 * HS, color: hatC, rough: 0.90, ao: 0.95, b0: bHead, w0: 1 },
      { y: 1.665 * H, cx: 0, cz: -0.007 * H, rx: 0.082 * HS, rz: 0.098 * HS, color: hatC, rough: 0.90, ao: 0.94, b0: bHead, w0: 1 },
      { y: 1.716 * H, cx: 0, cz: -0.010 * H, rx: 0.068 * HS, rz: 0.080 * HS, color: hatC, rough: 0.90, ao: 1.00, b0: bHead, w0: 1 },
      { y: 1.752 * H, cx: 0, cz: -0.013 * H, rx: 0.036 * HS, rz: 0.044 * HS, color: hatC, rough: 0.90, ao: 1.04, b0: bHead, w0: 1 },
    ], false, true)
    return
  }

  const hairRing = (frontClear: number, sideFull: number, backDrop: number) =>
    (ang: number, _seg: number, rx: number, rz: number): [number, number] => {
      const s = Math.sin(ang)
      const c = Math.cos(ang)
      const x = s * rx * (1 + sideFull * (1 - Math.abs(c)))
      let z = c * rz
      if (c > 0) z -= frontClear * Math.pow(c, 1.4) * HS
      if (c < 0) z -= backDrop * Math.pow(-c, 1.2) * HS
      return [x, z]
    }

  if (spec.hairStyle === 'bob') {
    // Chin-length sculpted bob framing sides & back, open at face
    mb.loft(10, [
      { y: 1.522 * H, cx: 0, cz: -0.024 * H, rx: 0.085 * HS, rz: 0.084 * HS, color: hc, rough: hairR, ao: 0.80, b0: bHead, w0: 0.88, b1: bTorso, w1: 0.12, shape: hairRing(0.056, 0.05, 0.010) },
      { y: 1.592 * H, cx: 0, cz: -0.016 * H, rx: 0.088 * HS, rz: 0.094 * HS, color: hc, rough: hairR, ao: 0.92, b0: bHead, w0: 1, shape: hairRing(0.044, 0.04, 0.010) },
      { y: 1.658 * H, cx: 0, cz: -0.007 * H, rx: 0.084 * HS, rz: 0.099 * HS, color: hc, rough: hairR, ao: 0.99, b0: bHead, w0: 1, shape: hairRing(0.016, 0.03, 0.008) },
      { y: 1.708 * H, cx: 0, cz: -0.005 * H, rx: 0.062 * HS, rz: 0.077 * HS, color: hc, rough: hairR, ao: 1.03, b0: bHead, w0: 1 },
      { y: 1.730 * H, cx: 0, cz: -0.005 * H, rx: 0.028 * HS, rz: 0.038 * HS, color: hc, rough: hairR, ao: 1.05, b0: bHead, w0: 1 },
    ], false, true)
    return
  }

  const curly = spec.hairStyle === 'curly'
  const parted = spec.hairStyle === 'parted'
  const extraTop = curly ? 0.016 : parted ? 0.008 : 0.003
  const extraSide = curly ? 0.013 : parted ? 0.005 : 0.001

  const hairStart = mb.pos.length
  mb.loft(22, [
    { y: 1.553 * H, cx: 0, cz: -0.035 * H, rx: .052 * HS, rz: .042 * HS, color: hc, rough: hairR, ao: .64, b0: bHead, w0: 1 },
    { y: 1.578 * H, cx: 0, cz: -0.022 * H, rx: (0.073 + extraSide * 0.5) * HS, rz: (0.075 + extraSide * 0.4) * HS, color: hc, rough: hairR, ao: 0.80, b0: bHead, w0: 1, shape: hairRing(0.048, 0, 0.004) },
    { y: 1.632 * H, cx: 0, cz: -0.011 * H, rx: (0.079 + extraSide) * HS, rz: (0.094 + extraSide * 0.6) * HS, color: hc, rough: hairR, ao: 0.92, b0: bHead, w0: 1, shape: hairRing(0.020, 0.02, 0.006) },
    { y: 1.682 * H, cx: 0, cz: -0.005 * H, rx: (0.078 + extraSide) * HS, rz: (0.096 + extraSide * 0.7) * HS, color: hc, rough: hairR, ao: 0.99, b0: bHead, w0: 1, shape: hairRing(0.006, 0.02, 0.006) },
    { y: (1.720 + extraTop) * H, cx: 0, cz: -0.005 * H, rx: (0.050 + extraSide * 0.6) * HS, rz: (0.064 + extraSide * 0.6) * HS, color: hc, rough: hairR, ao: 1.04, b0: bHead, w0: 1 },
    { y: (1.732 + extraTop) * H, cx: -.006 * HS, cz: -.003 * H, rx: .018 * HS, rz: .022 * HS, color: hc, rough: hairR, ao: 1, b0: bHead, w0: 1 },
  ], false, true)
  for (let i = hairStart; i < mb.pos.length; i += 3) {
    const side = mb.pos[i]/(.09*HS), lift = mb.pos[i+1]/H - 1.66
    const tuft = Math.sin(side*12 + mb.pos[i+2]*79 + spec.seed)
    mb.pos[i+1] += tuft * (curly ? .005 : .0015) + (parted ? side*.009 : 0)
    if (lift > 0) mb.pos[i] += lift * (parted ? .15 : .04) + (curly ? tuft*.004 : 0)
  }

  if (spec.hairStyle === 'bun') {
    mb.loft(8, [
      { y: 1.635 * H, cx: 0, cz: -0.108 * HS, rx: 0.030 * HS, rz: 0.030 * HS, color: hc, rough: hairR, ao: 0.86, b0: bHead, w0: 1 },
      { y: 1.668 * H, cx: 0, cz: -0.118 * HS, rx: 0.048 * HS, rz: 0.046 * HS, color: hc, rough: hairR, ao: 0.98, b0: bHead, w0: 1 },
      { y: 1.702 * H, cx: 0, cz: -0.110 * HS, rx: 0.032 * HS, rz: 0.030 * HS, color: hc, rough: hairR, ao: 1.03, b0: bHead, w0: 1 },
    ], true, true)
  } else if (spec.hairStyle === 'ponytail') {
    mb.loft(7, [
      { y: 1.468 * H, cx: 0, cz: -0.125 * HS, rx: 0.024 * HS, rz: 0.024 * HS, color: hc, rough: hairR, ao: 0.86, b0: bHead, w0: 0.65, b1: bTorso, w1: 0.35 },
      { y: 1.545 * H, cx: 0, cz: -0.138 * HS, rx: 0.042 * HS, rz: 0.042 * HS, color: hc, rough: hairR, ao: 0.95, b0: bHead, w0: 0.85, b1: bTorso, w1: 0.15 },
      { y: 1.620 * H, cx: 0, cz: -0.130 * HS, rx: 0.040 * HS, rz: 0.042 * HS, color: hc, rough: hairR, ao: 0.99, b0: bHead, w0: 1 },
      { y: 1.652 * H, cx: 0, cz: -0.098 * HS, rx: 0.026 * HS, rz: 0.026 * HS, color: hc, rough: hairR, ao: 0.92, b0: bHead, w0: 1 },
    ], true, true)
  }
}

function buildShoe(
  mb: SkinnedBuilder,
  fx: number,
  H: number,
  W: number,
  upperColor: number,
  soleColor: number,
  shoeR: number,
  isBoot: boolean,
  bFoot: number,
  bShin: number,
): void {
  const shoeProfile = (widthScale: number, toeExtend: number, heelBack: number) =>
    (ang: number, _seg: number, rx: number, rz: number): [number, number] => {
      const s = Math.sin(ang)
      const c = Math.cos(ang)
      // Narrower heel, slightly broader rounded toe box
      const wMod = c > 0 ? 1.0 + 0.14 * c : 0.84
      const x = s * rx * widthScale * wMod
      const z = c > 0 ? c * (rz + toeExtend * H) : c * (rz * 0.72 + heelBack * H)
      return [x, z]
    }
  const soleH = (isBoot ? 0.028 : 0.022) * H
  const collarY = (isBoot ? 0.102 : 0.084) * H

  // Contrasting sole strictly grounded at y = 0.000
  mb.loft(12, [
    { y: 0.000, cx: fx, cz: 0.042 * H, rx: 0.048 * W, rz: 0.112 * H, color: soleColor, rough: 0.82, ao: 0.74, b0: bFoot, w0: 1, shape: shoeProfile(1.0, 0.028, 0.014) },
    { y: soleH, cx: fx, cz: 0.042 * H, rx: 0.050 * W, rz: 0.114 * H, color: soleColor, rough: 0.82, ao: 0.94, b0: bFoot, w0: 1, shape: shoeProfile(1.0, 0.028, 0.014) },
  ], true, false)

  // Sculpted upper vamp + rounded toe cap + ankle collar
  mb.loft(12, [
    { y: soleH, cx: fx, cz: 0.040 * H, rx: 0.047 * W, rz: 0.109 * H, color: upperColor, rough: shoeR, ao: 0.92, b0: bFoot, w0: 1, shape: shoeProfile(0.98, 0.024, 0.010) },
    { y: 0.052 * H, cx: fx, cz: 0.026 * H, rx: 0.045 * W, rz: 0.088 * H, color: upperColor, rough: shoeR, ao: 1.00, b0: bFoot, w0: 1, shape: shoeProfile(0.94, 0.012, 0.006) },
    { y: collarY, cx: fx, cz: -0.004 * H, rx: 0.044 * W, rz: 0.050 * H, color: upperColor, rough: shoeR, ao: 0.94, b0: bFoot, w0: 0.65, b1: bShin, w1: 0.35 },
  ], false, true)
}

function buildBag(
  mb: SkinnedBuilder,
  spec: FigureSpec,
  H: number,
  W: number,
  bPelvis: number,
  bTorso: number,
  bBag: number,
  bagR: number,
): void {
  if (spec.bagStyle === 'none') return

  const sqShape = (ang: number, _seg: number, rx: number, rz: number): [number, number] => {
    const s = Math.sin(ang)
    const c = Math.cos(ang)
    const sq = 1 + 0.11 * Math.pow(Math.sin(2 * ang), 2)
    return [s * rx * sq, c * rz * sq]
  }
  const openPad = spec.topStyle === 'overshirt' ? 0.015 * W : 0

  if (spec.bagStyle === 'hikingPack' || spec.bagStyle === 'daypack') {
    const hike = spec.bagStyle === 'hikingPack'
    const pw = (hike ? 0.145 : 0.128) * W
    const pd = (hike ? 0.085 : 0.064) * W
    const pz = -0.112 * W - pd * 0.92 - openPad
    const yLo = (hike ? 1.03 : 1.06) * H
    const yHi = (hike ? 1.44 : 1.39) * H
    // Softly rounded lofted backpack hugging the curve of the upper back
    mb.loft(10, [
      { y: yLo, cx: 0, cz: pz + 0.016 * W, rx: pw * 0.82, rz: pd * 0.72, color: spec.bag, rough: bagR, ao: 0.78, b0: bTorso, w0: 1, shape: sqShape },
      { y: THREE.MathUtils.lerp(yLo, yHi, 0.25), cx: 0, cz: pz, rx: pw, rz: pd, color: spec.bag, rough: bagR, ao: 0.92, b0: bTorso, w0: 1, shape: sqShape },
      { y: THREE.MathUtils.lerp(yLo, yHi, 0.76), cx: 0, cz: pz - 0.005 * W, rx: pw * 0.94, rz: pd * 0.94, color: spec.bag, rough: bagR, ao: 1.00, b0: bTorso, w0: 1, shape: sqShape },
      { y: yHi, cx: 0, cz: pz + 0.014 * W, rx: pw * 0.70, rz: pd * 0.65, color: spec.bag, rough: bagR, ao: 1.04, b0: bTorso, w0: 1, shape: sqShape },
    ], true, true)

    const pocket = { cx: 0, cz: pz - .86*pd, color: spec.bag, rough: bagR, b0: bTorso, w0: 1, shape: sqShape }
    mb.loft(8, [
      { ...pocket, y: yLo+.024*H, rx: pw*.68, rz: .019*W, ao: .64 },
      { ...pocket, y: yLo+.066*H, rx: pw*.79, rz: .037*W, ao: .94 },
      { ...pocket, y: yLo+.146*H, rx: pw*.76, rz: .033*W, ao: 1.04 },
      { ...pocket, y: yLo+.155*H, rx: pw*.74, rz: .03*W, ao: .51 },
    ],true,true)
    mb.addBox(.055*W,yLo+.14*H,pz-.86*pd-.032*W,.011,.034,.006,0xa6a196,.4,bTorso,1)
    const strapColor = hike ? 0x262a30 : spec.bag
    for (const side of [1, -1] as const) {
      const sx = side * 0.112 * W
      mb.addStrap([
        [sx * .66, 1.328 * H, pz],
        [sx * .83, 1.39 * H, -0.102 * W - openPad],
        [sx, 1.438 * H, -0.002 * W],
        [sx * 0.95, 1.35 * H, 0.098 * W + openPad],
        [sx * 0.98, 1.21 * H, 0.096 * W + openPad],
        [side * 0.146 * W + side * openPad, 1.10 * H, 0.056 * W + openPad],
        [side * 0.138 * W + side * openPad, 1.075 * H, -0.088 * W - openPad],
        [sx * .72, 1.10 * H, pz],
      ], 0.016 * W, 0.008, strapColor, 0.84, bTorso, 1)
    }
    return
  }

  if (spec.bagStyle === 'crossbody') {
    const s = spec.bagSide
    const strapColor = spec.bag
    // Front diagonal strap riding snugly on chest ellipse
    mb.addStrap([
      [s * 0.106 * W, 1.418 * H, -0.004 * W],
      [s * 0.072 * W, 1.340 * H, 0.118 * W + 0.014 * H + openPad],
      [s * 0.010 * W, 1.245 * H, 0.124 * W + 0.014 * H + openPad],
      [-s * 0.068 * W, 1.140 * H, 0.110 * W + 0.009 * H + openPad],
      [-s * 0.134 * W, 1.035 * H, 0.078 * W + openPad],
      [-s * 0.168 * W - s * openPad, 0.945 * H, 0.010 * W],
    ], 0.014 * W, 0.007, strapColor, 0.72, bTorso, 0.85, bPelvis, 0.15)
    mb.addStrap([
      [s * 0.106 * W, 1.418 * H, -0.004 * W],
      [s * 0.064 * W, 1.300 * H, -0.114 * W - openPad],
      [-s * 0.055 * W, 1.150 * H, -0.112 * W - openPad],
      [-s * 0.165 * W - s * openPad, 0.955 * H, -0.036 * W],
    ], 0.014 * W, 0.007, strapColor, 0.72, bTorso, 0.85, bPelvis, 0.15)
    const bx = -s * 0.186 * W - s * openPad
    mb.loft(6, [
      { y: 0.795 * H, cx: bx, cz: -0.018 * H, rx: 0.030 * W, rz: 0.095 * H, color: spec.bag, rough: bagR, ao: 0.82, b0: bPelvis, w0: 0.72, b1: bTorso, w1: 0.28, shape: sqShape },
      { y: 0.885 * H, cx: bx, cz: -0.018 * H, rx: 0.035 * W, rz: 0.105 * H, color: spec.bag, rough: bagR, ao: 0.96, b0: bPelvis, w0: 0.70, b1: bTorso, w1: 0.30, shape: sqShape },
      { y: 0.968 * H, cx: bx + s * 0.004 * W, cz: -0.018 * H, rx: 0.026 * W, rz: 0.098 * H, color: spec.bag, rough: bagR, ao: 1.00, b0: bPelvis, w0: 0.65, b1: bTorso, w1: 0.35, shape: sqShape },
    ], true, true)
    return
  }

  if (spec.bagStyle === 'tote') {
    const s = spec.bagSide
    const bx = s * (0.205 * W + openPad)
    mb.addStrap([
      [s * 0.140 * W, 1.404 * H, 0.014 * H],
      [s * 0.198 * W, 1.240 * H, 0.044 * H],
      [bx, 1.025 * H, 0.052 * H],
    ], 0.010 * W, 0.006, spec.bag, 0.85, bBag, 1)
    mb.addStrap([
      [s * 0.140 * W, 1.404 * H, -0.018 * H],
      [s * 0.198 * W, 1.240 * H, -0.048 * H],
      [bx, 1.025 * H, -0.056 * H],
    ], 0.010 * W, 0.006, spec.bag, 0.85, bBag, 1)
    mb.loft(6, [
      { y: 0.720 * H, cx: bx + s * 0.008 * W, cz: -0.004 * H, rx: 0.036 * W, rz: 0.125 * H, color: spec.bag, rough: 0.87, ao: 0.82, b0: bBag, w0: 1, shape: sqShape },
      { y: 0.870 * H, cx: bx + s * 0.005 * W, cz: -0.004 * H, rx: 0.038 * W, rz: 0.138 * H, color: spec.bag, rough: 0.87, ao: 0.96, b0: bBag, w0: 1, shape: sqShape },
      { y: 1.025 * H, cx: bx, cz: -0.004 * H, rx: 0.024 * W, rz: 0.132 * H, color: spec.bag, rough: 0.87, ao: 0.98, b0: bBag, w0: 1, shape: sqShape },
    ], true, true)
  }
}

const tailoring = `
  vec3 p = vSurface.xyz;
  float kind = vSurface.w;
  if (kind >= 4. && kind < 5. && p.z>.037) {
    float style = fract(kind);
    float nose = abs(p.x);
    vec2 socket = vec2(nose-.031,(p.y-1.612)-.008*(style-.5));
    float cheek = exp(-length((socket+vec2(-.009,.024))*vec2(32.,47.)));
    float brow = length(vec2(socket.x,(socket.y-.014+9.*socket.x*socket.x)*4.4));
    float lid = length(vec2(socket.x,(socket.y+10.*socket.x*socket.x)*3.35));
    float shade = exp(-length(socket*vec2(40.,59.)));
    float lipY = p.y-1.553-4.*p.x*p.x;
    float lips = length(vec2(p.x,lipY*4.6));
    float nostrils = length(vec2(nose-.007,(p.y-1.58)*1.7));
    float jaw = 1.-smoothstep(1.511,1.556,p.y-.55*nose);
    vec3 tint = diffuseColor.rgb;
    tint *= 1.-.53*shade-.22*jaw;
    tint *= vec3(1.05,1.,.94)+vec3(.20,-.07,-.08)*cheek;
    tint *= .62+.38*smoothstep(.002,.008,nostrils);
    tint = mix(tint,tint*vec3(.74,.39,.37),1.-smoothstep(.012,.025,lips));
    tint *= .61+.39*smoothstep(.0006,.002,abs(lipY)+pow(nose/.023,4.)*.0015);
    tint *= .50+.50*smoothstep(.009,.019,brow);
    if (style < .32) {
      vec2 lens = abs(socket*vec2(.88,1.29));
      float edge = length(max(vec2(0.),lens-.012));
      float strap = 1.-smoothstep(.001,.003,abs(socket.y-.008));
      vec3 glass = mix(vec3(.009,.014,.021),vec3(.064,.083,.085),smoothstep(.002,.012,socket.y));
      tint = mix(tint,glass,max(strap,1.-smoothstep(.009,.011,edge)));
    } else {
      float phase = fract(peopleTime*(.17+.072*style)+style*7.);
      float openEye = smoothstep(.003,.024,abs(phase-.5));
      vec3 sclera = mix(vec3(.28,.24,.21),vec3(.47,.44,.42),style);
      vec3 eye = mix(vec3(.016,.013,.012),sclera,smoothstep(.004,.006,length(socket)));
      float sparkle = 1.-smoothstep(.0005,.0015,length(socket-vec2(-.001,.001)));
      tint = mix(tint,tint*.22,1.-smoothstep(.008,.016,lid));
      tint = mix(tint,eye+.28*sparkle,openEye*(1.-smoothstep(.007,.012,lid)));
    }
    diffuseColor.rgb = mix(diffuseColor.rgb,tint,smoothstep(.037,.065,p.z));
  } else if (kind >= 5.) {
    float strand = atan(p.x,p.z+.0001)*42.+1.87*sin(54.*p.y+19.*p.x);
    float curl = sin(103.*p.y+1.38*sin(115.*p.z+2.*sin(86.*p.x)));
    diffuseColor.rgb *= .82+.105*sin(strand+curl)+.06*sin(2.*strand)+.045*curl;
  } else if (kind > .5 && kind < 4.) {
    float crease = 80.*p.x+27.*p.z+4.*sin(14.*p.y+16.*p.x);
    float stretch = sin(104.*p.y + 2.5*sin(p.x*22.) + p.z*12.);
    float waist = 1.-smoothstep(.04,.18,abs(p.y-1.022));
    float folds = .38+.26*sin(27.*p.z)+.18*sin(17.*p.x);
    diffuseColor.rgb *= 1.+.069*sin(crease)+.035*sin(2.44*crease)+.17*stretch*waist*folds;
    if (abs(kind-2.) < .1 && p.z > .075) {
      float button = length(vec2(p.x,mod(p.y+.014,.076)-.038));
      diffuseColor.rgb *= .81+.19*smoothstep(.001,.003,abs(abs(p.x)-.009));
      diffuseColor.rgb += .19*(1.-smoothstep(.002,.005,button));
    } else if (abs(kind-3.) < .1) {
      float band = abs(mod(p.y+.02,.049)-.0245);
      float fw = min(.02,fwidth(p.y))+.001;
      diffuseColor.rgb *= .73+.27*smoothstep(.003-fw,.003+fw,band);
    }
  }`

function createFigureMaterial(clock: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.0,
  })
  mat.customProgramCacheKey = () => 'fernweh-human-v2'
  mat.onBeforeCompile = shader => {
    shader.uniforms.peopleTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough;\nattribute vec4 aSurface;\nvarying vec4 vSurface;\nvarying float vRough;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough;\nvSurface = aSurface;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float peopleTime;\nvarying vec4 vSurface;\nvarying float vRough;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tailoring}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vRough, 0.16, 0.96);')
  }
  return mat
}

export function buildFigureBatch(specs: FigureSpec[]): {
  mesh: THREE.SkinnedMesh
  rigs: FigureRig[]
  clock: THREE.IUniform<number>
} {
  const builder = new SkinnedBuilder()
  const allBones: THREE.Bone[] = []
  const rigs: FigureRig[] = []
  const rootBones: THREE.Bone[] = []

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    const H = spec.height / REF_HEIGHT
    const W = spec.widthScale
    const boneBase = i * BONES_PER_FIGURE

    buildFigureMesh(builder, spec, boneBase)

    const mkBone = (x: number, y: number, z: number, parent?: THREE.Bone): THREE.Bone => {
      const b = new THREE.Bone()
      b.position.set(x, y, z)
      if (parent) parent.add(b)
      allBones.push(b)
      return b
    }

    const pelvis = mkBone(0, PELVIS_Y * H, 0)
    pelvis.rotation.order = 'YXZ'
    rootBones.push(pelvis)

    const torso = mkBone(0, (TORSO_Y - PELVIS_Y) * H, 0, pelvis)
    torso.rotation.order = 'YXZ'

    const neckHead = mkBone(0, (NECK_PIVOT_Y - TORSO_Y) * H, 0.008 * H, torso)
    neckHead.rotation.order = 'YXZ'

    const lUpperArm = mkBone(SHOULDER_X * W, (SHOULDER_Y - TORSO_Y) * H, -0.007 * H, torso)
    lUpperArm.rotation.order = 'ZXY'
    const lForearm = mkBone((ELBOW_X - SHOULDER_X) * W, (ELBOW_Y - SHOULDER_Y) * H, 0, lUpperArm)
    lForearm.rotation.order = 'XYZ'

    const rUpperArm = mkBone(-SHOULDER_X * W, (SHOULDER_Y - TORSO_Y) * H, -0.007 * H, torso)
    rUpperArm.rotation.order = 'ZXY'
    const rForearm = mkBone(-(ELBOW_X - SHOULDER_X) * W, (ELBOW_Y - SHOULDER_Y) * H, 0, rUpperArm)
    rForearm.rotation.order = 'XYZ'

    const lThigh = mkBone(HIP_X * W, (HIP_Y - PELVIS_Y) * H, 0, pelvis)
    lThigh.rotation.order = 'YXZ'
    const lShin = mkBone(0, -THIGH_L * H, 0, lThigh)
    const lFoot = mkBone(0, -SHIN_L * H, 0, lShin)

    const rThigh = mkBone(-HIP_X * W, (HIP_Y - PELVIS_Y) * H, 0, pelvis)
    rThigh.rotation.order = 'YXZ'
    const rShin = mkBone(0, -THIGH_L * H, 0, rThigh)
    const rFoot = mkBone(0, -SHIN_L * H, 0, rShin)

    const bag = mkBone(spec.bagSide * 0.145 * W, (SHOULDER_Y - TORSO_Y) * H, -0.005 * H, torso)
    bag.rotation.order = 'YXZ'

    rigs.push({
      spec,
      hScale: H,
      wScale: W,
      pelvis,
      torso,
      neckHead,
      lUpperArm,
      lForearm,
      rUpperArm,
      rForearm,
      lThigh,
      lShin,
      lFoot,
      rThigh,
      rShin,
      rFoot,
      bag,
    })
  }

  const geo = builder.toGeometry()
  const clock = { value: Number.NaN }
  const mat = createFigureMaterial(clock)
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.castShadow = false
  mesh.receiveShadow = false

  for (const rb of rootBones) mesh.add(rb)
  mesh.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(allBones))

  return { mesh, rigs, clock }
}

/** Smooth held-gaze curve: looks at a target for a few seconds, then glides calmly to a new target. */
function gazeAngle(time: number, seed: number, periodBase = 5.4): number {
  const period = periodBase + (hashInt(seed * 13 + 7) % 9) * 0.45
  const u = time / period + (hashInt(seed * 29 + 3) % 1000) * 0.017
  const i = Math.floor(u)
  const f = u - i
  const blend = THREE.MathUtils.smoothstep(f, 0.72, 1.0)
  const a = hashSigned(i * 31 + seed * 97)
  const b = hashSigned((i + 1) * 31 + seed * 97)
  return THREE.MathUtils.lerp(a, b, blend)
}

/** Lowest Y of a shoe's heel/toe sole relative to pelvis center for exact ground pinning. */
function legSoleOffsetY(thighX: number, kneeX: number, footWorldPitch: number, H: number): number {
  // Thigh hangs down along -Y; rotation.x = -forwardAngle; knee flexion is +kneeX
  const hipToAnkleY = (HIP_Y - PELVIS_Y) * H
    - THIGH_L * H * Math.cos(thighX)
    - SHIN_L * H * Math.cos(thighX + kneeX)
  // Extents of the sole in buildShoe, relative to the ankle pivot.
  const cp = Math.cos(footWorldPitch)
  const sp = Math.sin(footWorldPitch)
  const soleY = -ANKLE_Y * H * cp
  const heelY = soleY + .05264 * H * sp
  const toeY = soleY - .182 * H * sp
  return hipToAnkleY + Math.min(heelY, toeY)
}

/** Ground-pinned natural walk cycle blending smoothly into standing rest at speed = 0. */
export function applyWalkPose(
  rig: FigureRig,
  x: number,
  y: number,
  z: number,
  yaw: number,
  phase: number,
  speed: number,
  slope: number,
  time: number,
): void {
  const { hScale: H, spec } = rig
  const stride = Math.max(0, Math.min(1, speed))
  const rest = 1 - stride
  const s = spec.seed

  // Asymmetric natural leg kinematics per side
  const solveLeg = (p: number): [number, number, number] => {
    const cyc = ((p % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    // Stance roughly 0 .. 1.08*PI, swing 1.08*PI .. 2*PI
    const sSin = Math.sin(cyc)
    const sCos = Math.cos(cyc)
    const swingMask = THREE.MathUtils.smoothstep(cyc, Math.PI * 0.88, Math.PI * 1.25)
      * (1 - THREE.MathUtils.smoothstep(cyc, Math.PI * 1.78, Math.PI * 2.0))
    const loadMask = Math.exp(-Math.pow((cyc - 0.38) / 0.34, 2))
    const pushMask = Math.exp(-Math.pow((cyc - Math.PI * 0.96) / 0.36, 2))
    const heelMask = Math.exp(-Math.pow(Math.min(cyc, Math.PI * 2 - cyc) / 0.32, 2))

    // Positive forward swing = negative X rotation
    const forward = (0.33 * sCos + 0.08 * swingMask) * stride
    const thighX = -forward
    const kneeFlex = (0.07 + 0.14 * loadMask + 0.24 * pushMask + (0.76 + Math.max(0, slope) * 0.45) * swingMask) * stride
    // Foot world pitch: heel-strike lifts toe (-), flat mid-stance (0), push-off lifts heel (+)
    const footWorld = (-0.17 * heelMask + 0.30 * pushMask + 0.12 * swingMask) * stride
    // Slight splay in rest contrapposto
    return [thighX, kneeFlex, footWorld - (thighX + kneeFlex) + 0.02 * sSin * stride]
  }

  // Right leg at phase, left leg offset by PI
  const [rThighW, rKneeW, rAnkleW] = solveLeg(phase)
  const [lThighW, lKneeW, lAnkleW] = solveLeg(phase + Math.PI)

  // Standing contrapposto blend when pausing at path junctions
  const rThigh = rThighW + (-0.06) * rest
  const rKnee = rKneeW + 0.10 * rest
  const rFoot = rAnkleW + (-(rThigh + rKnee) - rAnkleW) * rest
  const lThigh = lThighW + 0.03 * rest
  const lKnee = lKneeW + 0.03 * rest
  const lFoot = lAnkleW + (-(lThigh + lKnee) - lAnkleW) * rest

  rig.lThigh.rotation.set(lThigh, 0.05 * rest, 0.02)
  rig.lShin.rotation.set(lKnee, 0, 0)
  rig.lFoot.rotation.set(lFoot, 0, 0)
  rig.rThigh.rotation.set(rThigh, -0.08 * rest, -0.02)
  rig.rShin.rotation.set(rKnee, 0, 0)
  rig.rFoot.rotation.set(rFoot, 0, 0)

  // Exact ground contact pinning: lowest shoe sole touches y === 0.000
  const lFootWorld = lThigh + lKnee + lFoot
  const rFootWorld = rThigh + rKnee + rFoot
  const lowestOffset = Math.min(
    legSoleOffsetY(lThigh, lKnee, lFootWorld, H),
    legSoleOffsetY(rThigh, rKnee, rFootWorld, H),
  )

  // Lateral weight shift over stance foot + subtle pelvic obliquity & twist
  const stanceShift = -Math.sin(phase) * 0.020 * stride + 0.018 * rest
  const pelvisYaw = Math.cos(phase) * 0.058 * stride
  const pelvisRoll = -Math.sin(phase) * 0.034 * stride - 0.024 * rest

  const sx = Math.cos(yaw) * stanceShift
  const sz = -Math.sin(yaw) * stanceShift
  rig.pelvis.position.set(x + sx, y - lowestOffset, z + sz)
  rig.pelvis.rotation.set(0.02 * stride, yaw + pelvisYaw, pelvisRoll, 'YXZ')

  // Counter-rotating torso + natural forward walk / uphill lean + calm breathing
  const breath = Math.sin(time * 1.45 + s * 1.9) * 0.010
  const hikeLean = spec.archetype === 'hiker' ? 0.045 : 0.020
  const slopeLean = Math.max(-0.08, Math.min(0.16, slope * 0.42))
  const torsoPitch = (hikeLean + 0.035 * stride + slopeLean) + breath
  const torsoYaw = -Math.cos(phase) * 0.095 * stride + 0.05 * rest
  const torsoRoll = -pelvisRoll * 0.65
  rig.torso.rotation.set(torsoPitch, torsoYaw, torsoRoll, 'YXZ')

  // At phase zero the right hip is forward, so the left arm swings forward.
  const armBase = 0.34 * stride
  const lDamp = spec.bagStyle === 'tote' && spec.bagSide === 1 ? 0.42 : 1.0
  const rDamp = spec.bagStyle === 'tote' && spec.bagSide === -1 ? 0.42 : 1.0
  const lSwing = -Math.cos(phase) * armBase * lDamp
  const rSwing = Math.cos(phase) * armBase * rDamp
  const lForwardAmt = Math.max(0, -lSwing)
  const rForwardAmt = Math.max(0, -rSwing)

  const lToteClear = spec.bagStyle === 'tote' && spec.bagSide === 1 ? 0.10 : 0.055
  const rToteClear = spec.bagStyle === 'tote' && spec.bagSide === -1 ? 0.10 : 0.055
  rig.lUpperArm.rotation.set(lSwing + 0.03 * rest, -0.10, lToteClear, 'ZXY')
  rig.lForearm.rotation.set(-(0.20 + 0.38 * lForwardAmt + 0.06 * rest), 0, 0, 'XYZ')
  rig.rUpperArm.rotation.set(rSwing + 0.04 * rest, 0.10, -rToteClear, 'ZXY')
  rig.rForearm.rotation.set(-(0.20 + 0.38 * rForwardAmt + 0.08 * rest), 0, 0, 'XYZ')

  // Stabilized head with natural unhurried glances
  const lookYaw = gazeAngle(time, s, 6.2) * (0.24 + 0.16 * rest)
  const lookPitch = -torsoPitch * 0.78 + gazeAngle(time + 3.1, s + 41, 7.8) * 0.055
  rig.neckHead.rotation.set(lookPitch, -torsoYaw * 0.55 + lookYaw, -torsoRoll * 0.4, 'YXZ')

  // Gravity-aligned swinging tote bag
  rig.bag.rotation.set(
    -torsoPitch + Math.sin(phase - 0.5) * 0.08 * stride,
    0,
    -torsoRoll - spec.bagSide * 0.03,
    'YXZ',
  )
}

/** Ground-pinned expressive standing bystander pose with smooth deterministic idle life. */
export function applyStandPose(
  rig: FigureRig,
  x: number,
  y: number,
  z: number,
  yaw: number,
  time: number,
): void {
  const { hScale: H, spec } = rig
  const s = spec.seed
  const breath = Math.sin(time * (1.25 + (s % 5) * 0.08) + s * 2.13)
  const slowShift = Math.sin(time * (0.42 + (s % 7) * 0.045) + s * 1.41)
  const lookY = gazeAngle(time, s, 5.2)
  const lookP = gazeAngle(time + 4.7, s + 53, 7.1)

  // Weight-bearing side alternates deterministically by seed
  const wSide = (s & 1) ? 1 : -1
  const shift = (0.022 * wSide) + slowShift * 0.008

  // Base contrapposto legs (one straight supporting leg, one softly relaxed)
  const lThigh = wSide === 1 ? 0.02 : -0.085
  const lKnee = wSide === 1 ? 0.02 : 0.135
  const rThigh = wSide === -1 ? 0.02 : -0.085
  const rKnee = wSide === -1 ? 0.02 : 0.135
  const lFoot = -(lThigh + lKnee)
  const rFoot = -(rThigh + rKnee)

  rig.lThigh.rotation.set(lThigh, 0.08, 0.028)
  rig.lShin.rotation.set(lKnee, 0, 0)
  rig.lFoot.rotation.set(lFoot, 0, 0)
  rig.rThigh.rotation.set(rThigh, -0.08, -0.028)
  rig.rShin.rotation.set(rKnee, 0, 0)
  rig.rFoot.rotation.set(rFoot, 0, 0)

  const lowestOffset = Math.min(
    legSoleOffsetY(lThigh, lKnee, 0, H),
    legSoleOffsetY(rThigh, rKnee, 0, H),
  )

  const pelvisRoll = -wSide * 0.026 - slowShift * 0.007
  const sx = Math.cos(yaw) * shift
  const sz = -Math.sin(yaw) * shift
  rig.pelvis.position.set(x + sx, y - lowestOffset, z + sz)
  rig.pelvis.rotation.set(0, yaw + wSide * 0.04, pelvisRoll, 'YXZ')

  // Default relaxed standing upper body
  let torsoPitch = 0.018 + breath * 0.011
  let torsoYaw = -wSide * 0.06 + lookY * 0.07
  let torsoRoll = -pelvisRoll * 0.72
  let headYaw = lookY * 0.34
  let headPitch = lookP * 0.085 - torsoPitch * 0.55
  let headRoll = lookY * 0.04

  // Upper arms use 'ZXY': Z = shoulder abduction, X = shoulder flexion, Y = humerus internal rotation
  const lClear = spec.bagStyle === 'tote' && spec.bagSide === 1 ? 0.11 : 0.065
  const rClear = spec.bagStyle === 'tote' && spec.bagSide === -1 ? 0.11 : 0.065
  let lUx = 0.03, lUy = -0.14, lUz = lClear, lFx = -0.22
  let rUx = 0.04, rUy = 0.14, rUz = -rClear, rFx = -0.26

  switch (spec.stance) {
    case 1: {
      // Casual hand on right hip (elbow angled out, wrist resting neatly on hip crest)
      rUz = -0.42; rUx = 0.18; rUy = 0.78
      rFx = -1.42
      lUz = lClear + 0.02; lUx = 0.04; lUy = -0.14; lFx = -0.20
      torsoYaw += 0.08
      break
    }
    case 2: {
      // Checking smartphone held naturally centered in front of lower chest
      const glanceUp = THREE.MathUtils.smoothstep(lookP, 0.35, 0.85)
      rUz = -0.10; rUx = -0.28 + breath * 0.015; rUy = 0.52; rFx = -1.26
      lUz = 0.09; lUx = -0.14; lUy = -0.42; lFx = -0.90
      torsoPitch += 0.04 * (1 - glanceUp)
      headPitch = 0.30 * (1 - glanceUp) - 0.04 * glanceUp
      headYaw = lookY * (0.08 + 0.24 * glanceUp)
      break
    }
    case 3: {
      // Tourist framing a skyline / river photo straight ahead (+Z) at eye/chin height
      const pan = Math.sin(time * 0.36 + s * 1.7) * 0.06
      const framing = THREE.MathUtils.smoothstep(Math.cos(time*.285+s*.73),-.24,.48)
      rUz = -.06
      rUx = -.35 - 1.01*framing
      rUy = .43 - .24*framing
      rFx = -1.35 + .43*framing
      lUz = lClear; lUx = 0.04; lUy = -0.14; lFx = -0.24
      torsoPitch = -0.012 + breath * 0.008
      torsoYaw = pan
      headPitch = .23 - .28*framing + lookP*.035
      headYaw = pan * 0.8 + lookY * 0.07
      break
    }
    case 4: {
      // Arms naturally folded across lower chest (stacked slightly in X so forearms never clip)
      lUz = 0.10; lUx = -0.26; lUy = -0.96; lFx = -1.46
      rUz = -0.11; rUx = -0.34; rUy = 0.96; rFx = -1.42
      torsoPitch = 0.006 + breath * 0.010
      break
    }
    case 5: {
      // Conversational stance: one arm relaxed, one gently raised with subtle speaking cadence
      const gesture = THREE.MathUtils.smoothstep(Math.sin(time * 0.62 + s * 2.3), -0.1, 0.9)
      const beat = Math.sin(time * 2.2 + s * 1.3) * 0.07 * gesture
      rUz = -0.14; rUx = -0.14 - 0.16 * gesture; rUy = 0.44; rFx = -0.58 - 0.48 * gesture + beat
      lUz = lClear + 0.02; lUx = 0.03; lUy = -0.18; lFx = -0.28
      torsoYaw += 0.10
      headPitch += Math.sin(time * 1.8 + s) * 0.03 * gesture
      break
    }
    case 6: {
      // Relaxed lookout stance: gentle forward lean, hands resting softly low in front
      torsoPitch = 0.068 + breath * 0.010
      lUz = 0.08; lUx = -0.14; lUy = -0.54; lFx = -0.62
      rUz = -0.08; rUx = -0.16; rUy = 0.54; rFx = -0.64
      headPitch = -0.04 + lookP * 0.07
      headYaw = lookY * 0.40
      break
    }
    case 7: {
      // Commuter waiting: hand resting casually on shoulder strap or tucked near pocket
      if (spec.bagStyle !== 'none') {
        if (spec.bagSide === 1) {
          lUz = 0.14; lUx = 0.18; lUy = -0.42; lFx = -2.64
        } else {
          rUz = -0.14; rUx = 0.18; rUy = 0.42; rFx = -2.64
        }
      } else {
        lUz = 0.20; lUx = 0.10; lUy = -0.56; lFx = -0.78
      }
      break
    }
    default:
      break
  }

  rig.torso.rotation.set(torsoPitch, torsoYaw, torsoRoll, 'YXZ')
  rig.neckHead.rotation.set(headPitch, headYaw, headRoll, 'YXZ')
  rig.lUpperArm.rotation.set(lUx, lUy, lUz, 'ZXY')
  rig.lForearm.rotation.set(lFx, 0, 0, 'XYZ')
  rig.rUpperArm.rotation.set(rUx, rUy, rUz, 'ZXY')
  rig.rForearm.rotation.set(rFx, 0, 0, 'XYZ')
  rig.bag.rotation.set(-torsoPitch + slowShift * 0.02, 0, -torsoRoll - spec.bagSide * 0.02, 'YXZ')
}
