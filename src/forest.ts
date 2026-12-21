import * as THREE from 'three'
import { track } from './lift'

const TAU = Math.PI * 2
const GOLDEN = 2.399963229728653

const TIERS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[0.14, 0.14, 1.0], [0.34, 0.14, 0.85], [0.55, 0.13, 0.65], [0.74, 0.15, 0.42]],
  [[0.18, 0.15, 0.98], [0.45, 0.15, 0.76], [0.70, 0.16, 0.47]],
  [[0.24, 0.18, 0.95], [0.58, 0.20, 0.64]],
  [[0.40, 0.26, 0.86]],
]

const SPECIES_ALBEDO: ReadonlyArray<readonly [number, number, number]> = [
  [0.180, 0.262, 0.175], // mature Norway spruce
  [0.212, 0.296, 0.180], // sunlit montane spruce
  [0.162, 0.252, 0.198], // cool alpine silver fir
  [0.252, 0.312, 0.178], // warm alpine larch stand accent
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

function hash2(x: number, z: number, salt: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453123
  return h - Math.floor(h)
}

function standPatch(x: number, z: number): number {
  const a = Math.sin(x * 0.011 + z * 0.0085 + 1.3) * Math.cos(x * 0.0065 - z * 0.0125 + 0.4)
  const b = Math.sin(x * 0.023 - z * 0.019 - 0.8) * 0.5
  return Math.max(0, Math.min(1, 0.5 + 0.36 * a + 0.18 * b))
}

/** 512x512 2x2 radial spruce bough whorl atlas: R=detail/AO, GB=local arched bough normal XZ, A=alpha. */
function createWhorlAtlas(): THREE.DataTexture {
  const size = 512
  const tile = 256
  const data = new Uint8Array(size * size * 4)
  const rng = makeRng(918273)
  const lum = new Float32Array(tile * tile)
  const nxb = new Float32Array(tile * tile)
  const nzb = new Float32Array(tile * tile)
  const alp = new Float32Array(tile * tile)

  const paintSpray = (cx: number, cy: number, ang: number, len: number, hw: number, baseL: number, rOut: number, op: number) => {
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const x0 = Math.max(1, Math.floor(Math.min(cx - 3 * ca, cx + len * ca) - Math.abs(sa) * hw - 2))
    const x1 = Math.min(tile - 2, Math.ceil(Math.max(cx - 3 * ca, cx + len * ca) + Math.abs(sa) * hw + 2))
    const y0 = Math.max(1, Math.floor(Math.min(cy - 3 * sa, cy + len * sa) - Math.abs(ca) * hw - 2))
    const y1 = Math.min(tile - 2, Math.ceil(Math.max(cy - 3 * sa, cy + len * sa) + Math.abs(ca) * hw + 2))
    const freq = 0.52 + rng() * 0.24, phase = rng() * TAU, invL = 1 / Math.max(len, 1), salt = (rng() * 65535) | 0

    for (let py = y0; py <= y1; py++) {
      const dy = py - cy, row = py * tile
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx
        const along = dx * ca + dy * sa
        if (along < -3 || along > len) continue
        const across = -dx * sa + dy * ca
        if (Math.abs(across) > hw * 1.05) continue
        const u = along <= 0 ? 0 : along >= len ? 1 : along * invL
        const w = hw * (0.56 + 0.44 * (1 - u * 0.65)) * (0.72 + 0.28 * Math.sin(along * freq - Math.abs(across) * 0.65 + phase))
        if (Math.abs(across) >= w) continue
        let ih = Math.imul(px * 374761393 + py * 668265263 + salt, 1274126177)
        const grain = 0.86 + ((ih ^ (ih >>> 13)) & 255) * (0.26 / 255)
        const a = Math.pow(1 - Math.abs(across) / Math.max(w, 0.5), 0.48) * Math.min(1, (along + 3) * 0.38) * Math.min(1, (len - along) * 0.30) * op * grain
        if (a <= 0.01) continue

        const side = Math.max(-1, Math.min(1, across / Math.max(w, 0.5)))
        const nOut = 0.28 + 0.38 * rOut * (0.4 + 0.6 * u)
        const nSide = side * 0.78
        const sLum = Math.max(0.24, Math.min(0.88, baseL * (0.86 + 0.16 * u) * (1 - 0.28 * side * side) * grain))
        const i = row + px
        const da = alp[i], oa = a + da * (1 - a), inv = 1 / Math.max(oa, 1e-5), keep = da * (1 - a)
        lum[i] = (sLum * a + lum[i] * keep) * inv
        nxb[i] = ((ca * nOut - sa * nSide) * a + nxb[i] * keep) * inv
        nzb[i] = ((sa * nOut + ca * nSide) * a + nzb[i] * keep) * inv
        alp[i] = oa
      }
    }
  }

  const valid = new Uint8Array(tile * tile)
  const tL = new Float32Array(tile * tile), tX = new Float32Array(tile * tile), tZ = new Float32Array(tile * tile)
  const tV = new Uint8Array(tile * tile)

  for (let v = 0; v < 4; v++) {
    lum.fill(0); nxb.fill(0); nzb.fill(0); alp.fill(0); valid.fill(0)
    const mid = tile * 0.5, maxR = 98, nPrimary = 7 + (v % 3)

    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU + (rng() - 0.5) * 0.36
      paintSpray(mid + Math.cos(a) * 2, mid + Math.sin(a) * 2, a, 24 + rng() * 24, 10 + rng() * 4.5, 0.36 + rng() * 0.14, 0.26, 0.94)
    }
    for (let k = 0; k < nPrimary; k++) {
      const a = ((k + 0.5) / nPrimary) * TAU + (rng() - 0.5) * 0.38
      const bLen = maxR * (0.48 + rng() * 0.36)
      for (let s = 0; s < 4; s++) {
        const u = (s + 0.35) / 4, px = mid + Math.cos(a) * bLen * u, py = mid + Math.sin(a) * bLen * u
        paintSpray(px, py, a + (rng() - 0.5) * 0.30, bLen * 0.40, (14 - 5.2 * u) * (0.82 + rng() * 0.34), 0.40 + 0.22 * u, u, 0.89)
        if (s === 1 || s === 2) {
          for (const sd of [-1, 1]) paintSpray(px, py, a + sd * (0.55 + rng() * 0.32), 15 + rng() * 13, 8.2 - 2.4 * u, 0.44 + 0.20 * u, u, 0.83)
        }
      }
    }
    const rot = rng() * TAU
    for (let k = 0; k < nPrimary; k++) {
      const a0 = rot + (k / nPrimary) * TAU + (rng() - 0.5) * 0.34
      const curve = (rng() - 0.5) * 0.32, bLen = maxR * (0.60 + rng() * 0.39)
      for (let s = 0; s < 6; s++) {
        const uMid = (s + 0.5) / 6, ang = a0 + curve * uMid, r0 = 5 + (bLen - 5) * (s / 6)
        const px = mid + Math.cos(ang) * r0, py = mid + Math.sin(ang) * r0
        const bL = 0.50 + 0.32 * Math.pow(uMid, 0.85)
        if (s >= 1) {
          for (const sd of [-1, 1]) {
            if (rng() < 0.14) continue
            const sa = ang + sd * (0.56 + rng() * 0.36)
            const sl = (19 + 25 * (1 - uMid * 0.52)) * (0.70 + rng() * 0.46)
            const tr = Math.hypot(px + Math.cos(sa) * sl - mid, py + Math.sin(sa) * sl - mid)
            const cl = tr > maxR ? sl * (maxR / tr) : sl
            if (cl > 8) {
              paintSpray(px, py, sa, cl, (10.5 - 3.6 * uMid) * (0.84 + rng() * 0.30), bL * (0.92 + rng() * 0.14), Math.min(1, uMid + 0.15), 0.92)
              if (cl > 18 && s < 5) {
                const mx = px + Math.cos(sa) * cl * 0.48, my = py + Math.sin(sa) * cl * 0.48
                const tl = Math.min(14, maxR - Math.hypot(mx - mid, my - mid))
                if (tl > 6) paintSpray(mx, my, sa + sd * (0.42 + rng() * 0.25), tl, 6.2, bL * 0.96, Math.min(1, uMid + 0.22), 0.88)
              }
            }
          }
        }
        paintSpray(px, py, ang, (bLen - 5) * 0.27, (14.5 - 6.0 * uMid) * (0.86 + rng() * 0.26), Math.min(0.88, bL * 1.08), uMid, 0.96)
      }
    }

    let sumL = 0, cntL = 0
    for (let i = 0; i < tile * tile; i++) {
      const a = Math.max(0, Math.min(1, (alp[i] - 0.04) / 0.80))
      alp[i] = a
      if (a > 0.12) { valid[i] = 1; sumL += lum[i]; cntL++ }
    }
    const meanL = (cntL > 0 ? sumL / cntL : 0.54) * 0.88

    // Zero-bleed dilation damped slightly outward so distant mip edges never form pale fringes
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
          if (w > 0) { tL[i] = (sl / w) * 0.95; tX[i] = sx / w; tZ[i] = sz / w; tV[i] = 1 }
        }
      }
      lum.set(tL); nxb.set(tX); nzb.set(tZ); valid.set(tV)
    }

    const ox = (v % 2) * tile, oy = (v >> 1) * tile
    for (let py = 0; py < tile; py++) {
      const dr = (oy + py) * size + ox, sr = py * tile
      for (let px = 0; px < tile; px++) {
        const si = sr + px, di = (dr + px) * 4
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

function createCardGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.33, 1, 0, 0.33, 1, 0]), 3))
  geo.setIndex([0, 1, 2, 2, 1, 3])
  return geo
}

function createWhorlGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry()
  const pos = new Float32Array(18), uvs = new Float32Array(12), idx: number[] = []
  pos[1] = 1; uvs[0] = 0.5; uvs[1] = 0.5
  const scallop = [0, -0.05, 0.04, -0.04, 0.03]
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU, ca = Math.cos(a), sa = Math.sin(a), v = k + 1
    pos[v * 3] = ca; pos[v * 3 + 1] = scallop[k]; pos[v * 3 + 2] = sa
    uvs[v * 2] = 0.5 + 0.49 * ca; uvs[v * 2 + 1] = 0.5 + 0.49 * sa
    // CCW when viewed from +Y so top faces are front-facing in WebGL
    idx.push(0, ((k + 1) % 5) + 1, v)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  return geo
}

export function forest(
  buffer: ArrayBuffer,
  spruce: THREE.Texture,
  valley: THREE.Texture,
  atmosphere: string,
  relief: THREE.Texture,
  time: THREE.IUniform<number>,
  contact: THREE.Texture,
): THREE.Object3D {
  const raw = new Int16Array(buffer)
  if (!raw.length || raw.length % 4) throw new Error('Invalid Wengen forest data.')
  const totalTrees = raw.length / 4
  // Use the actual sagging cable profile for clearance and the density of
  // branches. Choose the detail once so it never pops as a car goes past.
  const corridor = Array.from({ length: 257 }, (_, i) => {
    const point = new THREE.Vector3()
    track(point, i / 256, 0)
    return point
  })

  const validIdx = new Int32Array(totalTrees)
  const validBand = new Uint8Array(totalTrees)
  let kept = 0, totalCards = 0, totalWhorls = 0

  for (let i = 0; i < totalTrees; i++) {
    const x = raw[i * 4] * 0.1, y = raw[i * 4 + 1] * 0.1, z = raw[i * 4 + 2] * 0.1, h = raw[i * 4 + 3] * 0.1
    if (h < 3.5) continue
    let minD3Sq = 1e18, minDxzSq = 1e18, trackY = 0
    for (const point of corridor) {
      const dx = x - point.x, dy = y + h * 0.5 - point.y, dz = z - point.z
      const dxzSq = dx * dx + dz * dz
      if (dxzSq + dy * dy < minD3Sq) minD3Sq = dxzSq + dy * dy
      if (dxzSq < minDxzSq) { minDxzSq = dxzSq; trackY = point.y }
    }
    if (minDxzSq < 90.25 && y + h > trackY - 5) continue

    const dj = Math.sqrt(minD3Sq) + (hash2(x, z, 11) - 0.5) * 56
    const band = dj < 190 ? 0 : dj < 310 ? 1 : dj < 490 ? 2 : 3
    totalCards += band === 0 ? 3 : 2
    totalWhorls += TIERS[band].length
    validIdx[kept] = i
    validBand[kept++] = band
  }

  const cardTree = new Float32Array(totalCards * 4)
  const cardMeta = new Float32Array(totalCards * 4)
  const cardTint = new Float32Array(totalCards * 3)
  const whorlBase = new Float32Array(totalWhorls * 4)
  const whorlShape = new Float32Array(totalWhorls * 4)
  const whorlCrown = new Float32Array(totalWhorls * 4)
  const whorlExtra = new Float32Array(totalWhorls * 4)
  let cPtr = 0, wPtr = 0

  for (let n = 0; n < kept; n++) {
    const i = validIdx[n], band = validBand[n]
    const x = raw[i * 4] * 0.1, y = raw[i * 4 + 1] * 0.1, z = raw[i * 4 + 2] * 0.1, h = raw[i * 4 + 3] * 0.1
    const s0 = hash2(x, z, 1), s1 = hash2(x, z, 2), s2 = hash2(x, z, 3), s3 = hash2(x, z, 4)
    const patch = standPatch(x, z)
    const larchBias = y > 1540 ? 0.055 : y < 1380 ? 0.025 : 0.015
    const spRoll = (s0 * 0.62 + patch * 0.38) % 1
    const species = spRoll < 0.44 - larchBias * 0.5 ? 0 : spRoll < 0.72 - larchBias * 0.5 ? 1 : spRoll < 0.90 - larchBias ? 2 : 3

    const age = Math.max(0, Math.min(1, (h - 9) / 28))
    const alpine = Math.max(0, Math.min(1, (y - 1680) / 340))
    const spW = species === 1 ? 1.15 : species === 2 ? 1.07 : species === 3 ? 0.96 : 1.00
    const crownDiam = 0.78 * Math.pow(h, 0.78) * spW * (1 + 0.10 * alpine) * (0.76 + s1 * 0.50)
    const crownR = crownDiam * 0.5

    const [br, bg, bb] = SPECIES_ALBEDO[species]
    const shift = (patch - 0.5) * 0.032, ageS = (0.5 - age) * 0.022, gain = 0.80 + s2 * 0.36
    const tr = (br + shift * 1.1 + ageS * 0.9 + alpine * 0.014) * gain
    const tg = (bg + shift * 1.0 + ageS * 1.1 + alpine * 0.008) * gain
    const tb = (bb - shift * 0.4 + ageS * 0.25 + alpine * 0.008) * gain
    const baseYaw = s3 * TAU
    const lean = (hash2(x, z, 5) - 0.5) * 0.064 * h

    const cardCount = band === 0 ? 3 : 2
    for (let c = 0; c < cardCount; c++) {
      const c4 = cPtr * 4, c3 = cPtr * 3
      const col = (species + (c === 1 && s1 > 0.55 ? 1 : 0) + (c === 2 ? 2 : 0)) & 3
      // Seat roots 0.3m into steep slopes while preserving exact LiDAR treetop height y + h.
      cardTree[c4] = x; cardTree[c4 + 1] = y - 0.3; cardTree[c4 + 2] = z; cardTree[c4 + 3] = h + 0.3
      cardMeta[c4] = crownDiam * (1.16 + (hash2(x, z, 15 + c) - 0.5) * 0.16)
      cardMeta[c4 + 1] = baseYaw + (c / cardCount) * Math.PI + (hash2(x, z, 20 + c) - 0.5) * 0.24
      cardMeta[c4 + 2] = col + (hash2(x, z, 30 + c) > 0.5 ? 4 : 0)
      cardMeta[c4 + 3] = lean * (c === 0 ? 1 : -0.6)
      cardTint[c3] = tr; cardTint[c3 + 1] = tg; cardTint[c3 + 2] = tb
      cPtr++
    }

    const tiers = TIERS[band]
    for (let t = 0; t < tiers.length; t++) {
      const [rimFrac, droopFrac, radFrac] = tiers[t]
      const rimH = Math.max(0.08, Math.min(0.84, rimFrac + (hash2(x, z, 40 + t) - 0.5) * 0.08))
      const w4 = wPtr * 4
      whorlBase[w4] = x; whorlBase[w4 + 1] = y + h * rimH; whorlBase[w4 + 2] = z
      whorlBase[w4 + 3] = crownR * radFrac * (0.86 + hash2(x, z, 50 + t) * 0.28) * 1.28
      whorlShape[w4] = h * droopFrac * (0.84 + hash2(x, z, 60 + t) * 0.32)
      whorlShape[w4 + 1] = baseYaw + t * GOLDEN + (hash2(x, z, 70 + t) - 0.5) * 0.44
      whorlShape[w4 + 2] = (species + t + Math.floor(s1 * 4)) & 3
      whorlShape[w4 + 3] = rimH
      whorlCrown[w4] = y; whorlCrown[w4 + 1] = h; whorlCrown[w4 + 2] = tr; whorlCrown[w4 + 3] = tg
      whorlExtra[w4] = tb; whorlExtra[w4 + 1] = crownR
      whorlExtra[w4 + 2] = 0.86 + 0.18 * (t / Math.max(1, tiers.length - 1))
      whorlExtra[w4 + 3] = s2
      wPtr++
    }
  }

  // A tree's silhouette and horizontal boughs must move together. Sample
  // passing gusts at the trunk, never at the corners of the foliage cards.
  const wind = `
    uniform float time;
    vec2 bend(vec2 root, float aboveGround) {
      float phase = dot(root, vec2(.104, -.026));
      float gust = sin(phase + time*.67) + .48*sin(phase*.38 + time*.43);
      float flutter = sin(time*1.69 + dot(root,vec2(.47,.73)));
      return aboveGround * vec2(-.98,.21) * (.008*gust + .0028*flutter);
    }
  `
  const sharedShade = /* glsl */ `
    uniform sampler2D contactMap;
    float treeSun(vec3 point, float hNorm) {
      float vis = sunVisibility(point);
      float local = 1.0 - smoothstep(1360.0, 1535.0, max(abs(point.x), abs(point.z)));
      vec2 cm = texture2D(contactMap, point.xz / 3072.0 + 0.5).rg;
      // Gently align shadowed forest hollows with slope lighting without darkening sunlit forest edges.
      float slopeSun = smoothstep(-0.26, 0.24, cm.g * 2.0 - 1.0);
      float siteVis = mix(0.45 + 0.55 * cm.r * (0.55 + 0.45 * slopeSun), 0.62 + 0.38 * cm.r, smoothstep(0.30, 0.90, hNorm));
      return vis * mix(1.0, siteVis, local * 0.62);
    }
    vec3 shadeFoliage(vec3 albedo, vec3 N, vec3 viewDir, float hNorm, float rNorm, float vis, float sideDim) {
      float ao = mix(0.46, 1.0, smoothstep(0.0, 0.84, hNorm)) * mix(0.68, 1.0, smoothstep(0.0, 0.68, rNorm));
      float ndl = dot(N, sunDirection);
      float sunFace = smoothstep(-0.12, 0.86, ndl);
      float sunCrest = smoothstep(-0.04, 0.78, ndl) * smoothstep(0.38, 0.96, hNorm) * 0.34;
      float backlit = pow(max(0.0, dot(viewDir, sunDirection)), 3.0)
                    * (0.12 + 0.22 * rNorm) * smoothstep(0.20, 0.88, hNorm);
      float skyUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 ambient = mix(vec3(0.32, 0.41, 0.49), vec3(0.54, 0.66, 0.82), skyUp) * (0.44 + 0.56 * ao);
      vec3 direct = vec3(1.12, 1.05, 0.86) * (sunFace * (0.70 + 0.42 * ao) + sunCrest);
      vec3 scatter = vec3(0.28, 0.36, 0.14) * backlit;
      vec3 rgb = albedo * (ambient + (direct + scatter) * vis) * sideDim;
      return rgb + vec3(0.009, 0.016, 0.026) * (1.0 - vis * sunFace) * skyUp;
    }
  `

  const cardGeo = createCardGeometry()
  cardGeo.instanceCount = cPtr
  cardGeo.setAttribute('aTree', new THREE.InstancedBufferAttribute(cardTree, 4))
  cardGeo.setAttribute('aCard', new THREE.InstancedBufferAttribute(cardMeta, 4))
  cardGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(cardTint, 3))

  const cards = new THREE.Mesh(cardGeo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { spruce: { value: spruce }, valley: { value: valley }, relief: { value: relief }, contactMap: { value: contact }, time },
    vertexShader: /* glsl */ `
      ${wind}
      attribute vec4 aTree, aCard;
      attribute vec3 aTint;
      uniform sampler2D valley;
      varying vec3 world, vTint;
      varying vec2 vCardXY, vAxis;
      varying float vColFlip;
      void main() {
        vec2 axis = vec2(cos(aCard.y), sin(aCard.y));
        world = aTree.xyz + vec3(
          axis.x * (position.x * aCard.x) + axis.y * (aCard.w * position.y),
          position.y * aTree.w,
          axis.y * (position.x * aCard.x) - axis.x * (aCard.w * position.y)
        );
        world.xz += bend(aTree.xz, position.y * aTree.w);
        vCardXY = position.xy;
        vAxis = axis;
        vColFlip = aCard.z;
        vec3 g = texture2D(valley, (aTree.xz - vec2(300.0, 100.0)) / 8000.0 + 0.5).rgb;
        float gLum = dot(g, vec3(0.25, 0.62, 0.13));
        float w = clamp((g.g - g.b) / max(gLum, 0.08), -0.2, 0.35);
        float siteGain = mix(0.86, 1.12, smoothstep(0.06, 0.28, gLum));
        vTint = aTint * siteGain * vec3(1.0 + w * 0.09, 1.0 + w * 0.10, 1.0 - w * 0.08);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D spruce;
      varying vec3 vTint;
      varying vec2 vCardXY, vAxis;
      varying float vColFlip;
      ${sharedShade}
      void main() {
        float colIdx = floor(mod(vColFlip + 0.5, 4.0));
        float uLocal = 0.5 + mix(vCardXY.x, -vCardXY.x, step(3.5, vColFlip));
        vec4 tex = texture2D(spruce, vec2((colIdx + clamp(uLocal, 0.01, 0.99)) * 0.25, 1.0 - vCardXY.y));
        float dist = distance(world, cameraPosition);
        if (tex.a < mix(0.44, 0.37, smoothstep(140.0, 680.0, dist))) discard;

        float hNorm = clamp(vCardXY.y, 0.0, 1.0);
        float rNorm = clamp(abs(vCardXY.x) / max(mix(0.44, 0.10, hNorm), 0.08), 0.0, 1.0);
        float lum = dot(tex.rgb, vec3(0.25, 0.62, 0.13));
        float nearDet = clamp(lum * 4.9, 0.46, 1.15);
        float farDet = clamp(lum * 4.4, 0.62, 1.06);
        float detail = mix(nearDet, farDet, smoothstep(300.0, 1050.0, dist));
        float bark = smoothstep(0.02, 0.13, tex.r - tex.g) * (1.0 - smoothstep(0.04, 0.26, hNorm));
        vec3 shoot = mix(vec3(0.90, 0.96, 1.05), vec3(1.05, 1.03, 0.94), smoothstep(0.25, 0.92, hNorm));
        vec3 fol = mix(vTint, vTint * (tex.rgb / max(lum, 0.04)), 0.38) * shoot * detail;
        vec3 albedo = mix(fol, vec3(0.21, 0.16, 0.12) * clamp(lum * 4.5, 0.36, 1.0), bark);

        vec2 perp = (gl_FrontFacing ? 1.0 : -1.0) * vec2(-vAxis.y, vAxis.x);
        vec2 rad = vAxis * (vCardXY.x * 2.15) + perp * max(0.0, 0.72 - abs(vCardXY.x) * 1.45);
        float lift = clamp((detail - 0.82) * 0.36, -0.20, 0.20) * (1.0 - smoothstep(220.0, 820.0, dist));
        vec3 N = normalize(vec3(rad.x, 0.30 + 0.22 * hNorm + lift, rad.y));
        vec3 viewDir = (world - cameraPosition) / max(0.01, dist);
        gl_FragColor = vec4(aerial(shadeFoliage(albedo, N, viewDir, hNorm, rNorm, treeSun(world, hNorm), 1.0)), 1.0);
      }
    `,
  }))
  cards.frustumCulled = false
  cards.name = 'forest-cards'

  const whorlGeo = createWhorlGeometry()
  whorlGeo.instanceCount = wPtr
  whorlGeo.setAttribute('aBase', new THREE.InstancedBufferAttribute(whorlBase, 4))
  whorlGeo.setAttribute('aShape', new THREE.InstancedBufferAttribute(whorlShape, 4))
  whorlGeo.setAttribute('aCrown', new THREE.InstancedBufferAttribute(whorlCrown, 4))
  whorlGeo.setAttribute('aExtra', new THREE.InstancedBufferAttribute(whorlExtra, 4))

  const whorls = new THREE.Mesh(whorlGeo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { whorl: { value: createWhorlAtlas() }, valley: { value: valley }, relief: { value: relief }, contactMap: { value: contact }, time },
    vertexShader: /* glsl */ `
      ${wind}
      attribute vec4 aBase, aShape, aCrown, aExtra;
      uniform sampler2D valley;
      varying vec3 world, vTint, vCrownDir;
      varying vec2 vAtlasUv, vLocalXZ, vYawCS;
      varying float vHNorm, vTierGain;
      void main() {
        float c = cos(aShape.y), s = sin(aShape.y), v = floor(aShape.z + 0.5);
        vec2 rot = vec2(position.x * c - position.z * s, position.x * s + position.z * c);
        world = aBase.xyz + vec3(rot.x * aBase.w, position.y * aShape.x, rot.y * aBase.w);
        world.xz += bend(aBase.xz, world.y - aCrown.x);
        vAtlasUv = vec2(mod(v, 2.0), floor(v * 0.5)) * 0.5 + uv * 0.5;
        vLocalXZ = position.xz;
        vYawCS = vec2(c, s);
        vHNorm = clamp((world.y - aCrown.x) / max(aCrown.y, 1.0), 0.0, 1.0);
        vec2 macro = (rot * aBase.w) / max(aExtra.y, 0.5);
        vCrownDir = vec3(macro.x, 0.36 + 0.24 * vHNorm, macro.y);
        vTierGain = aExtra.z;
        vec3 g = texture2D(valley, (aBase.xz - vec2(300.0, 100.0)) / 8000.0 + 0.5).rgb;
        float gLum = dot(g, vec3(0.25, 0.62, 0.13));
        float w = clamp((g.g - g.b) / max(gLum, 0.08), -0.2, 0.35);
        float siteGain = mix(0.86, 1.12, smoothstep(0.06, 0.28, gLum));
        vTint = vec3(aCrown.z, aCrown.w, aExtra.x) * siteGain * vec3(1.0 + w * 0.09, 1.0 + w * 0.10, 1.0 - w * 0.08);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D whorl;
      varying vec3 vTint, vCrownDir;
      varying vec2 vAtlasUv, vLocalXZ, vYawCS;
      varying float vHNorm, vTierGain;
      ${sharedShade}
      void main() {
        vec4 tex = texture2D(whorl, vAtlasUv);
        float dist = distance(world, cameraPosition);
        if (tex.a < mix(0.42, 0.36, smoothstep(130.0, 650.0, dist))) discard;

        float rNorm = clamp(length(vLocalXZ) * 1.18, 0.0, 1.0);
        float nearDet = clamp(tex.r * 1.42 * vTierGain, 0.42, 1.14);
        float farDet = clamp(tex.r * 1.30 * vTierGain, 0.60, 1.04);
        float detail = mix(nearDet, farDet, smoothstep(300.0, 1050.0, dist));
        vec2 nl = tex.gb * 2.0 - 1.0;
        vec3 nb = normalize(vec3(nl.x * vYawCS.x - nl.y * vYawCS.y, sqrt(max(0.18, 1.0 - dot(nl, nl))), nl.x * vYawCS.y + nl.y * vYawCS.x));
        float nw = mix(0.55, 0.18, smoothstep(220.0, 880.0, dist));
        vec3 N = normalize(mix(normalize(vCrownDir), nb, nw));
        vec3 micro = mix(vec3(0.89, 0.96, 1.05), vec3(1.05, 1.03, 0.94), smoothstep(0.45, 1.0, detail));
        vec3 viewDir = (world - cameraPosition) / max(0.01, dist);
        vec3 rgb = shadeFoliage(vTint * micro * detail, N, viewDir, vHNorm, rNorm, treeSun(world, vHNorm), gl_FrontFacing ? 1.0 : 0.78);
        gl_FragColor = vec4(aerial(rgb), 1.0);
      }
    `,
  }))
  whorls.frustumCulled = false
  whorls.name = 'forest-whorls'

  const group = new THREE.Group()
  group.name = 'forest'
  group.add(cards, whorls)
  return group
}
