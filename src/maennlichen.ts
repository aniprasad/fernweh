import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Architecture, type Surfaces, sign } from './architecture'

const TAU = Math.PI * 2
const FONT = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif'

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function drawSwissCross(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.fillStyle = '#d8261c'
  ctx.fillRect(cx - size / 2, cy - size / 2, size, size)
  const armW = size * 0.2
  const armL = size * 0.62
  ctx.fillStyle = '#f5f4f0'
  ctx.fillRect(cx - armW / 2, cy - armL / 2, armW, armL)
  ctx.fillRect(cx - armL / 2, cy - armW / 2, armL, armW)
}

function drawGondolaIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = Math.max(2, size * 0.065)
  ctx.beginPath()
  ctx.moveTo(cx - size * 0.5, cy - size * 0.42)
  ctx.lineTo(cx + size * 0.5, cy - size * 0.24)
  ctx.moveTo(cx, cy - size * 0.33)
  ctx.lineTo(cx, cy - size * 0.08)
  ctx.stroke()
  const w = size * 0.66
  const h = size * 0.46
  ctx.beginPath()
  ctx.roundRect(cx - w / 2, cy - size * 0.08, w, h, size * 0.08)
  ctx.fill()
  ctx.fillStyle = '#1d2428'
  ctx.fillRect(cx - w * 0.36, cy - size * 0.01, w * 0.31, h * 0.48)
  ctx.fillRect(cx + w * 0.05, cy - size * 0.01, w * 0.31, h * 0.48)
}

function drawCornerRivets(ctx: CanvasRenderingContext2D, w: number, h: number, inset = 16, col = 'rgba(220,226,232,0.42)') {
  ctx.fillStyle = col
  for (const x of [inset, w - inset]) for (const y of [inset, h - inset]) {
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill()
  }
}

function createSigns() {
  const txt = (ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, color: string) => {
    ctx.fillStyle = color; ctx.font = font; ctx.fillText(s, x, y)
  }
  const arrowDown = (ctx: CanvasRenderingContext2D, cx: number, top: number, bot: number, w: number) => {
    ctx.strokeStyle = '#f3f1ea'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(cx, top); ctx.lineTo(cx, bot)
    ctx.moveTo(cx - w, bot - w); ctx.lineTo(cx, bot + 2); ctx.lineTo(cx + w, bot - w)
    ctx.stroke()
  }

  const wallBoard = sign(1024, 512, ctx => {
    ctx.fillStyle = '#1b2126'; ctx.fillRect(0, 0, 1024, 512)
    ctx.fillStyle = '#242c32'; ctx.fillRect(18, 18, 988, 476)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(18, 18, 988, 10)
    ctx.strokeStyle = 'rgba(210,220,226,0.18)'; ctx.lineWidth = 2; ctx.strokeRect(20, 20, 984, 472)
    drawCornerRivets(ctx, 1024, 512, 34)
    drawSwissCross(ctx, 118, 126, 92)
    txt(ctx, 'Männlichen', 194, 134, `700 76px ${FONT}`, '#f3f1ea')
    txt(ctx, '2 230 m ü. M.', 196, 186, `500 40px ${FONT}`, '#c8d0d2')
    txt(ctx, 'BERGSTATION LUFTSEILBAHN WENGEN–MÄNNLICHEN (LWM)', 74, 250, `500 24px ${FONT}`, '#9aa7ab')
    ctx.fillStyle = '#3f4b51'; ctx.fillRect(74, 275, 876, 2)
    ctx.strokeStyle = '#d8261c'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(100, 412); ctx.quadraticCurveTo(330, 386, 510, 316); ctx.stroke()
    for (const [px, py] of [[100, 412], [510, 316]]) {
      ctx.fillStyle = '#f3f1ea'; ctx.beginPath(); ctx.arc(px, py, 8, 0, TAU); ctx.fill()
    }
    txt(ctx, 'Wengen', 80, 456, `600 26px ${FONT}`, '#e7e5de')
    txt(ctx, '1 283 m', 194, 456, `500 22px ${FONT}`, '#9aa7ab')
    txt(ctx, 'Männlichen  2 230 m', 376, 360, `600 26px ${FONT}`, '#e7e5de')
    txt(ctx, 'Panorama-Terrasse', 640, 336, `600 25px ${FONT}`, '#c8d0d2')
    txt(ctx, 'Eiger · Mönch · Jungfrau', 640, 372, `400 22px ${FONT}`, '#9aa7ab')
    txt(ctx, 'Royal Walk  25 min', 640, 408, `400 22px ${FONT}`, '#9aa7ab')
    txt(ctx, 'Kleine Scheidegg  1 h 30', 640, 444, `400 22px ${FONT}`, '#9aa7ab')
  }, { roughness: 0.30, metalness: 0.12, emissive: 0.34 })

  const exitWayfinding = sign(1024, 192, ctx => {
    ctx.fillStyle = '#1d2327'; ctx.fillRect(0, 0, 1024, 192)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(0, 0, 14, 192)
    ctx.strokeStyle = 'rgba(215,222,228,0.18)'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, 1016, 184)
    drawSwissCross(ctx, 84, 96, 84)
    txt(ctx, 'Männlichen', 152, 92, `700 54px ${FONT}`, '#f3f1ea')
    txt(ctx, '2 230 m', 154, 138, `500 32px ${FONT}`, '#b9c3c6')
    ctx.fillStyle = '#364146'; ctx.fillRect(528, 32, 3, 128)
    txt(ctx, 'Panorama', 572, 112, `600 46px ${FONT}`, '#f3f1ea')
    arrowDown(ctx, 914, 52, 134, 34)
  }, { roughness: 0.28, metalness: 0.10, emissive: 0.36 })

  const returnWayfinding = sign(1024, 192, ctx => {
    ctx.fillStyle = '#1d2327'; ctx.fillRect(0, 0, 1024, 192)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(0, 0, 1024, 10)
    drawGondolaIcon(ctx, 104, 104, 92, '#f3f1ea')
    txt(ctx, 'Wengen', 184, 96, `700 56px ${FONT}`, '#f3f1ea')
    txt(ctx, 'Luftseilbahn  ·  1 283 m', 186, 142, `500 30px ${FONT}`, '#b9c3c6')
    ctx.fillStyle = '#d8261c'; ctx.fillRect(838, 36, 144, 120)
    arrowDown(ctx, 910, 62, 130, 28)
  }, { roughness: 0.30, metalness: 0.12, emissive: 0.30 })

  const stationBrow = sign(1024, 160, ctx => {
    const grad = ctx.createLinearGradient(0, 0, 0, 160)
    grad.addColorStop(0, '#242b30'); grad.addColorStop(1, '#1b2125')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 160)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(0, 148, 1024, 12)
    drawCornerRivets(ctx, 1024, 148, 18)
    drawSwissCross(ctx, 84, 76, 72)
    txt(ctx, 'MÄNNLICHEN', 152, 100, `700 62px ${FONT}`, '#f3f1ea')
    txt(ctx, '2 230 m', 782, 98, `500 44px ${FONT}`, '#c8d1d4')
  }, { roughness: 0.38, metalness: 0.16, emissive: 0.18 })

  const departure = sign(512, 224, ctx => {
    ctx.fillStyle = '#181e22'; ctx.fillRect(0, 0, 512, 224)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(0, 0, 512, 12)
    ctx.strokeStyle = 'rgba(210,220,226,0.16)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, 504, 216)
    drawGondolaIcon(ctx, 64, 76, 56, '#f3f1ea')
    txt(ctx, 'Wengen', 118, 86, `700 42px ${FONT}`, '#f3f1ea')
    txt(ctx, '1 283 m  ·  Talstation', 118, 120, `500 24px ${FONT}`, '#9aa7ab')
    ctx.fillStyle = '#273137'; ctx.fillRect(28, 144, 456, 54)
    txt(ctx, 'Abfahrt  ·  Bahnsteig 1', 48, 180, `600 26px ${FONT}`, '#ffd670')
  }, { roughness: 0.28, metalness: 0.10, emissive: 0.36 })

  const panoramaGuide = sign(1024, 280, ctx => {
    const bg = ctx.createLinearGradient(0, 0, 0, 280)
    bg.addColorStop(0, '#22282d'); bg.addColorStop(1, '#1a2024')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1024, 280)
    // Subtle brushed-bronze anodized grain across orientation plaque
    for (let y = 0; y < 280; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(220,198,145,0.025)' : 'rgba(0,0,0,0.03)'
      ctx.fillRect(0, y, 1024, 1.5)
    }
    ctx.strokeStyle = '#c9a966'; ctx.lineWidth = 5; ctx.strokeRect(10, 10, 1004, 260)
    ctx.strokeStyle = 'rgba(201,169,102,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(19, 19, 986, 242)
    drawCornerRivets(ctx, 1024, 280, 28, '#c9a966')
    // Subtle azimuth degree tick marks along lower compass rule
    ctx.fillStyle = 'rgba(201,169,102,0.45)'
    for (let tx = 48; tx <= 976; tx += 24) {
      const major = (tx - 48) % 96 === 0
      ctx.fillRect(tx, 210, 1.5, major ? 10 : 5)
    }
    const ridge: [number, number][] = [
      [34, 198], [92, 162], [136, 124], [174, 156], [238, 148], [292, 106],
      [344, 144], [414, 134], [478, 78], [534, 128], [608, 88], [662, 128],
      [744, 72], [804, 126], [872, 136], [926, 112], [990, 188],
    ]
    const ridgeFill = ctx.createLinearGradient(0, 70, 0, 210)
    ridgeFill.addColorStop(0, '#364148'); ridgeFill.addColorStop(1, '#232b30')
    ctx.fillStyle = ridgeFill
    ctx.beginPath(); ctx.moveTo(34, 210)
    for (const [rx, ry] of ridge) ctx.lineTo(rx, ry)
    ctx.lineTo(990, 210); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#dfca8f'; ctx.lineWidth = 3
    ctx.beginPath()
    ridge.forEach(([rx, ry], i) => (i === 0 ? ctx.moveTo(rx, ry) : ctx.lineTo(rx, ry)))
    ctx.stroke()
    const peaks: [number, number, string, string][] = [
      [136, 124, 'Wetterhorn', '3 692 m'], [292, 106, 'Schreckhorn', '4 078 m'],
      [478, 78, 'Eiger', '3 967 m'], [608, 88, 'Mönch', '4 107 m'],
      [744, 72, 'Jungfrau', '4 158 m'], [926, 112, 'Breithorn', '3 780 m'],
    ]
    ctx.textAlign = 'center'
    for (const [px, py, name, elev] of peaks) {
      ctx.strokeStyle = 'rgba(223,202,143,0.58)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(px, 56); ctx.stroke()
      ctx.fillStyle = '#dfca8f'; ctx.beginPath(); ctx.arc(px, py, 3.5, 0, TAU); ctx.fill()
      txt(ctx, name, px, 42, `700 22px ${FONT}`, '#f5f1e6')
      txt(ctx, elev, px, 236, `500 17px ${FONT}`, '#caa966')
    }
    ctx.textAlign = 'left'
    txt(ctx, 'PANORAMA  MÄNNLICHEN  2 230 m', 34, 259, `600 18px ${FONT}`, '#a5b2b6')
    ctx.textAlign = 'right'
    txt(ctx, 'O  ·  SO  ·  S', 990, 259, `600 18px ${FONT}`, '#dfca8f')
  }, { roughness: 0.44, metalness: 0.28, emissive: 0.16 })

  const trailBlade = (title: string, time: string, rightArrow: boolean) => sign(512, 112, ctx => {
    ctx.fillStyle = '#ebc01b'; ctx.fillRect(0, 0, 512, 112)
    ctx.strokeStyle = '#242014'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 508, 108)
    const tipX = rightArrow ? 434 : 0
    ctx.fillStyle = '#f5f4f0'; ctx.fillRect(tipX, 4, 74, 104)
    ctx.fillStyle = '#d8261c'; ctx.fillRect(tipX, 4, 74, 34); ctx.fillRect(tipX, 74, 74, 34)
    ctx.textAlign = rightArrow ? 'left' : 'right'
    const tx = rightArrow ? 26 : 486
    txt(ctx, title, tx, 50, `700 30px ${FONT}`, '#181814')
    txt(ctx, time, tx, 88, `600 26px ${FONT}`, '#181814')
  }, { roughness: 0.40, metalness: 0.14, emissive: 0.12 })

  return {
    wallBoard, exitWayfinding, returnWayfinding, stationBrow, departure, panoramaGuide,
    trailGipfel: trailBlade('Männlichen Gipfel', '25 min', true),
    trailGipfelBack: trailBlade('Männlichen Gipfel', '25 min', false),
    trailScheidegg: trailBlade('Kleine Scheidegg', '1 h 30', true),
    trailScheideggBack: trailBlade('Kleine Scheidegg', '1 h 30', false),
  }
}

function addCableRail(
  kit: Architecture, s: Surfaces, x1: number, z1: number, x2: number, z2: number,
  footLights = false, includeStartPost = true, includeEndPost = true,
) {
  const dx = x2 - x1
  const dz = z2 - z1
  const len = Math.hypot(dx, dz)
  const yaw = Math.atan2(-dz, dx)
  const mx = (x1 + x2) * 0.5
  const mz = (z1 + z2) * 0.5
  const nx = dx / len
  const nz = dz / len
  // Warm oiled timber top cap (grain runs along rail) + brushed sub-rail + low steel toe curb
  kit.box(s.timber, mx, 1.032, mz, len + 0.06, 0.044, 0.082, 0, yaw)
  kit.box(s.metal, mx, 0.996, mz, len + 0.04, 0.022, 0.032, 0, yaw)
  kit.box(s.steel, mx, 0.048, mz, len + 0.04, 0.076, 0.036, 0, yaw)
  for (const ry of [0.21, 0.41, 0.61, 0.81]) {
    kit.rod(s.metal, [x1, ry, z1], [x2, ry, z2], 0.007, 6)
    if (includeStartPost) kit.rod(s.metal, [x1 + nx * 0.02, ry, z1 + nz * 0.02], [x1 + nx * 0.10, ry, z1 + nz * 0.10], 0.012, 4)
    if (includeEndPost) kit.rod(s.metal, [x2 - nx * 0.10, ry, z2 - nz * 0.10], [x2 - nx * 0.02, ry, z2 - nz * 0.02], 0.012, 4)
  }
  const bays = Math.max(1, Math.round(len / 2.05))
  for (let i = 0; i <= bays; i++) {
    if (i === 0 && !includeStartPost) continue
    if (i === bays && !includeEndPost) continue
    const t = i / bays
    const px = x1 + dx * t
    const pz = z1 + dz * t
    kit.box(s.steel, px, 0.49, pz, 0.042, 1.0, 0.066, 0, yaw)
    // Bolted deck-edge base gusset flange & underside handrail saddle bracket
    kit.box(s.steel, px, 0.014, pz, 0.10, 0.026, 0.115, 0, yaw)
    kit.box(s.steel, px, 0.985, pz, 0.068, 0.024, 0.082, 0, yaw)
    kit.box(s.steel, px, -0.09, pz, 0.07, 0.16, 0.11, 0, yaw)
    if (footLights && i < bays && i % 2 === 0) {
      const lx = x1 + dx * ((i + 0.5) / bays)
      const lz = z1 + dz * ((i + 0.5) / bays)
      // Recessed brushed-steel step-light housing framing the warm diffuser
      kit.box(s.steel, lx, 0.048, lz, 0.34, 0.042, 0.048, 0, yaw)
      kit.box(s.light, lx, 0.044, lz, 0.27, 0.019, 0.052, 0, yaw)
    }
  }
}

function buildSwissFlag(x: number, yBase: number, z: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create the summit flag.')
  ctx.fillStyle = '#d6231a'; ctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 256; i += 4) {
    ctx.fillStyle = i % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)'
    ctx.fillRect(0, i, 256, 2)
  }
  ctx.fillStyle = '#f5f4ef'
  ctx.fillRect(104, 48, 48, 160); ctx.fillRect(48, 104, 160, 48)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
  const size = 1.26
  const geo = new THREE.PlaneGeometry(size, size, 16, 10)
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  function update(time: number) {
    const breeze = time * 3.1 + Math.sin(time * 1.84) * .52
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i)
      const v = uv.getY(i)
      const wave = u * (.09 * Math.sin(u * 5.6 + v * 1.3 - breeze) + .03 * Math.sin(u * 10.4 - v * 2.1 - breeze * 1.6))
      pos.setXYZ(i, u * size + .048, (v - .5) * size - .05 * u * u + wave * .24, wave)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
  update(0)
  const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map, emissiveMap: map, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.22,
    roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide,
  }))
  flag.position.set(x, yBase, z)
  flag.rotation.y = 1.18
  flag.castShadow = flag.receiveShadow = true
  return { flag, update }
}

function makeMeadowSoilMaterial(): THREE.MeshStandardMaterial {
  const rand = seeded(918)
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')!
  // Rich high-alpine turf, mossy peat & Bernese limestone scree verge (organic patches, not noisy static)
  ctx.fillStyle = '#3f502a'; ctx.fillRect(0, 0, 512, 512)
  const patches = ['#31411f', '#4c5f32', '#566a38', '#443e2e', '#384825', '#5b584b']
  for (let i = 0; i < 160; i++) {
    const x = rand() * 512; const y = rand() * 512
    const rx = 18 + rand() * 48; const ry = 12 + rand() * 34
    ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI)
    ctx.fillStyle = patches[Math.floor(rand() * patches.length)]
    ctx.globalAlpha = 0.35 + rand() * 0.35
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill()
    ctx.restore()
  }
  ctx.globalAlpha = 1
  // Clumped limestone scree pebbles & alpine dry-turf wisps
  for (let i = 0; i < 420; i++) {
    const x = rand() * 512; const y = rand() * 512
    const s = 2 + rand() * 5
    ctx.fillStyle = rand() < 0.35 ? '#7c7b72' : rand() < 0.7 ? '#2c381c' : '#65783f'
    ctx.beginPath(); ctx.ellipse(x, y, s, s * (0.5 + rand() * 0.5), rand() * Math.PI, 0, TAU); ctx.fill()
  }
  // Darker moisture/earth shading along top & bottom edges adjacent to stone curbs
  for (const edge of [0, 512]) {
    const g = ctx.createLinearGradient(0, edge, 0, edge === 0 ? 64 : 448)
    g.addColorStop(0, 'rgba(20,26,14,0.48)'); g.addColorStop(1, 'rgba(20,26,14,0)')
    ctx.fillStyle = g; ctx.fillRect(0, edge === 0 ? 0 : 448, 512, 64)
  }
  const map = new THREE.CanvasTexture(c)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(4.5, 1)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.032, roughness: 0.96, envMapIntensity: 0.5 })
}

function buildAlpineRocks(): THREE.Mesh {
  const rand = seeded(2230)
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')!
  // Weathered Bernese Oberland alpine limestone with pale grey-buff strata, dark fissures & subtle lichen
  ctx.fillStyle = '#737671'; ctx.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 5) {
    const v = 98 + Math.floor(rand() * 40)
    ctx.fillStyle = `rgb(${v},${v + 2},${v - 1})`
    ctx.fillRect(0, y, 256, 3 + rand() * 4)
  }
  // Crisp geological bedding cracks
  ctx.strokeStyle = 'rgba(34,37,35,0.45)'; ctx.lineWidth = 1.6
  for (let k = 0; k < 28; k++) {
    const y0 = rand() * 256
    ctx.beginPath(); ctx.moveTo(0, y0)
    ctx.quadraticCurveTo(128, y0 + (rand() - 0.5) * 26, 256, y0 + (rand() - 0.5) * 18)
    ctx.stroke()
  }
  // Subtle alpine map-lichen patches (muted olive-sage & warm ochre)
  for (let i = 0; i < 42; i++) {
    const lx = rand() * 256; const ly = rand() * 256; const r = 4 + rand() * 11
    ctx.fillStyle = rand() < 0.65 ? 'rgba(116,128,76,0.34)' : 'rgba(168,150,82,0.26)'
    ctx.beginPath(); ctx.ellipse(lx, ly, r, r * (0.6 + rand() * 0.4), rand() * Math.PI, 0, TAU); ctx.fill()
  }
  const map = new THREE.CanvasTexture(c)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4

  // Clustered natural alpine limestone outcrops + smaller flanking scree rocks
  const placements: [number, number, number, number, number, number][] = [
    [-11.5, -0.34, 3.82, 0.52, 0.34, 0.42], [-12.05, -0.35, 3.50, 0.28, 0.20, 0.24],
    [-13.4, -0.34, 3.92, 0.46, 0.29, 0.38], [-14.8, -0.35, 3.08, 0.42, 0.26, 0.34],
    [-15.35, -0.36, 3.35, 0.26, 0.18, 0.24], [-16.6, -0.33, 4.00, 0.58, 0.38, 0.48],
    [-17.25, -0.35, 3.72, 0.34, 0.24, 0.29], [-18.4, -0.35, 3.16, 0.44, 0.28, 0.36],
    [-19.8, -0.36, 3.86, 0.30, 0.20, 0.26], [-20.5, -0.33, 3.98, 0.54, 0.36, 0.44],
    [-21.1, -0.35, 3.62, 0.32, 0.22, 0.27], [-22.2, -0.34, 3.24, 0.48, 0.30, 0.38],
    [-23.5, -0.34, 3.92, 0.50, 0.32, 0.42], [-23.85, -0.36, 3.45, 0.28, 0.19, 0.25],
  ]
  const parts: THREE.BufferGeometry[] = []
  for (const [cx, cy, cz, sx, sy, sz] of placements) {
    // Detail=1 faceted icosahedron gives sharp angular limestone planes rather than smooth blobby spheres
    const g = new THREE.IcosahedronGeometry(1, 1)
    const pos = g.getAttribute('position')
    const p1 = rand() * TAU; const p2 = rand() * TAU
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i); const vy = pos.getY(i); const vz = pos.getZ(i)
      const facet = 1 + 0.18 * Math.sin(vx * 3.7 + p1) * Math.cos(vz * 3.3 + p2) + 0.10 * Math.cos(vy * 4.2 + p1)
      const flatTop = vy > 0.45 ? 0.88 : 1.0
      pos.setXYZ(i, vx * sx * facet, vy * sy * facet * (vy < 0 ? 0.45 : flatTop), vz * sz * facet)
    }
    g.rotateY(rand() * TAU); g.translate(cx, cy, cz); g.computeVertexNormals()
    parts.push(g)
  }
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Cannot merge alpine rocks.')
  const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.045, roughness: 0.91, metalness: 0.02, envMapIntensity: 0.65,
  }))
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function buildAlpineFlora(): THREE.Mesh {
  const rand = seeded(4158)
  const c = document.createElement('canvas')
  c.width = 512; c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 512, 256)

  const drawTuft = (ox: number, withFlowers: boolean) => {
    for (let i = 0; i < 52; i++) {
      const bx = ox + 10 + rand() * 236
      const h = 95 + rand() * 145
      const lean = (rand() - 0.5) * 84
      const w = 1.9 + rand() * 3.0
      const grad = ctx.createLinearGradient(bx, 256, bx + lean, 256 - h)
      grad.addColorStop(0, '#223115')
      grad.addColorStop(0.55, rand() < 0.5 ? '#465d2c' : '#586e37')
      grad.addColorStop(1, rand() < 0.35 ? '#7c8a4b' : '#657c3d')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.moveTo(bx - w, 256)
      ctx.quadraticCurveTo(bx + lean * 0.45 - w * 0.4, 256 - h * 0.55, bx + lean, 256 - h)
      ctx.quadraticCurveTo(bx + lean * 0.45 + w * 0.4, 256 - h * 0.55, bx + w, 256)
      ctx.closePath(); ctx.fill()
    }
    if (!withFlowers) return
    // Authentic Bernese Oberland blooms: cobalt Enzian gentian, golden arnica, alpine white saxifrage, alpine aster
    const blooms = ['#2052c4', '#e5b528', '#f0ede0', '#b85074', '#265bd0']
    for (let f = 0; f < 13; f++) {
      const sx = ox + 28 + rand() * 200
      const sh = 115 + rand() * 108
      const lean = (rand() - 0.5) * 52
      const tx = sx + lean; const ty = 256 - sh
      ctx.strokeStyle = '#364b23'; ctx.lineWidth = 2.2
      ctx.beginPath(); ctx.moveTo(sx, 256); ctx.quadraticCurveTo(sx + lean * 0.4, 256 - sh * 0.5, tx, ty); ctx.stroke()
      const col = blooms[Math.floor(rand() * blooms.length)]
      const pr = 4.6 + rand() * 2.8
      ctx.fillStyle = col
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU + rand() * 0.25
        ctx.beginPath()
        ctx.ellipse(tx + Math.cos(a) * pr * 0.85, ty + Math.sin(a) * pr * 0.85, pr * 0.75, pr * 0.44, a, 0, TAU)
        ctx.fill()
      }
      ctx.fillStyle = col === '#e5b528' ? '#7a5210' : '#f4cf3e'
      ctx.beginPath(); ctx.arc(tx, ty, pr * 0.38, 0, TAU); ctx.fill()
    }
  }
  drawTuft(0, false)
  drawTuft(256, true)

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
  const parts: THREE.BufferGeometry[] = []
  // Organic clustered alpine grass & wildflower coverage hugging stone curbs and rock outcrops
  for (let i = 0; i < 92; i++) {
    const bx = -24.1 + rand() * 13.4
    const bz = 2.48 + rand() * 1.94
    const w = 0.42 + rand() * 0.22
    const h = 0.24 + rand() * 0.16
    const baseYaw = rand() * Math.PI
    const flowerCell = rand() < 0.46 ? 0.5 : 0
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(w, h)
      const uv = g.getAttribute('uv')
      for (let u = 0; u < uv.count; u++) uv.setX(u, uv.getX(u) * 0.5 + flowerCell)
      g.translate(0, h * 0.5, 0)
      g.rotateX((rand() - 0.5) * 0.16)
      g.rotateY(baseYaw + (k * Math.PI) / 3)
      g.translate(bx, -0.33, bz)
      parts.push(g.toNonIndexed())
      g.dispose()
    }
  }
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Cannot merge alpine flora.')
  const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
    map, alphaTest: 0.40, roughness: 0.88, side: THREE.DoubleSide,
  }))
  mesh.receiveShadow = true
  return mesh
}

export function createMaennlichen(s: Surfaces) {
  const kit = new Architecture()
  const signs = createSigns()
  const brass = s.bronze
  const rubber = 0x202325
  const opticalLens = 0x101d28

  // 1. Track hall, central island & drive bay (Tracks 1 & 2 clear within x +/-2.08, y=-9..8.6 for z<=+3.1)
  kit.box(s.concrete, -5.3, -5.61, 0.1, 6.2, 10.78, 7.0)
  kit.box(s.concrete, 5.4, -6.25, 0.05, 6.3, 12.5, 7.1)
  kit.box(s.concrete, 14.05, -6.25, 0.05, 2.0, 12.5, 7.1)
  kit.box(s.concrete, 3.35, -3.75, 6.3, 23.5, 7.5, 5.8)

  for (const pz of [-3.12, 3.35, 6.2, 8.9]) {
    for (const [cx, w] of [[-2.26, 0.24], [2.38, 0.28], [8.42, 0.28], [13.18, 0.28], [14.85, 0.24]]) {
      kit.box(s.steel, cx, 4.5, pz, w, 9.0, w + 0.02)
    }
    kit.beam(s.steel, [-2.5, 9.05, pz], [15.1, 9.05, pz], 0.22, 0.24)
    kit.beam(s.steel, [-2.6, 9.45, pz], [5.4, 10.65, pz], 0.22, 0.24)
    kit.beam(s.steel, [5.4, 10.65, pz], [15.2, 9.45, pz], 0.22, 0.24)
    for (const wx of [-0.6, 1.4, 3.4, 5.4, 7.4, 9.4, 11.4, 13.4]) {
      const peakY = 10.65 - Math.abs(wx - 5.4) * (wx < 5.4 ? 0.15 : 0.122)
      kit.beam(s.steel, [wx, 9.08, pz], [wx, peakY, pz], 0.1, 0.1)
    }
  }
  for (const bx of [-2.26, 2.38, 8.42, 13.18, 14.85]) kit.beam(s.steel, [bx, 9.05, -4.1], [bx, 9.05, 9.3], 0.24, 0.26)

  const westSlope = Math.atan2(1.2, 8.0)
  const eastSlope = Math.atan2(1.2, 9.8)
  kit.box(s.timber, 1.32, 10.05, 2.65, 8.3, 0.12, 14.1, 0, 0, westSlope)
  kit.box(s.steel, 1.32, 10.19, 2.65, 8.4, 0.14, 14.26, 0, 0, westSlope)
  kit.box(s.timber, 10.38, 10.05, 2.65, 10.1, 0.12, 14.1, 0, 0, -eastSlope)
  kit.box(s.steel, 10.38, 10.19, 2.65, 10.2, 0.14, 14.26, 0, 0, -eastSlope)
  kit.box(s.steel, 5.4, 10.78, 2.65, 0.42, 0.18, 14.32)
  for (let sz = -4.0; sz <= 9.2; sz += 1.65) {
    kit.box(s.steel, 1.32, 10.29, sz, 8.35, 0.06, 0.06, 0, 0, westSlope)
    kit.box(s.steel, 10.38, 10.29, sz, 10.15, 0.06, 0.06, 0, 0, -eastSlope)
  }
  for (const ex of [-2.55, 15.15]) {
    kit.rod(s.metal, [ex, 9.65, -4.3], [ex, 9.65, 9.6], 0.026, 6)
    kit.rod(s.metal, [ex, 9.79, -4.3], [ex, 9.79, 9.6], 0.026, 6)
  }

  // Control booth, inspection catwalk & uphill machinery enclosure
  kit.box(s.paving, 5.4, -0.06, 0.05, 6.2, 0.12, 7.0)
  kit.box(s.concrete, 5.4, 0.46, 0.7, 4.6, 0.92, 4.6)
  kit.box(s.steel, 5.4, 0.94, 0.7, 4.68, 0.05, 4.68)
  kit.box(s.timber, 5.4, 1.85, 1.9, 4.55, 1.9, 2.2)
  kit.box(s.steel, 5.4, 3.0, 0.7, 4.85, 0.34, 4.9)
  kit.panel(signs.stationBrow, 5.4, 3.02, -1.78, 3.6, 0.56, Math.PI)
  kit.box(s.light, 5.4, 2.75, -0.35, 3.2, 0.08, 0.18)
  kit.panel(s.glass, 5.4, 1.88, -1.56, 4.4, 1.92, Math.PI)
  kit.panel(s.glass, 3.14, 1.88, -0.35, 2.4, 1.92, -Math.PI / 2)
  kit.panel(s.glass, 7.66, 1.88, -0.35, 2.4, 1.92, Math.PI / 2)
  for (const mx of [3.14, 5.4, 7.66]) kit.box(s.steel, mx, 1.88, -1.56, 0.09, 1.96, 0.09)
  kit.box(s.steel, 5.4, 7.12, 0.1, 5.6, 0.14, 6.6)
  for (const cx of [2.68, 8.12]) {
    kit.rod(s.metal, [cx, 8.12, -3.1], [cx, 8.12, 3.3], 0.022, 6)
    kit.rod(s.metal, [cx, 7.62, -3.1], [cx, 7.62, 3.3], 0.016, 6)
    for (const cz of [-3.1, -1.0, 1.1, 3.3]) kit.box(s.steel, cx, 7.64, cz, 0.05, 1.0, 0.05)
  }

  kit.box(s.timber, 14.9, 4.5, 2.75, 0.18, 8.8, 12.6)
  kit.box(s.concrete, 6.4, 4.6, 9.1, 17.3, 9.2, 0.32)
  kit.box(s.concrete, -5.3, 3.2, 9.1, 6.1, 6.4, 0.32)
  kit.box(s.timber, 5.4, 6.1, 3.55, 6.1, 6.0, 0.22)
  kit.box(s.red, 5.4, 3.22, 3.42, 6.1, 0.24, 0.08)
  kit.box(s.concrete, -5.3, 0.48, 6.3, 6.14, 0.96, 5.54)
  // Anthracite steel shadow-gap drip flashing separating concrete plinth & upper larch cladding
  kit.box(s.steel, -5.3, 0.97, 6.3, 6.24, 0.06, 5.64)
  kit.box(s.timber, -5.3, 3.68, 6.3, 6.1, 5.44, 5.5)
  kit.box(s.steel, -5.3, 6.5, 6.3, 6.4, 0.24, 5.8)
  kit.box(s.metal, -5.3, 6.63, 6.3, 6.46, 0.03, 5.86)
  kit.box(s.steel, -8.38, 3.55, 6.3, 0.08, 0.14, 5.56)
  for (const lz of [3.58, 9.02]) kit.box(s.steel, -8.38, 3.25, lz, 0.12, 6.4, 0.14)
  kit.box(s.steel, -8.37, 4.82, 6.25, 0.08, 1.08, 3.84)
  kit.panel(s.glass, -8.4, 4.82, 6.25, 3.72, 0.94, -Math.PI / 2)
  for (let lz = 4.65; lz <= 7.85; lz += 0.32) kit.box(s.timberDark, -8.42, 4.82, lz, 0.06, 0.94, 0.04)

  // End buffers, track shoes & return bullwheels behind both tracks (z >= +3.35)
  for (const tx of [0, 10.8]) {
    kit.box(s.steel, tx, 0.35, 4.15, 2.9, 0.9, 0.36)
    for (const ox of [-0.95, 0.95]) {
      kit.beam(s.steel, [tx + ox, -0.1, 4.1], [tx + ox, 0.75, 5.2], 0.16, 0.16)
      kit.rod(s.metal, [tx + ox, 0.22, 3.42], [tx + ox, 0.22, 4.15], 0.09, 10)
      kit.box(s.red, tx + ox, 0.22, 3.85, 0.22, 0.22, 0.5)
      kit.box(rubber, tx + ox, 0.22, 3.38, 0.34, 0.3, 0.08)
    }
    for (const sx of [-0.38, 0.38]) kit.box(s.steel, tx + sx, 7.22, 6.0, 0.14, 0.24, 5.2)
    kit.box(s.steel, tx, 7.55, 3.65, 2.6, 0.26, 0.26)
    kit.box(s.red, tx, 7.22, 3.42, 1.35, 0.28, 0.14)
    kit.rod(s.steel, [tx, 6.5, 6.6], [tx, 7.9, 6.6], 0.28, 12)
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU; const a1 = ((i + 1) / 8) * TAU; const r = 1.65
      kit.beam(s.steel, [tx + Math.cos(a0) * r, 7.2, 6.6 + Math.sin(a0) * r],
        [tx + Math.cos(a1) * r, 7.2, 6.6 + Math.sin(a1) * r], 0.16, 0.24)
      if (i < 4) {
        kit.beam(s.red, [tx + Math.cos(a0) * r, 7.2, 6.6 + Math.sin(a0) * r],
          [tx - Math.cos(a0) * r, 7.2, 6.6 - Math.sin(a0) * r], 0.1, 0.12)
      }
    }
  }

  // 2. Arrival hall (platform edge x=-1.96, rails x=-2.00 with passage z=+/-1.15)
  kit.box(s.paving, -5.26, -0.11, 0.15, 6.28, 0.22, 6.9)
  kit.box(s.paving, -2.04, -0.11, 0.05, 0.16, 0.22, 6.0)
  kit.box(s.metal, -1.972, 0.002, 0.0, 0.04, 0.006, 5.95)
  kit.box(0xdfb022, -2.038, 0.003, 0.0, 0.085, 0.006, 5.9)
  for (const [zStart, zEnd] of [[-2.94, -1.15], [1.15, 2.94]]) {
    const mz = (zStart + zEnd) * 0.5; const len = zEnd - zStart
    kit.rod(s.metal, [-2.0, 1.04, zStart], [-2.0, 1.04, zEnd], 0.024, 10)
    kit.panel(s.glass, -2.0, 0.53, mz, len - 0.08, 0.82, Math.PI / 2)
    kit.box(s.steel, -2.0, 0.08, mz, 0.04, 0.14, len)
    for (const pz of [zStart, mz, zEnd]) {
      kit.box(s.steel, -2.0, 0.015, pz, 0.09, 0.03, 0.10)
      kit.box(s.steel, -2.0, 0.52, pz, 0.045, 1.04, 0.055)
      for (const cy of [0.26, 0.82]) kit.box(s.metal, -2.0, cy, pz, 0.055, 0.04, 0.065)
    }
    kit.box(s.red, -2.0, 0.96, Math.abs(zStart) < Math.abs(zEnd) ? zStart : zEnd, 0.06, 0.18, 0.07)
  }

  const hallSlope = Math.atan2(0.92, 6.45)
  const hallRoofY = (x: number) => 4.5 + (x + 8.65) * (0.92 / 6.45)
  for (const [rx, rz, w, d] of [[-5.46, -2.54, 6.56, 1.84], [-5.46, 2.64, 6.56, 2.04], [-3.28, 0, 2.2, 3.24], [-7.65, 0, 2.22, 3.24]]) {
    kit.box(s.timber, rx, hallRoofY(rx) + 0.02, rz, w, 0.12, d, 0, 0, hallSlope)
    kit.box(s.steel, rx, hallRoofY(rx) + 0.16, rz, w + 0.04, 0.14, d + (rz ? 0.08 : 0), 0, 0, hallSlope)
  }
  const skyY = hallRoofY(-5.46)
  for (const sz of [-1.62, 1.62]) kit.box(s.steel, -5.46, skyY + 0.24, sz, 2.3, 0.22, 0.12, 0, 0, hallSlope)
  for (const sz of [-0.54, 0.54]) kit.box(s.steel, -5.46, skyY + 0.28, sz, 2.26, 0.08, 0.06, 0, 0, hallSlope)
  kit.box(s.glass, -5.46, skyY + 0.3, 0.0, 2.24, 0.03, 3.2, 0, 0, hallSlope)
  for (const rz of [-3.02, -1.62, 0.0, 1.62, 3.02]) {
    kit.beam(s.timber, [-8.55, 4.38, rz], [-2.26, 5.27, rz], 0.16, 0.26)
    if (rz !== 0) {
      const lz = rz + (rz < 0 ? 0.16 : -0.16)
      kit.beam(s.light, [-8.0, 4.36, lz], [-2.7, 5.12, lz], 0.06, 0.04)
    }
  }
  kit.beam(s.steel, [-2.26, 5.45, -3.12], [-2.26, 5.45, 3.35], 0.22, 0.24)
  kit.panel(s.glass, -2.26, 7.2, 0.12, 6.2, 3.4, Math.PI / 2)
  for (const cz of [-1.62, 0.0, 1.62]) kit.box(s.steel, -2.26, 7.2, cz, 0.08, 3.45, 0.08)

  // -Z valley glass wall, +Z larch feature wall with shadow-gap reveal, grounded bench & glazed exit portal
  kit.box(s.concrete, -5.28, 0.09, -3.06, 6.1, 0.18, 0.22)
  kit.box(s.timber, -5.28, 0.19, -3.02, 6.0, 0.04, 0.26)
  kit.contactStrip(-5.28, 0.004, -2.74, 0.42, 6.0, -Math.PI / 2)
  kit.beam(s.steel, [-8.25, 4.5, -3.04], [-2.26, 5.36, -3.04], 0.12, 0.16)
  kit.beam(s.steel, [-8.22, 3.25, -3.04], [-2.3, 3.25, -3.04], 0.08, 0.08)
  const zMullions = [-8.22, -6.24, -4.24, -2.3]
  for (let i = 0; i < zMullions.length; i++) {
    const mx = zMullions[i]; const h = hallRoofY(mx) - 0.06
    kit.box(s.steel, mx, h * 0.5, -3.04, 0.11, h, 0.12)
    if (i < zMullions.length - 1) {
      const topY = hallRoofY(mx) - 0.12
      kit.panel(s.glass, (mx + zMullions[i + 1]) * 0.5, (topY + 0.18) * 0.5, -3.04, zMullions[i + 1] - mx - 0.08, topY - 0.18, 0)
    }
  }
  kit.box(s.concrete, -5.3, 0.44, 3.55, 6.1, 0.88, 0.22)
  kit.box(s.steel, -5.3, 0.89, 3.52, 6.12, 0.04, 0.26)
  kit.box(s.timber, -5.3, 2.66, 3.55, 6.1, 3.58, 0.2)
  kit.contactStrip(-6.35, 0.004, 3.22, 0.44, 3.6, Math.PI / 2)
  kit.box(s.concrete, -3.45, 0.44, 3.08, 2.4, 0.88, 0.18)
  kit.box(s.steel, -3.45, 0.89, 3.05, 2.42, 0.04, 0.22)
  kit.box(s.timber, -3.45, 2.94, 3.08, 2.4, 4.14, 0.16)
  kit.contactStrip(-3.45, 0.004, 2.77, 0.44, 2.4, Math.PI / 2)
  // Grounded hall bench with steel baseplates, soft contact AO & hooded warm LED strip
  kit.contactPad(-6.35, 0.004, 3.22, 2.86, 0.68)
  for (let i = 0; i < 4; i++) kit.box(s.timber, -6.35, 0.45, 3.03 + i * 0.115, 2.65, 0.04, 0.095)
  kit.box(s.timber, -6.35, 0.78, 3.43, 2.65, 0.3, 0.05)
  for (const bx of [-7.4, -6.35, -5.3]) {
    kit.box(s.steel, bx, 0.015, 3.22, 0.12, 0.03, 0.52)
    kit.box(s.steel, bx, 0.22, 3.24, 0.055, 0.43, 0.46)
  }
  kit.box(s.steel, -6.35, 0.395, 3.04, 2.48, 0.035, 0.048)
  kit.box(s.light, -6.35, 0.376, 3.055, 2.38, 0.018, 0.022)
  kit.box(s.steel, -6.08, 2.1, 3.42, 2.72, 1.42, 0.055)
  kit.box(s.metal, -6.08, 2.82, 3.40, 2.74, 0.025, 0.08)
  kit.panel(signs.wallBoard, -6.08, 2.1, 3.39, 2.6, 1.3, Math.PI)
  kit.box(s.light, -6.08, 2.86, 3.39, 2.52, 0.028, 0.045)
  kit.box(s.steel, -3.35, 2.45, 2.97, 1.28, 0.62, 0.055)
  kit.panel(signs.departure, -3.35, 2.45, 2.94, 1.18, 0.52, Math.PI)

  // Glazed wind-vestibule exit portal with baseplates, manifestation bars & overhead door pelmet
  for (const dz of [-1.66, 1.66]) {
    kit.contactPad(-8.25, 0.004, dz, 0.32, 0.32)
    kit.box(s.steel, -8.25, 0.016, dz, 0.20, 0.032, 0.20)
    kit.box(s.steel, -8.25, 2.26, dz, 0.14, 4.52, 0.12)
  }
  kit.box(s.steel, -8.25, 3.3, 0.0, 0.20, 0.28, 6.2)
  kit.panel(s.glass, -8.25, 3.94, 0.0, 6.0, 1.08, -Math.PI / 2)
  for (const dz of [-2.36, 2.36]) {
    kit.panel(s.glass, -8.25, 1.62, dz, 1.36, 3.16, -Math.PI / 2)
    // Subtle Swiss architectural glass safety manifestation bars
    for (const my of [1.05, 1.52]) kit.box(s.metal, -8.25, my, dz, 0.018, 0.024, 1.32)
  }
  for (const dz of [-2.2, 2.2]) {
    kit.box(s.metal, -8.32, 1.56, dz, 0.04, 3.06, 0.04)
    kit.box(rubber, -8.32, 1.56, dz - Math.sign(dz) * 0.026, 0.026, 3.04, 0.018)
    kit.box(s.steel, -8.32, 0.06, dz, 0.04, 0.12, 0.92)
  }
  kit.box(s.steel, -8.14, 3.22, 0.0, 0.04, 0.52, 2.66)
  kit.panel(signs.exitWayfinding, -8.11, 3.22, 0.0, 2.6, 0.48, Math.PI / 2)
  kit.box(s.steel, -8.42, 3.24, 0.0, 0.05, 0.54, 2.68)
  kit.panel(signs.returnWayfinding, -8.45, 3.24, 0.0, 2.6, 0.48, -Math.PI / 2)

  // 3. Breezeway canopy (front Männlichen 2 230 m fascia facing -X) & timber skywalk
  kit.box(s.timber, -9.4, 3.92, 0.0, 2.25, 0.12, 4.4)
  kit.box(s.steel, -9.4, 4.06, 0.0, 2.35, 0.16, 4.52)
  kit.box(s.metal, -9.4, 4.15, 0.0, 2.39, 0.025, 4.56)
  kit.box(s.steel, -10.52, 4.3, 0.0, 0.14, 0.68, 4.22)
  kit.panel(signs.stationBrow, -10.6, 4.3, 0.0, 4.12, 0.6, -Math.PI / 2)
  kit.box(s.steel, -9.35, 3.86, 0.0, 0.16, 0.03, 2.88)
  kit.box(s.light, -9.35, 3.845, 0.0, 0.09, 0.022, 2.78)
  // Flush recessed stainless alpine snow-scraper grate at exit vestibule & transition plate at skywalk start
  kit.box(rubber, -8.40, 0.0015, 0.0, 0.24, 0.003, 3.28)
  for (const gx of [-8.48, -8.40, -8.32]) kit.box(s.metal, gx, 0.003, 0.0, 0.03, 0.003, 3.24)
  kit.box(s.steel, -10.30, 0.002, 0.0, 0.11, 0.004, 3.62)
  kit.box(s.metal, -10.30, 0.004, 0.0, 0.055, 0.003, 3.58)
  kit.box(s.paving, -9.35, -0.11, 0.0, 1.9, 0.22, 3.44)
  kit.box(s.concrete, -9.35, -5.6, 0.0, 1.9, 10.8, 3.3)
  for (const side of [-1, 1]) {
    const zB = side * 1.62
    kit.box(s.steel, -9.34, 0.06, zB, 1.92, 0.12, 0.06)
    kit.box(s.timber, -9.34, 1.032, zB, 1.92, 0.044, 0.082)
    kit.panel(s.glass, -9.34, 0.56, zB, 1.84, 0.88, side > 0 ? 0 : Math.PI)
    kit.box(s.steel, -10.28, 0.52, zB, 0.06, 1.04, 0.06)
    kit.box(s.timber, -10.3, 1.032, side * 1.77, 0.08, 0.044, 0.34)
    kit.box(s.steel, -10.3, 0.52, side * 1.92, 0.06, 1.04, 0.06)
    kit.contactStrip(-9.34, 0.004, side * 1.44, 0.30, 1.88, side > 0 ? Math.PI / 2 : -Math.PI / 2)
  }

  const walkLen = 14.85; const walkMidX = -17.725
  kit.box(s.planks, walkMidX, -0.035, 0.0, 3.72, 0.07, walkLen, 0, Math.PI / 2)
  for (const side of [-1, 1]) {
    kit.box(s.planks, walkMidX, -0.035, side * 1.96, walkLen, 0.07, 0.2)
    kit.box(s.steel, walkMidX, -0.19, side * 2.04, walkLen + 0.08, 0.28, 0.08)
    kit.box(s.steel, walkMidX, -0.34, side * 1.42, walkLen, 0.34, 0.18)
    // Soft ambient contact shadow along both steel toe-curbs of the timber skywalk
    kit.contactStrip(walkMidX, 0.004, side * 1.74, 0.34, walkLen - 0.15, side > 0 ? Math.PI / 2 : -Math.PI / 2)
  }
  for (let jx = -10.8; jx >= -24.8; jx -= 1.75) kit.box(s.steel, jx, -0.16, 0.0, 0.1, 0.18, 3.96)
  const bentXs = [-12.6, -16.8, -21.0]
  for (const bx of bentXs) {
    kit.box(s.concrete, bx, -7.7, 0.0, 1.15, 8.6, 2.55)
    kit.box(s.steel, bx, -3.36, 0.0, 0.7, 0.1, 2.1)
    for (const side of [-1, 1]) {
      kit.beam(s.steel, [bx, -3.35, side * 0.72], [bx, -0.45, side * 1.56], 0.2, 0.22)
      kit.beam(s.steel, [bx, -3.35, side * 0.72], [bx, -0.45, -side * 0.45], 0.13, 0.13)
    }
  }
  for (let i = 0; i < bentXs.length - 1; i++) {
    for (const side of [-1, 1]) {
      kit.rod(s.steel, [bentXs[i], -3.2, side * 0.78], [bentXs[i + 1], -0.5, side * 1.42], 0.024, 6)
      kit.rod(s.steel, [bentXs[i + 1], -3.2, side * 0.78], [bentXs[i], -0.5, side * 1.42], 0.024, 6)
    }
  }
  addCableRail(kit, s, -10.3, -1.92, -25.14, -1.92, true, false, true)
  addCableRail(kit, s, -10.3, 1.92, -25.14, 1.92, true, false, true)

  // 4. Broad cantilevered panorama deck (x[-36.48,-25.15], z[-5.78,+5.78])
  const deckLenX = 11.34; const deckMidX = -30.82
  kit.box(s.planks, deckMidX, -0.035, 0.0, 11.12, 0.07, deckLenX - 0.44, 0, Math.PI / 2)
  for (const ex of [-36.38, -25.26]) kit.box(s.planks, ex, -0.035, 0.0, 11.56, 0.07, 0.22, 0, Math.PI / 2)
  for (const ez of [-5.67, 5.67]) kit.box(s.planks, deckMidX, -0.035, ez, deckLenX - 0.44, 0.07, 0.22)
  // Flush dark-steel expansion joint plate where timber skywalk meets cantilevered panorama deck
  kit.box(s.steel, -25.14, 0.002, 0.0, 0.095, 0.004, 3.74)
  // Soft perimeter contact strips along lookout deck railings
  kit.contactStrip(-36.17, 0.004, 0.0, 0.36, 11.2, 0)
  for (const side of [-1, 1]) {
    kit.contactStrip(deckMidX, 0.004, side * 5.47, 0.36, deckLenX - 0.2, side > 0 ? Math.PI / 2 : -Math.PI / 2)
  }
  kit.box(s.planks, -24.86, -0.035, 3.75, 0.62, 0.07, 2.66)
  kit.box(s.steel, -24.58, -0.22, 3.75, 0.1, 0.36, 2.74)
  kit.box(s.steel, -36.47, -0.23, 0.0, 0.1, 0.38, 11.6)
  for (const ez of [-3.86, 3.86]) kit.box(s.steel, -25.16, -0.23, ez, 0.1, 0.38, 3.88)
  for (const side of [-1, 1]) {
    kit.box(s.steel, deckMidX, -0.23, side * 5.76, deckLenX, 0.38, 0.1)
    kit.box(s.steel, deckMidX, -0.36, side * 3.85, deckLenX - 0.3, 0.42, 0.22)
    kit.box(s.steel, deckMidX, -0.36, side * 1.42, deckLenX - 0.3, 0.42, 0.2)
  }
  for (const jx of [-35.6, -33.6, -31.4, -29.2, -27.2, -25.6]) kit.box(s.steel, jx, -0.18, 0.0, 0.12, 0.22, 11.35)
  for (const px of [-27.2, -33.5]) {
    for (const side of [-1, 1]) {
      const pz = side * 3.85; const botY = side < 0 ? -14.5 : -11.0
      kit.box(s.concrete, px, (botY - 2.4) * 0.5, pz, 1.35, -2.4 - botY, 1.35)
      kit.box(s.steel, px, -1.42, pz, 0.34, 2.0, 0.34)
      kit.beam(s.steel, [px, -2.3, pz], [px, -0.42, side * 5.58], 0.2, 0.22)
      if (px < -30) {
        kit.beam(s.steel, [px, -2.3, pz], [-36.2, -0.42, pz], 0.22, 0.24)
        kit.beam(s.steel, [px, -2.3, pz], [-36.2, -0.42, side * 5.58], 0.16, 0.18)
      }
    }
    kit.beam(s.steel, [px, -2.3, -3.85], [px, -0.45, 0.0], 0.16, 0.16)
    kit.beam(s.steel, [px, -2.3, 3.85], [px, -0.45, 0.0], 0.16, 0.16)
  }

  addCableRail(kit, s, -36.36, -5.66, -36.36, 5.66, true, true, true)
  addCableRail(kit, s, -25.14, -5.66, -36.36, -5.66, true, true, false)
  addCableRail(kit, s, -25.14, 5.66, -36.36, 5.66, true, true, false)
  addCableRail(kit, s, -25.14, -5.66, -25.14, -1.92, false, false, false)
  addCableRail(kit, s, -25.14, 1.92, -25.14, 2.48, false, false, true)
  addCableRail(kit, s, -24.64, 2.48, -24.64, 5.02, false, true, true)
  addCableRail(kit, s, -25.14, 5.02, -25.14, 5.66, false, true, false)
  for (const az of [2.48, 5.02]) {
    kit.box(s.timber, -24.89, 1.032, az, 0.54, 0.044, 0.082)
    kit.rod(s.metal, [-25.14, 0.61, az], [-24.64, 0.61, az], 0.007, 6)
  }

  // 5. Lookout furnishings, grounded flagpole & +Z meadow terrace with Wanderweg signpost
  kit.contactPad(-24.94, 0.004, 3.75, 0.72, 2.55)
  for (let i = 0; i < 4; i++) kit.box(s.timber, -25.12 + i * 0.115, 0.45, 3.75, 2.38, 0.042, 0.095, 0, Math.PI / 2)
  for (let i = 0; i < 3; i++) kit.box(s.timber, -24.74 + i * 0.032, 0.66 + i * 0.115, 3.75, 2.38, 0.09, 0.036, 0.22, Math.PI / 2)
  for (const lz of [2.74, 3.75, 4.76]) {
    kit.box(s.steel, -24.94, 0.015, lz, 0.48, 0.03, 0.11)
    kit.box(s.steel, -24.94, 0.22, lz, 0.42, 0.44, 0.05)
    kit.beam(s.steel, [-24.76, 0.45, lz], [-24.67, 0.92, lz], 0.045, 0.045)
  }

  // Panorama peak-finder clamped on top of front rail (exact position & clearance, inset in cast-bronze housing)
  const pgZ = 2.35; const pgTilt = 0.44
  for (const dz of [-0.42, 0.42]) {
    kit.box(s.steel, -36.36, 1.035, pgZ + dz, 0.112, 0.068, 0.062)
    kit.box(brass, -36.36, 1.088, pgZ + dz, 0.078, 0.048, 0.058)
    kit.beam(s.steel, [-36.36, 1.07, pgZ + dz], [-36.44, 1.15, pgZ + dz], 0.038, 0.038)
  }
  kit.box(brass, -36.44, 1.155, pgZ, 0.31, 0.032, 1.20, 0, 0, -pgTilt)
  // Raised chamfered bronze perimeter surround frame around the inset engraved plate
  const pgSin = Math.sin(pgTilt), pgCos = Math.cos(pgTilt)
  for (const edge of [-1, 1]) {
    kit.box(brass, -36.44 + edge * 0.142 * pgCos + 0.018 * pgSin, 1.155 - edge * 0.142 * pgSin + 0.018 * pgCos,
      pgZ, 0.024, 0.016, 1.20, 0, 0, -pgTilt)
    kit.box(brass, -36.44 + 0.018 * pgSin, 1.155 + 0.018 * pgCos,
      pgZ + edge * 0.585, 0.31, 0.016, 0.028, 0, 0, -pgTilt)
  }
  const guideMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.27), signs.panoramaGuide)
  guideMesh.position.set(-36.44 + 0.019 * pgSin, 1.155 + 0.019 * pgCos, pgZ)
  guideMesh.rotation.set(0, Math.PI / 2, 0, 'YXZ')
  guideMesh.rotateX(-(Math.PI / 2 - pgTilt))
  guideMesh.receiveShadow = true

  // Swiss Alpine Panorama Binocular Telescope (Aussichtsfernrohr) at exact x=-36.36, z=-4.30
  const scX = -36.36; const scZ = -4.3
  kit.contactPad(scX + 0.06, 0.004, scZ, 0.44, 0.44)
  // Bolted circular cast-steel deck baseplate + 6 stainless anchor bolts + lower boot collar
  kit.rod(s.steel, [scX, 0.0, scZ], [scX, 0.032, scZ], 0.145, 14)
  kit.rod(s.steel, [scX, 0.032, scZ], [scX, 0.115, scZ], 0.095, 12)
  for (let b = 0; b < 6; b++) {
    const ba = (b / 6) * TAU
    kit.rod(s.metal, [scX + Math.cos(ba) * 0.115, 0.03, scZ + Math.sin(ba) * 0.115],
      [scX + Math.cos(ba) * 0.115, 0.046, scZ + Math.sin(ba) * 0.115], 0.011, 6)
  }
  // Tapered brushed-stainless pedestal column with mid bronze accent ring & coin-timer housing
  kit.rod(s.metal, [scX, 0.11, scZ], [scX, 1.18, scZ], 0.044, 14)
  kit.rod(brass, [scX, 0.88, scZ], [scX, 0.92, scZ], 0.049, 14)
  kit.box(s.steel, scX + 0.02, 0.97, scZ + 0.055, 0.075, 0.13, 0.055)
  kit.box(s.metal, scX + 0.02, 0.98, scZ + 0.084, 0.042, 0.072, 0.008)
  // Sculpted azimuth swivel head, U-yoke cradle & knurled bronze elevation lock knob
  kit.rod(s.steel, [scX, 1.17, scZ], [scX, 1.24, scZ], 0.064, 12)
  kit.box(s.steel, scX, 1.275, scZ, 0.11, 0.09, 0.145)
  kit.rod(s.steel, [scX, 1.315, scZ - 0.105], [scX, 1.315, scZ + 0.105], 0.024, 10)
  kit.rod(brass, [scX, 1.315, scZ + 0.105], [scX, 1.315, scZ + 0.132], 0.028, 10)
  // Central bridge crossbar & twin satin-chrome binocular barrels with hoods, optical lenses & eyecups
  kit.box(s.steel, scX - 0.06, 1.326, scZ, 0.10, 0.036, 0.115)
  for (const oz of [-0.055, 0.055]) {
    kit.rod(s.metal, [scX + 0.115, 1.34, scZ + oz], [scX - 0.27, 1.312, scZ + oz], 0.034, 14)
    kit.rod(brass, [scX - 0.25, 1.313, scZ + oz], [scX - 0.275, 1.311, scZ + oz], 0.037, 14)
    kit.rod(s.steel, [scX - 0.27, 1.312, scZ + oz], [scX - 0.345, 1.306, scZ + oz], 0.041, 14)
    // Recessed multi-coated dark optical objective lens & subtle glass glint
    kit.rod(opticalLens, [scX - 0.325, 1.307, scZ + oz], [scX - 0.335, 1.3065, scZ + oz], 0.033, 12)
    kit.rod(s.glass, [scX - 0.335, 1.3065, scZ + oz], [scX - 0.340, 1.306, scZ + oz], 0.033, 12)
    // Knurled eyepiece collar & soft rubber eyecup
    kit.rod(s.steel, [scX + 0.085, 1.338, scZ + oz], [scX + 0.125, 1.341, scZ + oz], 0.028, 12)
    kit.rod(rubber, [scX + 0.122, 1.341, scZ + oz], [scX + 0.165, 1.344, scZ + oz], 0.022, 10)
  }

  // Swiss flagpole solidly bolted to panorama deck front-left steel corner & corner stanchion
  const fpX = -36.26; const fpZ = 5.88
  kit.box(s.concrete, fpX, -6.2, fpZ, 0.85, 11.2, 0.85)
  kit.box(s.steel, fpX, -0.18, 5.8, 0.22, 0.42, 0.26)
  kit.box(s.steel, fpX, 0.72, 5.76, 0.14, 0.12, 0.28)
  kit.beam(s.steel, [-36.36, 0.96, 5.66], [fpX, 0.96, fpZ], 0.07, 0.07)
  kit.rod(s.steel, [fpX, -0.6, fpZ], [fpX, 1.55, fpZ], 0.075, 12)
  kit.rod(s.steel, [fpX, 1.54, fpZ], [fpX, 1.6, fpZ], 0.098, 12)
  // Halyard cleat & pulley rope
  kit.box(s.metal, fpX + 0.075, 1.36, fpZ, 0.045, 0.12, 0.025)
  kit.rod(s.steel, [fpX + 0.072, 1.35, fpZ], [fpX + 0.072, 5.8, fpZ], 0.008, 6)
  for (const fy of [4.62, 5.78]) kit.rod(s.steel, [fpX, fy, fpZ], [fpX, fy + 0.05, fpZ], 0.062, 10)
  kit.rod(brass, [fpX, 5.88, fpZ], [fpX, 6.02, fpZ], 0.065, 12)
  const poleMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.058, 4.35, 14),
    new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.42, metalness: 0.12 }),
  )
  poleMesh.position.set(fpX, 3.72, fpZ)
  poleMesh.castShadow = poleMesh.receiveShadow = true

  // Grounded +Z alpine meadow planter terrace (dressed granite coping) & yellow Wanderweg signpost
  const soil = makeMeadowSoilMaterial()
  kit.box(s.concrete, -17.4, -4.68, 3.45, 14.2, 8.64, 2.45)
  kit.box(soil, -17.4, -0.35, 3.48, 13.8, 0.08, 2.15)
  kit.box(s.stone, -17.4, -0.31, 2.24, 14.25, 0.16, 0.24)
  kit.box(s.stone, -17.4, -0.31, 4.62, 14.25, 0.16, 0.24)
  kit.box(s.stone, -24.44, -0.31, 3.43, 0.24, 0.16, 2.60)
  // Subtle coping block joint grooves along the stone curb
  for (let jx = -23.0; jx <= -11.5; jx += 1.65) {
    kit.box(s.steel, jx, -0.228, 2.24, 0.014, 0.006, 0.24)
    kit.box(s.steel, jx, -0.228, 4.62, 0.014, 0.006, 0.24)
  }
  // Wanderweg signpost with granite footing collar, blade clamps & Swiss red-white trail cap finial
  kit.rod(s.stone, [-13.3, -0.38, 3.45], [-13.3, -0.24, 3.45], 0.16, 10)
  kit.rod(s.steel, [-13.3, -0.24, 3.45], [-13.3, -0.20, 3.45], 0.095, 10)
  kit.rod(s.metal, [-13.3, -0.22, 3.45], [-13.3, 2.38, 3.45], 0.032, 10)
  kit.rod(s.red, [-13.3, 2.38, 3.45], [-13.3, 2.46, 3.45], 0.036, 10)
  kit.rod(0xf4f3ef, [-13.3, 2.41, 3.45], [-13.3, 2.43, 3.45], 0.037, 10)
  for (const cy of [1.90, 2.14]) kit.rod(s.steel, [-13.3, cy - 0.04, 3.45], [-13.3, cy + 0.04, 3.45], 0.045, 10)
  kit.box(0xdfb31d, -13.3, 2.14, 3.84, 0.026, 0.17, 0.78)
  kit.panel(signs.trailGipfel, -13.318, 2.14, 3.84, 0.76, 0.165, -Math.PI / 2)
  kit.panel(signs.trailGipfelBack, -13.282, 2.14, 3.84, 0.76, 0.165, Math.PI / 2)
  kit.box(0xdfb31d, -13.7, 1.9, 3.45, 0.78, 0.17, 0.026)
  kit.panel(signs.trailScheidegg, -13.7, 1.9, 3.432, 0.76, 0.165, Math.PI)
  kit.panel(signs.trailScheideggBack, -13.7, 1.9, 3.468, 0.76, 0.165, 0)

  const group = kit.finish()
  group.name = 'maennlichen'
  const { flag, update } = buildSwissFlag(fpX, 5.2, fpZ)
  group.add(guideMesh, poleMesh, flag, buildAlpineRocks(), buildAlpineFlora())
  return { group, update }
}
