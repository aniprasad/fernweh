import * as THREE from 'three'
import { rioLower, rioUpper } from './lift'
import { overlapsStation } from './rioWalk'
import type { RioLight } from './rioLight'

const TAU = Math.PI * 2
const GOLDEN = 2.399963229728653

// Atlantic forest crown palette, in display space.
const SPECIES_COLOR: ReadonlyArray<readonly [number, number, number]> = [
  [.157, .245, .148], [.217, .290, .146], [.119, .199, .146], [.222, .286, .202],
  [.418, .369, .162], [.351, .246, .259], [.170, .273, .129],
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

/**
 * Procedural 512x512 2x2 broadleaf tropical foliage cluster atlas (zero external assets).
 *   R: leaf luminance & interior crown AO
 *   G, B: curved outward cluster normal (XZ packed 0..1)
 *   A: crisp scalloped broadleaf cluster silhouette alpha
 * Uses 8-pass zero-bleed dilation so mipmaps stay rich emerald without pale fringes.
 */
function createBroadleafAtlas(): THREE.DataTexture {
  const size = 512
  const tile = 256
  const data = new Uint8Array(size * size * 4)
  const rng = makeRng(441927)
  const lum = new Float32Array(tile * tile)
  const nxb = new Float32Array(tile * tile)
  const nzb = new Float32Array(tile * tile)
  const alp = new Float32Array(tile * tile)
  const valid = new Uint8Array(tile * tile)
  const tL = new Float32Array(tile * tile)
  const tX = new Float32Array(tile * tile)
  const tZ = new Float32Array(tile * tile)
  const tV = new Uint8Array(tile * tile)

  const paintLeafCluster = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    ang: number,
    baseL: number,
    nx0: number,
    nz0: number,
    op: number,
  ) => {
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const rad = Math.max(rx, ry) + 2
    const x0 = Math.max(1, Math.floor(cx - rad))
    const x1 = Math.min(tile - 2, Math.ceil(cx + rad))
    const y0 = Math.max(1, Math.floor(cy - rad))
    const y1 = Math.min(tile - 2, Math.ceil(cy + rad))
    const salt = (rng() * 65535) | 0

    for (let py = y0; py <= y1; py++) {
      const dy = py - cy
      const row = py * tile
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx
        const lx = (dx * ca + dy * sa) / rx
        const ly = (-dx * sa + dy * ca) / ry
        const r2 = lx * lx + ly * ly
        if (r2 >= 1.0) continue
        const ih = Math.imul(px * 374761393 + py * 668265263 + salt, 1274126177)
        const grain = 0.67 + ((ih ^ (ih >>> 13)) & 255) * (0.66 / 255)
        const edge = Math.pow(1.0 - r2, 0.42)
        const a = Math.min(1.0, edge * 1.45 * op)
        if (a <= 0.02) continue

        // Dome-like micro-normal across each leaf rosette
        const cnx = Math.max(-1, Math.min(1, nx0 + lx * 0.55))
        const cnz = Math.max(-1, Math.min(1, nz0 + ly * 0.55))
        const leafL = Math.max(0.18, Math.min(0.95, baseL * (0.76 + 0.30 * (1.0 - r2 * 0.65)) * grain))

        const i = row + px
        const da = alp[i]
        const oa = a + da * (1.0 - a)
        const inv = 1.0 / Math.max(oa, 1e-5)
        const keep = da * (1.0 - a)
        lum[i] = (leafL * a + lum[i] * keep) * inv
        nxb[i] = (cnx * a + nxb[i] * keep) * inv
        nzb[i] = (cnz * a + nzb[i] * keep) * inv
        alp[i] = oa
      }
    }
  }

  for (let v = 0; v < 4; v++) {
    lum.fill(0)
    nxb.fill(0)
    nzb.fill(0)
    alp.fill(0)
    valid.fill(0)
    const mid = tile * 0.5

    if (v < 3) {
      // Broadleaf tropical cauliflower rosette clusters (3 distinct variants)
      // 1. Dark shadowed inner core leaves
      for (let k = 0; k < 42; k++) {
        const a = k * GOLDEN + rng() * 0.5
        const r = Math.sqrt((k + 0.5) / 42) * 76
        const px = mid + Math.cos(a) * r
        const py = mid + Math.sin(a) * r
        paintLeafCluster(
          px,
          py,
          17 + rng() * 14,
          13 + rng() * 10,
          a + (rng() - 0.5) * 1.1,
          0.32 + 0.14 * (r / 80),
          (px - mid) / 115,
          (py - mid) / 115,
          0.92,
        )
      }
      // 2. Mid-layer billowing foliage puffs
      const nSub = 8 + v
      for (let s = 0; s < nSub; s++) {
        const sa = (s / nSub) * TAU + rng() * 0.45
        const sr = 30 + rng() * 44
        const sx = mid + Math.cos(sa) * sr
        const sy = mid + Math.sin(sa) * sr
        for (let k = 0; k < 14; k++) {
          const la = k * GOLDEN + rng() * 0.6
          const lr = Math.sqrt((k + 0.3) / 14) * 32
          const px = sx + Math.cos(la) * lr
          const py = sy + Math.sin(la) * lr
          const radOut = Math.hypot(px - mid, py - mid) / 108
          if (radOut > 0.96) continue
          paintLeafCluster(
            px,
            py,
            12 + rng() * 10,
            8.5 + rng() * 7.5,
            la + (rng() - 0.5) * 0.9,
            0.46 + 0.34 * Math.pow(radOut, 0.7) * (0.7 + 0.3 * rng()),
            (px - mid) / 96,
            (py - mid) / 96,
            0.94,
          )
        }
      }
      // Sunlit tips, with fine branches extending beyond the main rosettes.
      for (let k = 0; k < 56; k++) {
        const a = k * GOLDEN + rng() * 0.4
        const r = Math.sqrt((k + 0.5) / 56) * 86
        const px = mid + Math.cos(a) * r
        const py = mid + Math.sin(a) * r
        paintLeafCluster(
          px,
          py,
          8.5 + rng() * 7.5,
          5.5 + rng() * 5.0,
          a + (rng() - 0.5) * 0.7,
          0.56 + 0.34 * (1.0 - (r / 105) * 0.45) * (0.75 + 0.25 * rng()),
          (px - mid) / 88,
          (py - mid) / 88,
          0.90,
        )
      }
      for (let j = 0; j < 182; j++) {
        const angle = j * GOLDEN + rng()*.74
        const radial = Math.sqrt(rng()) * (95 + 21*rng() + 9*Math.sin(5*angle + v))
        const px = Math.cos(angle)*radial, py = Math.sin(angle)*radial
        const light = .28 + .47*rng()
        for (let k = 0; k < 25; k++) {
          const a = rng()*TAU, r = 18*rng()
          paintLeafCluster(mid+px+Math.cos(a)*r, mid+py+Math.sin(a)*r,
            1.7+3.2*rng(), 1.1+2.3*rng(), a, light+.22*rng(),
            px/135+.46*Math.cos(a), py/135+.46*Math.sin(a), .82)
        }
      }
    } else {
      // Variant 3: Coastal palm frond rosette (radiating feathery coconut palm fronds)
      const nFronds = 11
      for (let f = 0; f < nFronds; f++) {
        const a0 = (f / nFronds) * TAU + (rng() - 0.5) * 0.22
        const fLen = 78 + rng() * 34
        const curve = (rng() - 0.5) * 0.35
        for (let s = 0; s < 14; s++) {
          const u = (s + 0.5) / 14
          const ang = a0 + curve * u
          const dist = 6 + fLen * u
          const fx = mid + Math.cos(ang) * dist
          const fy = mid + Math.sin(ang) * dist
          const leafSpan = (18 - 11 * Math.abs(u - 0.38)) * (0.85 + 0.3 * rng())
          for (const side of [-1, 1]) {
            const la = ang + side * (1.05 - 0.3 * u)
            paintLeafCluster(
              fx + Math.cos(la) * leafSpan * 0.45,
              fy + Math.sin(la) * leafSpan * 0.45,
              leafSpan * 0.62,
              3.4,
              la,
              0.42 + 0.44 * u,
              Math.cos(ang) * (0.3 + 0.5 * u),
              Math.sin(ang) * (0.3 + 0.5 * u),
              0.94,
            )
          }
        }
      }
    }

    let sumL = 0, cntL = 0
    for (let i = 0; i < tile * tile; i++) {
      const a = Math.max(0, Math.min(1, (alp[i] - 0.08) / 0.72))
      alp[i] = a
      if (a > 0.14) {
        valid[i] = 1
        sumL += lum[i]
        cntL++
      }
    }
    const meanL = (cntL > 0 ? sumL / cntL : 0.50) * 0.88

    // Zero-bleed outward color dilation
    for (let pass = 0; pass < 8; pass++) {
      tL.set(lum); tX.set(nxb); tZ.set(nzb); tV.set(valid)
      for (let py = 1; py < tile - 1; py++) {
        const row = py * tile
        for (let px = 1; px < tile - 1; px++) {
          const i = row + px
          if (valid[i]) continue
          let w = 0, sl = 0, sx = 0, sz = 0
          for (const j of [i - 1, i + 1, i - tile, i + tile]) {
            if (valid[j]) { w++; sl += lum[j]; sx += nxb[j]; sz += nzb[j] }
          }
          if (w > 0) { tL[i] = (sl / w) * 0.96; tX[i] = sx / w; tZ[i] = sz / w; tV[i] = 1 }
        }
      }
      lum.set(tL); nxb.set(tX); nzb.set(tZ); valid.set(tV)
    }

    const ox = (v % 2) * tile
    const oy = (v >> 1) * tile
    for (let py = 0; py < tile; py++) {
      const dr = (oy + py) * size + ox
      const sr = py * tile
      for (let px = 0; px < tile; px++) {
        const si = sr + px
        const di = (dr + px) * 4
        data[di] = Math.round(Math.max(0, Math.min(1, valid[si] ? lum[si] : meanL)) * 255)
        data[di + 1] = Math.round(((valid[si] ? Math.max(-1, Math.min(1, nxb[si])) : 0) * 0.5 + 0.5) * 255)
        data[di + 2] = Math.round(((valid[si] ? Math.max(-1, Math.min(1, nzb[si])) : 0) * 0.5 + 0.5) * 255)
        data[di + 3] = Math.round(alp[si] * 255)
      }
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.flipY = false
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 2
  tex.needsUpdate = true
  return tex
}

/**
 * Draping the atlas around a shoulder keeps the silhouette from
 * collapsing when the passenger looks toward the horizon.
 */
function createCanopyPuffGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  const pos = [0,.46,0], uv = [.5,.5], norm = [0,1,0], indices: number[] = []
  for (let i = 0; i < 8; i++) {
    const x = Math.cos(i*TAU/8), z = Math.sin(i*TAU/8)
    pos.push(1.12*x, -.22, 1.12*z)
    norm.push(x,.24,z)
    uv.push(.5+.54*x, .5+.54*z)
    indices.push(0, (i+1)%8 + 1, i+1)
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geo.setIndex(indices)
  return geo
}

function createTrunkGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  // Crossed tapered cards so trunks look solid from every azimuth
  const pos = new Float32Array([
    -0.5, 0, 0,  0.5, 0, 0,  -0.22, 1, 0,  0.22, 1, 0,
    0, 0, -0.5,  0, 0, 0.5,  0, 1, -0.22,  0, 1, 0.22,
  ])
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7])
  return geo
}

// Beyond the cableway a single silhouette is enough. Face it
// towards the hills rather than the moving camera, so the forest stays put.
function distantLeaves(atlas: THREE.Texture, haze: string, light: RioLight) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light, atlas: { value: atlas } },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 iPos, iColor;
      attribute vec4 iScaleTilt, iMeta;
      varying vec3 world, color;
      varying vec2 tex;
      varying float fade;
      void main() {
        vec2 r = normalize(iPos.zx - vec2(140.,-235.))*vec2(1.,-1.);
        world = iPos + vec3(r.x,0.,r.y)*position.x*iScaleTilt.x;
        world.y += position.y*iScaleTilt.y;
        color = iColor * (.73+.29*position.y+.13*cos(iMeta.x));
        tex = .5*(uv+vec2(mod(iMeta.y,2.),floor(iMeta.y*.5)));
        fade = 1.-smoothstep(2330.,2920.,length(iPos.xz-vec2(-350.,100.)));
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${haze}
      uniform sampler2D atlas;
      varying vec3 world, color;
      varying vec2 tex;
      varying float fade;
      void main() {
        vec4 leaf = texture2D(atlas,tex);
        if (leaf.a*fade < .28) discard;
        vec3 rgb = color*(leaf.r+.56)*(.77*skyTint()+.38*sunTint());
        gl_FragColor = vec4(rioAerial(rgb,world),1.);
      }`,
  })
}

function distanceToLine(x: number, z: number, { from, to }: typeof rioUpper) {
  const dx = to.x-from.x, dz = to.z-from.z
  const t = THREE.MathUtils.clamp(((x-from.x)*dx+(z-from.z)*dz)/(dx*dx+dz*dz),0,1)
  return Math.hypot(x-from.x-dx*t,z-from.z-dz*t)
}

// Short plants in seams below Urca. Use barycentric sites on the actual
// triangles: the interpolated height grid can miss a steep face by metres.
function ledges(terrain: THREE.BufferGeometry, material: THREE.ShaderMaterial) {
  const triangles = terrain.getIndex()
  if (!triangles) throw new Error('Missing Rio terrain faces.')
  const points = terrain.getAttribute('position')
  const position: number[] = [], shape: number[] = [], color: number[] = [], detail: number[] = []
  const rand = makeRng(2201912)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const root = new THREE.Vector3()
  for (let i=0; i<triangles.count; i+=3) {
    a.fromBufferAttribute(points,triangles.getX(i))
    if (a.x < -650 || a.x > -336 || a.z < 198 || a.z > 360 || a.y < 72 || a.y > 215) continue
    b.fromBufferAttribute(points,triangles.getX(i+1))
    c.fromBufferAttribute(points,triangles.getX(i+2))
    const along = a.x*.915 + a.z*.41
    const patch = .52*Math.sin(along*.16) + .29*Math.sin(a.y*.48+along*.11) + .21*Math.cos(a.z*.25)
    if (patch < .19 || rand() < .23) continue
    for (let j=0;j<6;j++) {
      const u = rand(), v = rand()*(1-u)
      root.copy(a).multiplyScalar(u).addScaledVector(b,v).addScaledVector(c,1-u-v)
      const {x,y,z} = root
      if (y>213 || overlapsStation(x,z,1.5)) continue
      const size = (.4 + rand()**2*1.35)*(.56+patch)
      const tint = rand()
      position.push(x,y+size*.22,z)
      shape.push(size,size*1.21,.12*rand(),.67)
      color.push(.103+.117*tint,.177+.14*tint,.077+.05*tint)
      detail.push(rand()*TAU,Math.floor(rand()*3),.72+.33*rand(),rand()*TAU)
    }
  }
  const geo = createCanopyPuffGeometry()
  geo.instanceCount = position.length/3
  geo.setAttribute('iPos',new THREE.InstancedBufferAttribute(new Float32Array(position),3))
  geo.setAttribute('iScaleTilt',new THREE.InstancedBufferAttribute(new Float32Array(shape),4))
  geo.setAttribute('iColor',new THREE.InstancedBufferAttribute(new Float32Array(color),3))
  geo.setAttribute('iMeta',new THREE.InstancedBufferAttribute(new Float32Array(detail),4))
  geo.boundingSphere = new THREE.Box3().setFromArray(position).getBoundingSphere(new THREE.Sphere())
  geo.boundingSphere.radius += 6
  return new THREE.Mesh(geo,material)
}

export interface CanopyMaps {
  reliefNear: THREE.Texture
  albedoNear: THREE.Texture
  granite: THREE.Texture
  canopyHeight: THREE.Texture
}

export function tropicalCanopy(
  buffer: ArrayBuffer,
  terrain: THREE.BufferGeometry,
  maps: CanopyMaps,
  hazeGlsl: string,
  time: THREE.IUniform<number>,
  light: RioLight,
): THREE.Group {
  const count = new DataView(buffer).getUint32(0, true)
  const expected = 4 + count * 12
  if (!count || buffer.byteLength !== expected) {
    throw new Error('Invalid Rio tropical trees buffer.')
  }
  const raw = new Int16Array(buffer, 4, count * 6)
  const atlas = createBroadleafAtlas()

  // Spend vertices on the actual sightlines from both lines and the transfer.
  const close = 145, middle = 615, trunks = 440
  const ranges = new Float32Array(count)
  let puffCount = 0
  let trunkCount = 0
  const cells = new Map<number, number[]>()
  for (let i = 0; i < count; i++) {
    const x = raw[i * 6] * 0.5
    const z = raw[i * 6 + 1] * 0.5
    if (overlapsStation(x, z, raw[i * 6 + 4] * .12)) continue
    ranges[i] = Math.min(distanceToLine(x,z,rioLower),distanceToLine(x,z,rioUpper))
    const d = ranges[i]
    const cellSize = d < middle ? 231 : 910
    const key = Math.floor(x/cellSize)*100+Math.floor(z/cellSize)+(d < middle ? 0 : 10000)
    const cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
    const sp = raw[i * 6 + 5] & 7
    if (d >= middle) puffCount++
    else if (sp === 6) {
      puffCount += 2
      trunkCount += 1
    } else {
      puffCount += d < close ? 7 : 4
      if (d < trunks) trunkCount += 1
    }
  }

  const iPos = new Float32Array(puffCount * 3)
  const iScaleTilt = new Float32Array(puffCount * 4) // radius, heightScale, tiltX, tiltZ
  const iColor = new Float32Array(puffCount * 3)
  const iMeta = new Float32Array(puffCount * 4)      // yaw, atlasTile(0..3), shade(0..1), phase

  const tPos = new Float32Array(trunkCount * 3)
  const tSize = new Float32Array(trunkCount * 2)     // width, height

  let pi = 0
  let ti = 0
  function crown(position: THREE.Vector3Tuple, shape: THREE.Vector4Tuple,
    color: THREE.Vector3Tuple, lighting: THREE.Vector4Tuple) {
    iPos.set(position,pi*3)
    iScaleTilt.set(shape,pi*4)
    iColor.set(color,pi*3)
    iMeta.set(lighting,pi*4)
    pi++
  }
  function plant(i: number) {
    const x = raw[i * 6] * 0.5
    const z = raw[i * 6 + 1] * 0.5
    const y = raw[i * 6 + 2] * 0.1
    const h = raw[i * 6 + 3] * 0.1
    const r = raw[i * 6 + 4] * 0.1
    const meta = raw[i * 6 + 5]
    const sp = meta & 7
    const seed = (meta >> 3) & 0x0fff
    const r1 = ((seed * 2654435761) >>> 0) / 4294967296
    const r2 = (((seed + 71) * 2246822519) >>> 0) / 4294967296
    const r3 = (((seed + 193) * 3266489917) >>> 0) / 4294967296

    const baseCol = SPECIES_COLOR[sp]
    if (!baseCol || h <= 0 || r <= 0) throw new Error('Invalid Rio tree dimensions or species.')
    // Natural per-tree chlorophyll/warmth variation
    const warm = 0.86 + r1 * 0.30
    const cr = baseCol[0] * (0.90 + r2 * 0.24) * warm
    const cg = baseCol[1] * (0.88 + r3 * 0.26) * (0.92 + r1 * 0.16)
    const cb = baseCol[2] * (0.86 + r2 * 0.22)
    const phase = r1 * TAU
    const d = ranges[i]
    if (d >= middle) {
      crown([x,y+h*.64,z], [r*1.57,h*.49,0,0], [cr,cg,cb], [phase,seed%3,1,phase])
      return
    }

    const palm = sp === 6
    if (palm || d < trunks) {
      tPos.set([x, y - (palm ? .6 : 1.6), z],ti*3)
      tSize.set([palm ? .42 : Math.min(1.05, r*.13), h*(palm ? .96 : .68)],ti*2)
      ti++
    }
    if (palm) {
      for (let k = 0; k < 2; k++) {
        crown([x, y+h*(.90+.08*k), z],
          [r*(1.15-.15*k), h*.22, (k ? -.10 : .14)*(r2-.5), (k ? .12 : -.12)*(r3-.5)],
          [cr, cg, cb], [r2*TAU+k*.65, 3, .88+.12*k, phase])
      }
    } else {
      crown([x, y+h*.72, z], [r*.96, h*.45, (r2-.5)*.32, (r3-.5)*.32],
        [cr, cg, cb], [phase, seed%3, 1, phase])
      for (let k = 0; k < 3; k++) {
        const ang = phase + k * (TAU / 3) + (r2 - .5)*.45
        const ca = Math.cos(ang), sa = Math.sin(ang)
        const off = r * (.52 + .13 * ((k + seed) % 2))
        crown([x+ca*off, y+h*(.56+.076*(k%2)), z+sa*off],
          [r*(.67+.23*r3), h*.46, ca*.92, sa*.92],
          [cr*(.84+.08*(k%2)), cg*(.86+.08*(k%2)), cb*.88],
          [ang+1.1, (seed+k+1)%3, .72+.10*(k%2), phase+k*.8])
        if (d < close) {
          const tip = phase + k*GOLDEN + r3
          const reach = r*(.21+.38*((r2+.41*k)%1))
          crown([x+Math.cos(tip)*reach, y+h*(.78+.094*((r3+.64*k)%1)), z+Math.sin(tip)*reach],
            [r*(.35+.21*r2), h*.21, ca*.32, sa*.32], [cr*1.09, cg*1.045, cb*.98],
            [tip, (seed+k+2)%3, .93, phase+k*1.1])
        }
      }
    }
  }

  const canopyMat = new THREE.ShaderMaterial({
    uniforms: {
      atlas: { value: atlas },
      reliefNear: { value: maps.reliefNear },
      albedoNear: { value: maps.albedoNear },
      grain: { value: maps.granite },
      canopyHeight: { value: maps.canopyHeight },
      ...light,
      time,
    },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 iPos;
      attribute vec4 iScaleTilt;
      attribute vec3 iColor;
      attribute vec4 iMeta;
      uniform float time;
      varying vec3 world;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying vec2 vUv;
      varying float vShade;
      varying float vTile;

      void main() {
        float rad = iScaleTilt.x;
        float hScale = iScaleTilt.y;
        vec2 tilt = iScaleTilt.zw;
        float yaw = iMeta.x;
        float phase = iMeta.w;

        // Rotate local puff around Y
        float cy = cos(yaw), sy = sin(yaw);
        vec3 p = vec3(position.x * cy - position.z * sy, position.y, position.x * sy + position.z * cy);
        vec3 n = vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy);

        // Scale to broad tropical crown dome & drape down along tilt direction
        p.xz *= rad;
        p.y *= hScale;
        float bough = sin(phase * 2.7 + position.x*6.23 + position.z*8.37);
        p.xz *= 1. + bough*.18;
        p.y += bough*hScale*.22;
        p.y -= dot(p.xz, tilt) * 0.65;
        n = normalize(n + vec3(tilt.x * 0.85, 0.25, tilt.y * 0.85));

        // Gentle coastal Rio afternoon trade-wind sway
        float gust = sin(time * 0.95 + phase + iPos.x * 0.014 + iPos.z * 0.011)
                   + 0.45 * sin(time * 1.85 + phase * 1.7);
        float flex = clamp(position.y + 0.35, 0.0, 1.0);
        p.xz += vec2(0.18, -0.11) * gust * flex * min(rad * 0.14, 1.1);

        vec3 wp = iPos + p;
        world = wp;
        vNorm = n;
        vCol = iColor;
        vUv = uv;
        vShade = iMeta.z * (.88 + .18*position.y + .09*bough);
        vTile = iMeta.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      ${hazeGlsl}
      uniform sampler2D atlas, reliefNear, albedoNear, grain, canopyHeight;
      varying vec3 world;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying vec2 vUv;
      varying float vShade;
      varying float vTile;

      void main() {
        float tIdx = floor(vTile + 0.5);
        vec2 tileOff = vec2(mod(tIdx, 2.0), floor(tIdx * 0.5)) * 0.5;
        vec2 grove = world.xz + vec2(.43,-.32)*world.y;
        vec2 detail = texture2D(grain, grove/49.).rb - .5;
        vec2 fine = texture2D(grain, (grove.yx + world.y*.24)/21.).rb - .5;
        vec2 spread = vUv*.5 + detail*.058 + fine*.032;
        vec4 tex = textureGrad(atlas, tileOff + clamp(spread,.003,.497), dFdx(vUv)*.5, dFdy(vUv)*.5);
        float d = length(world - cameraPosition);
        // Smooth distance alpha cutoff so mid-range crowns stay lush & never thin out
        float cut = mix(0.36, 0.22, smoothstep(550.0, 2100.0, d));
        float clusters = fine.r + .6*detail.g;
        float edge = smoothstep(.17,.25,length(spread-.25));
        if (tex.a < cut + .28*edge - clusters*.94) discard;

        // Perturb dome normal with leaf rosette micro-normal from atlas GB
        vec2 mn = tex.gb * 2.0 - 1.0;
        vec3 n = normalize(vNorm + vec3(mn.x + detail.r + fine.g, .12, mn.y + detail.g + fine.r));

        // Sample baked terrain afternoon cast shadow & sky AO (seamless with ground underneath!)
        vec2 uvNear = world.xz / 4096.0 + 0.5;
        vec3 rel = texture2D(reliefNear,uvNear).rgb;
        float vis = smoothstep(0.10, 0.90, rel.g);
        float skyAo = 0.52 + 0.48 * rel.b;
        float projected = 425. * texture2D(canopyHeight,world.xz/2048.+.5).r;
        float forest = 1.-smoothstep(895.,1020.,max(abs(world.x),abs(world.z)));
        float under = projected - world.y - 2.8*clusters;
        vis = mix(vis, smoothstep(-4.4,2.8,-under), forest);
        skyAo *= 1.-.39*forest*smoothstep(1.,11.,under);

        // Ground-harmonized botanical tint (blends real Sentinel-2 slope variation gently into crowns)
        vec3 col = vCol;
        vec3 sat = textureLod(albedoNear, uvNear, 2.2).rgb;
        float satLum = dot(sat, vec3(.299,.587,.114));
        float isGreen = step(col.r, col.g * 1.15);
        col *= mix(1.0, clamp(.76 + satLum * 1.35, .72, 1.24), .55 * isGreen);

        // Crown self-occlusion + leaf cluster detail
        float leafVal = (.48 + tex.r) * (.60 + .57 * vShade) * max(.3,1. + .84*detail.r + .94*clusters);
        col *= leafVal;

        // Late-afternoon golden Rio sunlight + tropical leaf translucency + Atlantic sky fill
        vec3 viewDir = normalize(cameraPosition - world);
        float ndl = dot(n, sunDir);
        float wrapSun = clamp((ndl + 0.28) / 1.28, 0.0, 1.0) * vis;
        // Backlit golden leaf translucency when looking toward the afternoon sun across Urca/Botafogo
        float backLit = pow(max(0.0, dot(-viewDir, sunDir)), 2.8) * vis * (0.35 + 0.65 * tex.r);
        float skyUp = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 amb = mix(vec3(.32,.38,.475), vec3(.58,.64,.76), skyUp) * skyAo;
        vec3 sunlight = vec3(1.22,1.02,.71) * wrapSun;
        vec3 trans = vec3(.51, .44, .18) * backLit * .58;
        vec3 city = district(world.xz);
        float hill = mix(1.,.23+.77*sunlightAt(city.r),gold);
        vec3 lit = col * (amb*skyTint() + (sunlight + trans)*sunTint()*hill);
        lit += col*vec3(.54,.28,.064)*lampPower*city.g;
        // Gentle specular sheen on waxy tropical leaves
        vec3 halfV = normalize(viewDir + sunDir);
        float spec = pow(max(0.0, dot(n, halfV)), 18.0) * wrapSun * 0.08;
        lit += vec3(0.95, 0.86, 0.62) * spec * sunTint();
        // Highlight shoulder rolloff
        lit = mix(lit, vec3(1.0) - 0.14 * exp(-max(vec3(0.0), lit - 0.86) * 7.1), step(vec3(0.86), lit));

        gl_FragColor = vec4(rioAerial(lit, world), 1.0);
      }
    `,
  })

  const group = new THREE.Group()
  group.name = 'rioTropicalCanopy'
  group.add(ledges(terrain,canopyMat))
  const distant = distantLeaves(atlas,hazeGlsl,light)
  // The cabin can face either way on two different hills. Reject entire
  // groves behind it before running the wind shader on every leaf cluster.
  for (const cell of cells.values()) {
    const first = pi
    for (const i of cell) plant(i)
    const centres = iPos.subarray(first*3, pi*3)
    const far = ranges[cell[0]] >= middle
    const geo = far ? new THREE.InstancedBufferGeometry() : createCanopyPuffGeometry()
    if (far) {
      const card = new THREE.PlaneGeometry(2,2)
      geo.setAttribute('position',card.getAttribute('position'))
      geo.setAttribute('uv',card.getAttribute('uv'))
      geo.setIndex(card.index)
    }
    geo.instanceCount = pi - first
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(centres, 3))
    geo.setAttribute('iScaleTilt', new THREE.InstancedBufferAttribute(iScaleTilt.subarray(first*4,pi*4), 4))
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(iColor.subarray(first*3,pi*3), 3))
    geo.setAttribute('iMeta', new THREE.InstancedBufferAttribute(iMeta.subarray(first*4,pi*4), 4))
    geo.boundingSphere = new THREE.Box3().setFromArray(centres).getBoundingSphere(new THREE.Sphere())
    geo.boundingSphere.radius += 25
    group.add(new THREE.Mesh(geo, far ? distant : canopyMat))
  }

  if (ti > 0) {
    const trunkGeo = createTrunkGeometry()
    trunkGeo.instanceCount = ti
    trunkGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(tPos.subarray(0, ti * 3), 3))
    trunkGeo.setAttribute('iSize', new THREE.InstancedBufferAttribute(tSize.subarray(0, ti * 2), 2))
    trunkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 150, 0), 1400)

    const trunkMat = new THREE.ShaderMaterial({
      uniforms: {
        ...light,
      },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 iPos;
        attribute vec2 iSize;
        varying vec3 world;
        varying float vH;
        void main() {
          vec3 p = vec3(position.x * iSize.x, position.y * iSize.y, position.z * iSize.x);
          world = iPos + p;
          vH = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: `
        ${hazeGlsl}
        varying vec3 world;
        varying float vH;
        void main() {
          vec3 bark = mix(vec3(0.14, 0.12, 0.10), vec3(0.22, 0.19, 0.15), vH);
          gl_FragColor = vec4(rioAerial(bark*skyTint(), world), 1.0);
        }
      `,
    })
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat)
    trunkMesh.frustumCulled = false
    group.add(trunkMesh)
  }

  return group
}
