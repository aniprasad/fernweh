import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const grain = new WeakMap<THREE.Material, number>()
const noShadowCast = new WeakSet<THREE.Material>()

type SurfaceFinish = 'timber' | 'timberDark' | 'concrete' | 'paving' | 'planks' | 'stone' | 'plaster'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create canvas for station material.')
  return [canvas, ctx]
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.anisotropy = 4
  return tex
}

function deriveRoughness(source: THREE.Texture, minRough: number, maxRough: number) {
  const size = 128
  const [canvas, ctx] = makeCanvas(size, size)
  ctx.drawImage(source.image as CanvasImageSource, 0, 0, size, size)
  const data = ctx.getImageData(0, 0, size, size)
  const d = data.data
  let sum = 0
  const lums = new Float32Array(size * size)
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
    lums[p] = l
    sum += l
  }
  const mean = sum / lums.length
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const t = THREE.MathUtils.clamp(0.5 + (lums[p] - mean) * 2.1, 0, 1)
    const r = Math.round(THREE.MathUtils.lerp(maxRough, minRough, t) * 255)
    d[i] = d[i + 1] = d[i + 2] = r
    d[i + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  return toTexture(canvas, false)
}

function applyArchitecturalFinish(material: THREE.MeshStandardMaterial, mode: SurfaceFinish) {
  material.customProgramCacheKey = () => `arch-finish-${mode}`
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNorm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArchPos = position;\nvArchNorm = normal;')

    let colorMod = ''
    let roughMod = ''
    if (mode === 'paving') {
      colorMod = `
        float slabHash = fract(sin(floor((vArchPos.x + 40.0) / 1.85) * 127.1 + floor((vArchPos.z + 20.0) / 1.85) * 311.7) * 43758.5453);
        float macro = sin(vArchPos.x * 0.24 + vArchPos.z * 0.17) * 0.5 + cos(vArchPos.x * 0.11 - vArchPos.z * 0.31) * 0.5;
        float wear = exp(-vArchPos.z * vArchPos.z * 0.16) * smoothstep(-35.0, -9.0, vArchPos.x);
        float tone = 1.0 + (slabHash - 0.5) * 0.065 + macro * 0.032 + wear * 0.022;
        diffuseColor.rgb *= vec3(tone * (1.0 + (slabHash - 0.5) * 0.025), tone, tone * (1.0 - (slabHash - 0.5) * 0.02));
      `
      roughMod = `
        float rWear = exp(-vArchPos.z * vArchPos.z * 0.16) * smoothstep(-35.0, -9.0, vArchPos.x);
        roughnessFactor = clamp(roughnessFactor - rWear * 0.055 + sin(vArchPos.x * 0.38 - vArchPos.z * 0.29) * 0.04, 0.52, 0.98);
      `
    } else if (mode === 'planks') {
      colorMod = `
        float boardHash = fract(sin(floor((vArchPos.x + 50.0) * 4.85) * 91.7 + 13.3) * 43758.5453);
        float along = sin(vArchPos.z * 0.52 + boardHash * 6.2831) * 0.5 + cos(vArchPos.x * 0.21 + vArchPos.z * 0.27) * 0.5;
        float topMask = smoothstep(0.6, 0.95, vArchNorm.y);
        float tone = 1.0 + (boardHash - 0.5) * 0.10 * topMask + along * 0.045;
        diffuseColor.rgb *= tone * mix(vec3(0.98, 0.99, 1.01), vec3(1.03, 1.0, 0.96), boardHash);
      `
      roughMod = `
        float pHash = fract(sin(floor((vArchPos.x + 50.0) * 4.85) * 91.7 + 13.3) * 43758.5453);
        float pWear = exp(-vArchPos.z * vArchPos.z * 0.25) * smoothstep(0.6, 0.95, vArchNorm.y);
        roughnessFactor = clamp(roughnessFactor + (pHash - 0.5) * 0.08 - pWear * 0.045, 0.56, 0.97);
      `
    } else if (mode === 'timber' || mode === 'timberDark') {
      const baseStrength = mode === 'timberDark' ? '0.13' : '0.12'
      colorMod = `
        float macro = sin(vArchPos.x * 0.37 + vArchPos.y * 0.29 + vArchPos.z * 0.31) * 0.045
                    + cos(vArchPos.x * 0.71 - vArchPos.z * 0.63) * 0.025;
        float vertWall = 1.0 - smoothstep(0.45, 0.75, abs(vArchNorm.y));
        float nearGround = step(-0.15, vArchPos.y) * (1.0 - smoothstep(0.0, 0.38, max(0.0, vArchPos.y)));
        diffuseColor.rgb *= (1.0 + macro) * (1.0 - nearGround * vertWall * ${baseStrength});
      `
      roughMod = `
        roughnessFactor = clamp(roughnessFactor + sin(vArchPos.x * 0.53 + vArchPos.y * 0.41 - vArchPos.z * 0.47) * 0.045, 0.48, 0.96);
      `
    } else {
      const baseStrength = mode === 'plaster' ? '0.11' : '0.15'
      const macroAmp = mode === 'plaster' ? '0.028' : '0.048'
      colorMod = `
        float macro = sin(vArchPos.x * 0.31 + vArchPos.z * 0.27) * 0.55 + cos(vArchPos.y * 0.85 + vArchPos.x * 0.19) * 0.45;
        float vertWall = 1.0 - smoothstep(0.45, 0.75, abs(vArchNorm.y));
        float nearGround = step(-0.15, vArchPos.y) * (1.0 - smoothstep(0.0, 0.42, max(0.0, vArchPos.y)));
        diffuseColor.rgb *= (1.0 + macro * ${macroAmp}) * (1.0 - nearGround * vertWall * ${baseStrength});
      `
      roughMod = `
        roughnessFactor = clamp(roughnessFactor + cos(vArchPos.x * 0.45 - vArchPos.y * 0.55 + vArchPos.z * 0.39) * 0.045, 0.62, 0.98);
      `
    }

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNorm;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${colorMod}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughMod}`)
  }
}

async function surface(
  file: string,
  metres: number,
  color: number,
  mode: SurfaceFinish,
  minRough: number,
  maxRough: number,
  bumpScale: number,
  envMapIntensity: number,
) {
  const map = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}wengen/${file}.webp`)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const material = new THREE.MeshStandardMaterial({
    map, color, roughness: 1, roughnessMap: deriveRoughness(map, minRough, maxRough),
    bumpMap: map, bumpScale, envMapIntensity,
  })
  applyArchitecturalFinish(material, mode)
  grain.set(material, metres)
  return material
}

function makeBrushedMetalTexture() {
  const [canvas, ctx] = makeCanvas(128, 128)
  const rand = seeded(404)
  ctx.fillStyle = '#c4c4c4'
  ctx.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 240; i++) {
    const v = 160 + Math.floor(rand() * 72)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(0, rand() * 128, 128, 0.7 + rand() * 1.6)
  }
  return toTexture(canvas, false)
}

function makeStoneMaterial() {
  const size = 256
  const [canvas, ctx] = makeCanvas(size, size)
  const rand = seeded(1283)
  ctx.fillStyle = '#52504c'
  ctx.fillRect(0, 0, size, size)
  const rows = 8
  const rowH = size / rows
  const mortar = 2.2
  for (let row = 0; row < rows; row++) {
    const y = row * rowH
    const blocks = row % 2 === 0 ? 4 : 5
    let x = -((row * 37) % Math.floor(size / blocks))
    while (x < size) {
      const w = (size / blocks) * (0.82 + rand() * 0.36)
      const shade = 98 + Math.floor(rand() * 32)
      const warm = Math.floor((rand() - 0.42) * 10)
      const bx = x + mortar * 0.5, by = y + mortar * 0.5
      const bw = Math.max(8, w - mortar), bh = rowH - mortar
      const drawBlock = (ox: number) => {
        ctx.fillStyle = `rgb(${shade + warm},${shade + Math.floor(warm * 0.5)},${shade - Math.floor(warm * 0.4)})`
        ctx.fillRect(bx + ox, by, bw, bh)
        ctx.fillStyle = 'rgba(255,252,245,0.09)'
        ctx.fillRect(bx + ox, by, bw, 1.8)
        ctx.fillStyle = 'rgba(18,20,24,0.14)'
        ctx.fillRect(bx + ox, by + bh - 1.8, bw, 1.8)
        for (let s = 0; s < 8; s++) {
          const sx = bx + ox + rand() * Math.max(2, bw - 10)
          const sy = by + 2 + rand() * Math.max(2, bh - 4)
          ctx.fillStyle = rand() > 0.45 ? 'rgba(255,250,240,0.06)' : 'rgba(24,26,30,0.08)'
          ctx.fillRect(sx, sy, Math.min(6 + rand() * 14, bx + ox + bw - sx), 1.5)
        }
      }
      drawBlock(0)
      if (bx < 0) drawBlock(size)
      if (bx + bw > size) drawBlock(-size)
      x += w
    }
  }
  const map = toTexture(canvas, true)
  const material = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.025, roughness: 0.86, envMapIntensity: 0.72,
  })
  applyArchitecturalFinish(material, 'stone')
  grain.set(material, 2.2)
  return material
}

function makePlasterMaterial() {
  const size = 128
  const [canvas, ctx] = makeCanvas(size, size)
  const rand = seeded(389)
  ctx.fillStyle = '#e7e0d2'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 140; i++) {
    ctx.save()
    ctx.translate(rand() * size, rand() * size)
    ctx.rotate((rand() - 0.5) * 0.8)
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.08)' : 'rgba(130,118,98,0.06)'
    ctx.beginPath()
    ctx.ellipse(0, 0, 8 + rand() * 18, 4 + rand() * 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  const map = toTexture(canvas, true)
  const material = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.008, roughness: 0.91, envMapIntensity: 0.55,
  })
  applyArchitecturalFinish(material, 'plaster')
  grain.set(material, 2.4)
  return material
}

function makeSlateMaterial() {
  const size = 256
  const [canvas, ctx] = makeCanvas(size, size)
  const rand = seeded(71057)
  ctx.fillStyle = '#363c43'
  ctx.fillRect(0, 0, size, size)
  const rows = 8, cols = 6, rh = size / rows, cw = size / cols
  for (let r = 0; r < rows; r++) {
    const y = r * rh, shift = (r % 2) * (cw * 0.5)
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + shift, v = 54 + Math.floor(rand() * 20)
      ctx.fillStyle = `rgb(${v},${v + 5},${v + 11})`
      ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2)
      ctx.fillStyle = 'rgba(14,17,22,0.42)'
      ctx.fillRect(x, y + rh - 2.5, cw, 2.5)
      ctx.fillStyle = 'rgba(180,196,214,0.08)'
      ctx.fillRect(x + 1, y + 1, cw - 2, 2)
    }
  }
  const map = toTexture(canvas, true)
  const material = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.022, roughness: 0.72, metalness: 0.08, envMapIntensity: 0.9,
  })
  grain.set(material, 2.0)
  return material
}

function makeChaletWindowMaterial() {
  const [canvas, ctx] = makeCanvas(128, 160)
  const bg = ctx.createLinearGradient(0, 0, 0, 160)
  bg.addColorStop(0, '#1c2026'); bg.addColorStop(0.45, '#2b2d30')
  bg.addColorStop(0.82, '#493c2e'); bg.addColorStop(1, '#584836')
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 160)
  for (const side of [-1, 1]) {
    const gx = side < 0 ? 0 : 128
    const grad = ctx.createLinearGradient(gx, 0, gx - side * 38, 0)
    grad.addColorStop(0, 'rgba(225,216,198,0.34)'); grad.addColorStop(1, 'rgba(215,204,186,0)')
    ctx.fillStyle = grad; ctx.fillRect(side < 0 ? 0 : 90, 0, 38, 160)
  }
  ctx.fillStyle = 'rgba(10,12,16,0.42)'; ctx.fillRect(0, 0, 128, 22)
  return new THREE.MeshStandardMaterial({
    map: toTexture(canvas, true, false), roughness: 0.22, metalness: 0.18, envMapIntensity: 1.25,
  })
}

let cachedContactMaterial: THREE.MeshBasicMaterial | null = null
function getContactMaterial() {
  if (cachedContactMaterial) return cachedContactMaterial
  const [canvas, ctx] = makeCanvas(256, 128)
  const img = ctx.createImageData(256, 128)
  const d = img.data
  for (let y = 0; y < 128; y++) {
    const v = (y + 0.5) / 128
    const dy = Math.abs(v - 0.5) * 2
    const endFade = THREE.MathUtils.smoothstep(Math.min(v, 1 - v), 0.0, 0.09)
    for (let x = 0; x < 256; x++) {
      let alpha = 0
      if (x < 128) {
        const dx = Math.abs((x + 0.5) / 128 - 0.5) * 2
        const r = Math.pow(Math.pow(dx, 2.6) + Math.pow(dy, 2.6), 1 / 2.6)
        alpha = Math.pow(Math.max(0, 1 - r), 1.85) * 0.94
      } else {
        const t = (x - 128 + 0.5) / 128
        alpha = Math.pow(Math.max(0, 1 - t), 2.0) * endFade * 0.64
      }
      const idx = (y * 256 + x) * 4
      d[idx] = d[idx + 1] = d[idx + 2] = 255
      d[idx + 3] = Math.round(alpha * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  const mat = new THREE.MeshBasicMaterial({
    map: toTexture(canvas, false, false), color: 0x161c24, transparent: true, opacity: 0.34,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  noShadowCast.add(mat)
  cachedContactMaterial = mat
  return mat
}

export async function loadSurfaces() {
  const [timber, concrete, paving, planks] = await Promise.all([
    surface('timber', 1.8, 0xfaf5ed, 'timber', 0.58, 0.88, 0.018, 0.78),
    surface('concrete', 2.25, 0xdedcd6, 'concrete', 0.74, 0.95, 0.018, 0.72),
    surface('paving', 1.85, 0xe4e3de, 'paving', 0.66, 0.94, 0.018, 0.84),
    surface('planks', 1.65, 0xebe6de, 'planks', 0.66, 0.93, 0.022, 0.80),
  ])

  const timberDark = new THREE.MeshStandardMaterial({
    map: timber.map, color: 0x6c5340, roughness: 1, roughnessMap: timber.roughnessMap,
    bumpMap: timber.bumpMap, bumpScale: 0.02, envMapIntensity: 0.65,
  })
  applyArchitecturalFinish(timberDark, 'timberDark')
  grain.set(timberDark, 1.8)

  const brushed = makeBrushedMetalTexture()
  return {
    timber,
    timberDark,
    concrete,
    paving,
    planks,
    stone: makeStoneMaterial(),
    plaster: makePlasterMaterial(),
    slate: makeSlateMaterial(),
    chaletWindow: makeChaletWindowMaterial(),
    steel: new THREE.MeshStandardMaterial({
      color: 0x30383e, metalness: 0.62, roughness: 0.52,
      roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.0025, envMapIntensity: 1.05,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xc5cbca, metalness: 0.84, roughness: 0.36,
      roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.002, envMapIntensity: 1.15,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: 0xbe9a55, metalness: 0.78, roughness: 0.38,
      roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.0025, envMapIntensity: 1.15,
    }),
    red: new THREE.MeshStandardMaterial({ color: 0xd9251b, roughness: 0.32, metalness: 0.14, envMapIntensity: 1.05 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xa6c4ce, transparent: true, opacity: 0.20, roughness: 0.05, metalness: 0.08,
      reflectivity: 0.9, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.5,
      side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
    }),
    light: new THREE.MeshBasicMaterial({ color: 0xfff1d4 }),
  }
}

export type Surfaces = Awaited<ReturnType<typeof loadSurfaces>>

// The long decks share a plank scan. Cut strips from inside its nine boards
// and stagger the ends in local metres instead of repeating every joint.
export function decking(s: Surfaces, along: 'x' | 'z' = 'z', tint = 0xffe5c5) {
  const floor = s.planks.clone()
  floor.color.setHex(tint)
  floor.bumpScale = .012
  floor.customProgramCacheKey = () => `deck-${along}`
  floor.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 deck;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      deck = position.${along === 'x' ? 'zx' : 'xz'};
      vBumpMapUv = vec2(deck.y*.47,deck.x/1.449);
      vRoughnessMapUv = vBumpMapUv;
    `)
    shader.fragmentShader = 'varying vec2 deck;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      float row = floor(deck.x/.161);
      vec2 plank = vec2(deck.x/.161, deck.y/3.34+fract(row*.38197));
      vec2 corner = fract(plank);
      float id = fract(sin(row*37.31+floor(plank.y)*73.19)*3245.34);
      vec2 st = vec2(deck.y*.47,plank.x/9.);
      vec2 dx = dFdx(st), dy = dFdy(st);
      vec2 strip = vec2(st.x+id,(floor(id*9.)+.21+.58*corner.x)/9.);
      vec3 grain = textureGrad(map,strip,dx,dy).rgb;
      vec2 edge = min(corner,1.-corner)*vec2(.161,3.34);
      float pixel = max(.0004,length(fwidth(deck)));
      float seam = 1.-smoothstep(0.,pixel+.002,min(edge.x,edge.y));
      float pin = 1.-smoothstep(.002,.006+pixel,length(edge-vec2(.032,.044)));
      float shade = 1.-(.89*seam+.84*pin)/(1.+pixel*95.);
      float salt = ${along === 'x' ? 'smoothstep(2.,5.7,abs(deck.x))' : 'smoothstep(2.,6.65,-deck.x)'};
      grain = mix(grain,vec3(dot(grain,vec3(.36,.5,.14))),salt*.56);
      diffuseColor.rgb *= grain*shade*(.84+.38*id+.19*salt);
    `)
  }
  return floor
}

export function wornPaving(s: Surfaces) {
  const material = s.paving
  const finish = material.onBeforeCompile.bind(material)
  material.customProgramCacheKey = () => 'station-wear'
  material.onBeforeCompile = (shader,renderer) => {
    finish(shader,renderer)
    shader.uniforms.aggregate = { value: s.concrete.map }
    shader.fragmentShader = 'uniform sampler2D aggregate;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 p = vArchPos.xz;
        float chip = texture2D(aggregate,p*.81).r-.22;
        float runoff = texture2D(aggregate,mat2(.6,.8,-.8,.6)*p*.134).g-.22;
        float scuff = smoothstep(.012,.072,.7*chip+runoff);
        float traffic = (1.-smoothstep(.45,2.32,abs(p.y+.33*sin(p.x*1.72))))*step(p.x,-2.);
        vec3 sand = mix(vec3(.85,.81,.745),vec3(.54,.54,.56),scuff);
        diffuseColor.rgb *= (1.+chip*1.52+runoff*.8)*mix(sand,vec3(1.02,1.01,1.),.36+.42*traffic);
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor-.085*traffic-.18*scuff,.59,.94);
      `)
  }
}

type Point = [number, number, number]
type Finish = THREE.Material | number
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, envMapIntensity: .72 })

export function frame(cx: number, cy: number, cz: number, yaw = 0) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw)
  return (lx: number, ly: number, lz: number): Point => [
    cx + lx * cos + lz * sin, cy + ly, cz - lx * sin + lz * cos,
  ]
}

// Both departure halls share the same two-track clearance. Leave the slots
// above the hangers open and support the sign between the two tracks.
export function bayEntrance(kit: Architecture, s: Surfaces, name: THREE.Material, z: number, height: number) {
  const beamY = height-.68
  kit.box(s.steel,5.4,beamY,z,6.19,1.31,.33)
  kit.box(s.red,5.4,beamY-.56,z+.17,6.16,.095,.033)
  kit.panel(name,5.4,beamY+.057,z+.17,5.08,.95)
  kit.box(s.metal,5.4,height-.021,z+.081,6.32,.091,.52)
  for (const side of [-1,1]) {
    const x = 5.4+side*2.77
    kit.box(s.steel,x,beamY*.5,z-.08,.25,beamY,.32)
    kit.box(s.metal,x,.14,z-.08,.44,.28,.49)
    kit.beam(s.steel,[x,beamY-2.02,z],[x-side*1.64,beamY-.62,z],.141,.218)
    kit.beam(s.steel,[x,beamY-2.02,z],[x,beamY-.62,z-1.81],.14,.19)
    kit.box(s.light,x-side*.13,beamY-.74,z+.12,.67,.083,.16)
    for (const h of [.54,1.03]) kit.rod(0xe2ad36,[x,h,z+.12],[5.4,h,z+.12],.031,8)
  }
  kit.box(s.steel,5.4,.54,z+.12,.06,1.06,.074)
  for (const tx of [0,10.8]) {
    kit.box(0x333231,tx,-1.794,z-2.82,3.91,.06,5.87)
    for (const side of [-1,1]) {
      const x = tx+side*1.47
      kit.box(s.steel,x,-1.71,z-2.8,.15,.12,5.8)
      for (let i=0;i<6;i++) kit.box(s.metal,x,-1.652,z-.94*i,.29,.044,.14)
    }
  }
}

export function addBicycle(kit: Architecture, x: number, y: number, z: number, angle: number, paint: number) {
  const point = frame(x,y,z,angle)
  for (const dx of [-.51,.51]) {
    const rim = (j: number) => point(dx+.345*Math.cos(j*Math.PI/7),.364+.345*Math.sin(j*Math.PI/7),0)
    for (let i=0;i<14;i++) {
      kit.beam(0x202529,rim(i),rim(i+1),.043)
      if (i%2===0) kit.beam(0x84878b,rim(i),point(dx,.364,0),.011)
    }
  }
  const crank = point(-.1,.36,0), rear = point(-.51,.364,0), seat = point(-.22,.87,0), bar = point(.35,.85,0)
  for (const [a,b] of [[rear,crank],[crank,seat],[seat,rear],[bar,crank],[seat,bar],[point(.51,.364,0),bar]]) {
    kit.beam(paint,a,b,.044)
  }
  kit.beam(0x20252b,seat,point(-.25,.97,0),.034)
  kit.box(0x4c3121,...point(-.24,.98,0),.25,.07,.14,0,angle)
  kit.beam(0x20252b,bar,point(.35,1.084,0),.038)
  kit.beam(0x20252b,point(.35,1.084,-.29),point(.35,1.084,.29),.035)
  kit.contactPad(x,y+.012,z,1.85,.31,angle)
}

export interface SignOptions {
  roughness?: number
  metalness?: number
  emissive?: number
  castShadow?: boolean
}

export function sign(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  options?: SignOptions,
) {
  const [canvas, ctx] = makeCanvas(width, height)
  draw(ctx)
  const map = toTexture(canvas, true, false)
  const emissive = options?.emissive ?? 0.20
  const mat = new THREE.MeshStandardMaterial({
    map, alphaTest: 0.35, roughness: options?.roughness ?? 0.42, metalness: options?.metalness ?? 0.14,
    envMapIntensity: 0.9, emissiveMap: emissive > 0 ? map : null,
    emissive: new THREE.Color(emissive > 0 ? 0xffffff : 0x000000), emissiveIntensity: emissive,
  })
  if (!options?.castShadow) noShadowCast.add(mat)
  return mat
}

/** Batch static station parts by surface, including one vertex-coloured batch for painted details. */
export class Architecture {
  private readonly batches = new Map<THREE.Material, THREE.BufferGeometry[]>()

  private add(finish: Finish, shape: THREE.BufferGeometry, x: number, y: number, z: number, rotation: THREE.Quaternion) {
    const material = typeof finish === 'number' ? paint : finish
    const points = shape.getAttribute('position')
    const size = grain.get(material)
    if (size) {
      // Project box faces before rotating them, so a vertical beam carries the grain with it.
      const normal = shape.getAttribute('normal')
      const uv = shape.getAttribute('uv')
      for (let i = 0; i < points.count; i++) {
        const u = Math.abs(normal.getX(i)) > .5 ? points.getZ(i) : points.getX(i)
        const v = Math.abs(normal.getY(i)) > .5 ? -points.getZ(i) : points.getY(i)
        uv.setXY(i, (u + x + z) / size, (v + y - z) / size)
      }
    }
    if (typeof finish === 'number') {
      const rgb = new THREE.Color(finish)
      const colors = new Float32Array(points.count * 3)
      for (let i = 0; i < points.count; i++) rgb.toArray(colors, i * 3)
      shape.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    shape.applyQuaternion(rotation).translate(x, y, z)
    const batch = this.batches.get(material)
    if (batch) batch.push(shape)
    else this.batches.set(material, [shape])
  }

  box(m: Finish, x: number, y: number, z: number, width: number, height: number, depth: number, rx = 0, ry = 0, rz = 0) {
    this.add(m, new THREE.BoxGeometry(width, height, depth), x, y, z,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')))
  }

  panel(m: Finish, x: number, y: number, z: number, width: number, height: number, yaw = 0) {
    this.add(m, new THREE.PlaneGeometry(width, height), x, y, z,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)))
  }

  beam(m: Finish, a: Point, b: Point, width: number, height = width) {
    const [x, y, z] = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), .5)
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    this.box(m, x, y, z, d.length(), height, width, 0, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)))
  }

  rod(m: Finish, a: Point, b: Point, radius: number, segments = 8) {
    const start = new THREE.Vector3(...a)
    const end = new THREE.Vector3(...b)
    const direction = end.clone().sub(start)
    const shape = new THREE.CylinderGeometry(radius, radius, direction.length(), segments)
    const mid = start.lerp(end, .5)
    this.add(m, shape, mid.x, mid.y, mid.z, new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, direction.normalize()))
  }

  contactPad(x: number, y: number, z: number, width: number, depth: number, yaw = 0) {
    const shape = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
    const uv = shape.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.01 + uv.getX(i) * 0.48, 0.01 + uv.getY(i) * 0.98)
    this.add(getContactMaterial(), shape, x, y, z, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)))
  }

  contactStrip(x: number, y: number, z: number, reach: number, length: number, yaw = 0) {
    const shape = new THREE.PlaneGeometry(reach, length).rotateX(-Math.PI / 2)
    const uv = shape.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.505 + uv.getX(i) * 0.485, 0.01 + uv.getY(i) * 0.98)
    this.add(getContactMaterial(), shape, x, y, z, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)))
  }

  finish() {
    const group = new THREE.Group()
    for (const [material, parts] of this.batches) {
      const geometry = mergeGeometries(parts)
      if (!geometry) throw new Error('Cannot merge station geometry.')
      const mesh = new THREE.Mesh(geometry, material)
      const isTransparent = material.transparent
      const isUnlit = material instanceof THREE.MeshBasicMaterial
      mesh.castShadow = !isTransparent && !isUnlit && !noShadowCast.has(material)
      mesh.receiveShadow = !isTransparent && !isUnlit
      if (isTransparent && !isUnlit) mesh.renderOrder = 2
      group.add(mesh)
    }
    this.batches.clear()
    return group
  }
}
