import * as THREE from 'three'
import { Architecture, type Surfaces, sign } from './architecture'

type Finish = THREE.Material | number
type Vec3 = [number, number, number]

const C = {
  shutter: 0x2c4a38,
  grass: 0x557042,
  grassDeep: 0x475f37,
  bark: 0x3b2c20,
  yellow: 0xdfaf1d,
  stoneDark: 0x585753,
  darkMat: 0x24282d,
  greenOk: 0x2ab359,
  whiteTrim: 0xeae5da,
  wetStone: 0x474947,
  skiNavy: 0x253b54,
  skiCrimson: 0x9f2320,
  skiOchre: 0xc89a2c,
  skiSilver: 0xd9dde0,
  skiSlate: 0x2c333a,
} as const

function frame(cx: number, cy: number, cz: number, yaw = 0) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw)
  return (lx: number, ly: number, lz: number): Vec3 => [cx + lx * cos + lz * sin, cy + ly, cz - lx * sin + lz * cos]
}

function drawCross(ctx: CanvasRenderingContext2D, x: number, y: number, sz: number) {
  ctx.fillStyle = '#c81c24'; ctx.fillRect(x, y, sz, sz)
  const w = sz * 0.19, l = sz * 0.62
  ctx.fillStyle = '#f4f3ef'
  ctx.fillRect(x + (sz - l) / 2, y + (sz - w) / 2, l, w)
  ctx.fillRect(x + (sz - w) / 2, y + (sz - l) / 2, w, l)
}

function drawDownArrow(ctx: CanvasRenderingContext2D, cx: number, top: number, h: number, w: number) {
  const sw = w * 0.34, headY = top + h * 0.52
  ctx.fillStyle = '#2ab359'; ctx.beginPath()
  ctx.moveTo(cx - sw / 2, top); ctx.lineTo(cx + sw / 2, top)
  ctx.lineTo(cx + sw / 2, headY); ctx.lineTo(cx + w / 2, headY)
  ctx.lineTo(cx, top + h); ctx.lineTo(cx - w / 2, headY)
  ctx.lineTo(cx - sw / 2, headY); ctx.closePath(); ctx.fill()
}

function drawCornerBolts(ctx: CanvasRenderingContext2D, w: number, h: number, inset = 18) {
  ctx.fillStyle = 'rgba(220,226,232,0.45)'
  for (const x of [inset, w - inset]) for (const y of [inset, h - inset]) {
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill()
  }
}

function makeSigns() {
  const f = '"Helvetica Neue", Helvetica, Arial, sans-serif'
  const text = (ctx: CanvasRenderingContext2D, s: string, x: number, y: number, spec: string, col: string, align: CanvasTextAlign = 'left') => {
    ctx.fillStyle = col; ctx.font = `${spec} ${f}`; ctx.textAlign = align; ctx.fillText(s, x, y)
  }

  const entryFascia = sign(1024, 192, ctx => {
    const grad = ctx.createLinearGradient(0, 0, 0, 192)
    grad.addColorStop(0, '#242930'); grad.addColorStop(1, '#1b1f25')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 192)
    ctx.fillStyle = '#c81c24'; ctx.fillRect(0, 178, 1024, 14)
    ctx.strokeStyle = 'rgba(220,225,230,0.28)'; ctx.lineWidth = 3; ctx.strokeRect(10, 10, 1004, 162)
    drawCornerBolts(ctx, 1024, 176, 22)
    drawCross(ctx, 32, 48, 84)
    text(ctx, 'WENGEN — MÄNNLICHEN', 138, 92, '700 42px', '#f3f1eb')
    text(ctx, 'LUFTSEILBAHN · TALSTATION LWM', 140, 134, '500 21px', '#b8c0c8')
    ctx.fillStyle = 'rgba(215,220,225,0.28)'; ctx.fillRect(720, 42, 2, 104)
    text(ctx, '1283 m ü. M.', 990, 92, '700 32px', '#f3f1eb', 'right')
    text(ctx, 'BERNER OBERLAND', 990, 134, '500 20px', '#afb7c0', 'right')
  }, { roughness: 0.38, metalness: 0.16, emissive: 0.18 })

  const dockWall = sign(1024, 192, ctx => {
    ctx.fillStyle = '#1e2329'; ctx.fillRect(0, 0, 1024, 192)
    ctx.fillStyle = '#c81c24'; ctx.fillRect(0, 180, 1024, 12)
    ctx.strokeStyle = 'rgba(215,220,225,0.24)'; ctx.lineWidth = 3; ctx.strokeRect(10, 10, 1004, 164)
    drawCornerBolts(ctx, 1024, 176, 22)
    drawCross(ctx, 36, 46, 88)
    text(ctx, 'WENGEN', 152, 104, '700 66px', '#f2f0ea')
    text(ctx, 'TALSTATION · LUFTSEILBAHN WENGEN–MÄNNLICHEN', 154, 146, '500 20px', '#b5bdc6')
    text(ctx, '1283 m', 988, 98, '700 46px', '#f2f0ea', 'right')
    text(ctx, 'ü. M.', 988, 138, '500 24px', '#aeb6bf', 'right')
  }, { roughness: 0.34, metalness: 0.12, emissive: 0.30 })

  const transom = sign(768, 160, ctx => {
    ctx.fillStyle = '#1d2126'; ctx.fillRect(0, 0, 768, 160)
    ctx.strokeStyle = 'rgba(210,218,224,0.22)'; ctx.lineWidth = 3; ctx.strokeRect(6, 6, 756, 148)
    ctx.fillStyle = '#c81c24'; ctx.fillRect(24, 30, 136, 100)
    text(ctx, 'KABINE', 42, 66, '700 21px', '#f4f3ef'); text(ctx, '1', 78, 118, '700 52px', '#f4f3ef')
    text(ctx, 'EINSTIEG', 184, 78, '700 42px', '#f4f3ef')
    text(ctx, 'BOARDING · EMBARQUEMENT', 184, 118, '500 22px', '#b8c0c8')
    drawDownArrow(ctx, 682, 38, 84, 68)
  }, { roughness: 0.28, metalness: 0.10, emissive: 0.36 })

  const routeBoard = sign(512, 640, ctx => {
    ctx.fillStyle = '#21262c'; ctx.fillRect(0, 0, 512, 640)
    ctx.strokeStyle = 'rgba(220,224,228,0.36)'; ctx.lineWidth = 4; ctx.strokeRect(14, 14, 484, 612)
    drawCross(ctx, 36, 36, 52)
    text(ctx, 'LWM · ROUTE 01', 106, 66, '700 30px', '#f2f0ea')
    text(ctx, 'WENGEN — MÄNNLICHEN', 106, 90, '500 18px', '#adb4bc')
    ctx.fillStyle = '#c81c24'; ctx.fillRect(36, 108, 440, 4)
    ctx.fillStyle = '#2a323b'; ctx.fillRect(36, 130, 440, 180)
    ctx.beginPath()
    ctx.moveTo(46, 294); ctx.lineTo(134, 272); ctx.lineTo(260, 212); ctx.lineTo(396, 158)
    ctx.lineTo(466, 174); ctx.lineTo(466, 304); ctx.lineTo(46, 304); ctx.closePath()
    ctx.fillStyle = 'rgba(195,210,225,0.18)'; ctx.fill()
    ctx.strokeStyle = '#d82830'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(76, 278); ctx.lineTo(398, 162); ctx.stroke()
    for (const [nx, ny] of [[76, 278], [398, 162]]) {
      ctx.fillStyle = '#f4f3ef'; ctx.beginPath(); ctx.arc(nx, ny, 6, 0, Math.PI * 2); ctx.fill()
    }
    text(ctx, '1283 m', 54, 252, '700 22px', '#f0efe9'); text(ctx, '2230 m', 344, 198, '700 22px', '#f0efe9')
    text(ctx, 'Wengen', 54, 298, '500 17px', '#b4bcc4'); text(ctx, 'Männlichen', 332, 222, '500 17px', '#b4bcc4')
    const rows: [string, string][] = [
      ['HÖHENDIFFERENZ', '+ 947 m'], ['STRECKENLÄNGE', '1 909 m'], ['FAHRZEIT', '5 min'],
      ['BETRIEBSZEIT', '08:15 – 17:15'], ['TAKT', 'alle 20 min'], ['ANLAGE', '71.057'],
    ]
    rows.forEach(([k, v], i) => {
      const y = 362 + i * 42
      text(ctx, k, 40, y, '600 18px', '#9aa2ab'); text(ctx, v, 472, y, '600 20px', '#f0efe9', 'right')
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(40, y + 12, 432, 1.5)
    })
  }, { roughness: 0.30, metalness: 0.12, emissive: 0.28 })

  const ticketHeader = sign(512, 128, ctx => {
    ctx.fillStyle = '#22262c'; ctx.fillRect(0, 0, 512, 128)
    ctx.fillStyle = '#c81c24'; ctx.fillRect(0, 0, 14, 128)
    text(ctx, 'KASSE · TICKETS', 38, 70, '700 38px', '#f2f0ea')
    text(ctx, 'INFORMATION · SKIPASS', 38, 104, '500 20px', '#aeb6bf')
  }, { roughness: 0.30, metalness: 0.10, emissive: 0.34 })

  const clock = sign(256, 256, ctx => {
    ctx.clearRect(0, 0, 256, 256)
    ctx.fillStyle = '#242930'; ctx.beginPath(); ctx.arc(128, 128, 124, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#9aa3aa'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.stroke()
    const face = ctx.createRadialGradient(118, 114, 16, 128, 128, 112)
    face.addColorStop(0, '#f3f1ea'); face.addColorStop(0.86, '#eae6dc'); face.addColorStop(1, '#d3cfc3')
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2); ctx.fill()
    for (let i = 0; i < 60; i++) {
      const m = i % 5 === 0
      ctx.save(); ctx.translate(128, 128); ctx.rotate((i / 60) * Math.PI * 2)
      ctx.fillStyle = '#181a1d'; ctx.fillRect(m ? -4.5 : -1.8, -104, m ? 9 : 3.6, m ? 24 : 10); ctx.restore()
    }
    ctx.fillStyle = '#242628'; ctx.beginPath(); ctx.arc(128, 128, 5, 0, Math.PI * 2); ctx.fill()
  }, { roughness: 0.22, metalness: 0.15, emissive: 0.26 })

  const exit = sign(768, 144, ctx => {
    ctx.fillStyle = '#1e2228'; ctx.fillRect(0, 0, 768, 144)
    drawCross(ctx, 32, 32, 80)
    text(ctx, 'WENGEN', 148, 72, '700 51px', '#f2f0ea')
    text(ctx, 'AUSGANG  ·  VILLAGE', 150, 110, '500 23px', '#c6cace')
    drawDownArrow(ctx, 694, 31, 80, 62)
  }, { roughness: 0.28, metalness: 0.10, emissive: 0.36 })

  const gateHeader = sign(768, 144, ctx => {
    ctx.fillStyle = '#1e2228'; ctx.fillRect(0, 0, 768, 144)
    ctx.fillStyle = '#2ab359'; ctx.fillRect(0, 0, 18, 144)
    text(ctx, 'LUFTSEILBAHN MÄNNLICHEN', 40, 64, '700 34px', '#f2f0ea')
    text(ctx, 'BEREIT ZUM EINSTIEG · READY FOR BOARDING', 40, 106, '500 20px', '#b4bcc4')
    drawDownArrow(ctx, 696, 32, 80, 64)
  }, { roughness: 0.26, metalness: 0.10, emissive: 0.38 })

  const gateReader = sign(192, 256, ctx => {
    ctx.fillStyle = '#1a1e24'; ctx.fillRect(0, 0, 192, 256)
    ctx.strokeStyle = '#3a424c'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, 176, 240)
    drawDownArrow(ctx, 96, 42, 92, 78)
    text(ctx, 'TICKET', 96, 184, '700 24px', '#e8ecf0', 'center')
    text(ctx, 'SKIPASS · QR', 96, 214, '500 18px', '#9aa4b0', 'center')
  }, { roughness: 0.25, metalness: 0.12, emissive: 0.34 })

  const wanderweg = (label: string, time: string, rightArrow: boolean) =>
    sign(384, 96, ctx => {
      ctx.clearRect(0, 0, 384, 96); ctx.fillStyle = '#e5ba20'; ctx.beginPath()
      if (rightArrow) {
        ctx.moveTo(6, 10); ctx.lineTo(318, 10); ctx.lineTo(378, 48); ctx.lineTo(318, 86); ctx.lineTo(6, 86)
      } else {
        ctx.moveTo(378, 10); ctx.lineTo(66, 10); ctx.lineTo(6, 48); ctx.lineTo(66, 86); ctx.lineTo(378, 86)
      }
      ctx.closePath(); ctx.fill()
      ctx.strokeStyle = 'rgba(26,28,30,0.55)'; ctx.lineWidth = 2.5; ctx.stroke()
      const tx = rightArrow ? 316 : 68
      ctx.fillStyle = '#f4f3ef'; ctx.fillRect(tx - (rightArrow ? 0 : 28), 26, 28, 44)
      ctx.fillStyle = '#c81c24'; ctx.fillRect(tx + (rightArrow ? 8 : -20), 26, 12, 44)
      const x = rightArrow ? 22 : 362, al: CanvasTextAlign = rightArrow ? 'left' : 'right'
      text(ctx, label, x, 44, '700 23px', '#1a1c1e', al); text(ctx, time, x, 74, '600 20px', '#1a1c1e', al)
    }, { roughness: 0.42, metalness: 0.14, emissive: 0.12 })

  // Lit painterly alpha-cutout geranium and alpine trailing greenery for planters and chalet troughs
  const foliage = sign(384, 192, ctx => {
    ctx.clearRect(0, 0, 384, 192)
    let seed = 7919
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff)
    const greens = ['#1c331e', '#264427', '#335531', '#42663a', '#2c4b2a']
    for (let i = 0; i < 84; i++) {
      const lx = 18 + rnd() * 348, ly = 86 + rnd() * 102, rx = 13 + rnd() * 19, ry = 9 + rnd() * 14
      ctx.save(); ctx.translate(lx, ly); ctx.rotate((rnd() - 0.5) * 1.6)
      ctx.fillStyle = greens[i % greens.length]; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = 'rgba(16,30,17,0.48)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-rx * 0.68, 0); ctx.lineTo(rx * 0.68, 0); ctx.stroke()
      ctx.restore()
    }
    const reds = ['#841820', '#a42029', '#be3137', '#d14c52', '#dd7478']
    for (let b = 0; b < 13; b++) {
      const bx = 28 + b * 27.5 + (rnd() - 0.5) * 14, by = 48 + rnd() * 76
      ctx.strokeStyle = '#294426'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(bx, by + 4); ctx.lineTo(bx + (rnd() - 0.5) * 14, 188); ctx.stroke()
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2 + rnd() * 0.5, d = 4.5 + rnd() * 9.5
        ctx.fillStyle = reds[(b + p) % reds.length]
        ctx.beginPath(); ctx.arc(bx + Math.cos(a) * d, by + Math.sin(a) * d, 5.2 + rnd() * 3.4, 0, Math.PI * 2); ctx.fill()
      }
      ctx.fillStyle = '#5e1016'; ctx.beginPath(); ctx.arc(bx, by, 2.8, 0, Math.PI * 2); ctx.fill()
    }
  }, { roughness: 0.86, metalness: 0.0, emissive: 0.0, castShadow: true })

  return {
    entryFascia, dockWall, transom, routeBoard, ticketHeader, clock, gateHeader, gateReader, foliage, exit,
    trailUpL: wanderweg('Männlichen', '2 h 30', false), trailUpR: wanderweg('Männlichen', '2 h 30', true),
    trailDownR: wanderweg('Lauterbrunnen', '1 h 10', true), trailDownL: wanderweg('Lauterbrunnen', '1 h 10', false),
  }
}

function addFoliage(kit: Architecture, mat: THREE.Material, x: number, baseY: number, z: number, len: number, depth: number, h: number, yaw = 0) {
  const pt = frame(x, baseY + h * 0.42, z, yaw)
  const addCard = (pos: Vec3, w: number, ch: number, a: number) => {
    kit.panel(mat, ...pos, w, ch, a); kit.panel(mat, ...pos, w, ch, a + Math.PI)
  }
  addCard(pt(0, 0, -depth * 0.16), len * 0.95, h, yaw + 0.04)
  addCard(pt(0, 0.03, depth * 0.16), len * 0.95, h * 0.95, yaw - 0.04)
  const cw = Math.min(0.54, depth * 0.98)
  for (let i = -1; i <= 1; i++) addCard(pt(i * len * 0.30, 0.01, 0), cw, h * 0.95, yaw + Math.PI / 2 + i * 0.22)
}

function addBench(kit: Architecture, s: Surfaces, x: number, y: number, z: number, len: number, yaw = 0) {
  const pt = frame(x, y, z, yaw)
  kit.contactPad(...pt(0, 0.005, -0.02), len + 0.26, 0.78, yaw)
  for (const sx of [-len * 0.38, len * 0.38]) {
    // Anchor baseplate + slim folded-steel Swiss legs + backrest gusset arm
    kit.box(s.steel, ...pt(sx, 0.014, 0), 0.13, 0.028, 0.50, 0, yaw)
    kit.box(s.steel, ...pt(sx, 0.22, -0.17), 0.055, 0.42, 0.075, 0, yaw)
    kit.box(s.steel, ...pt(sx, 0.22, 0.17), 0.055, 0.42, 0.075, 0, yaw)
    kit.box(s.steel, ...pt(sx, 0.41, 0), 0.06, 0.05, 0.44, 0, yaw)
    kit.box(s.steel, ...pt(sx, 0.64, -0.20), 0.05, 0.46, 0.055, -0.15, yaw)
  }
  for (const sz of [-0.145, 0, 0.145]) {
    kit.box(s.timber, ...pt(0, 0.458, sz), len, 0.048, 0.11, 0, yaw)
    for (const sx of [-len * 0.38, len * 0.38]) kit.box(s.metal, ...pt(sx, 0.484, sz), 0.022, 0.006, 0.022, 0, yaw)
  }
  for (const [sy, sz] of [[0.68, -0.215], [0.83, -0.238]]) kit.box(s.timber, ...pt(0, sy, sz), len, 0.105, 0.042, -0.15, yaw)
}

function addPlanter(kit: Architecture, s: Surfaces, foliage: THREE.Material, x: number, y: number, z: number, w: number, d: number, h = 0.54) {
  kit.contactPad(x, y + 0.005, z, w + 0.34, d + 0.34)
  kit.box(s.stone, x, y + h * 0.5, z, w, h, d)
  // Recessed shadow reveal directly under coping overhang
  kit.box(s.steel, x, y + h - 0.01, z, w + 0.02, 0.024, d + 0.02)
  kit.box(s.concrete, x, y + h + 0.032, z, w + 0.10, 0.064, d + 0.10)
  kit.box(C.bark, x, y + h - 0.005, z, w - 0.14, 0.08, d - 0.14)
  addFoliage(kit, foliage, x, y + h, z, w - 0.14, d - 0.06, 0.56, 0)
}

function addLantern(kit: Architecture, s: Surfaces, x: number, y: number, z: number, h = 3.55) {
  // Cast-iron stepped pedestal flange grounded onto wall coping (y=0.65) or paving
  kit.box(s.steel, x, y + 0.03, z, 0.28, 0.06, 0.28)
  kit.rod(s.steel, [x, y + 0.06, z], [x, y + 0.44, z], 0.095, 8)
  kit.rod(s.steel, [x, y + 0.44, z], [x, y + 0.54, z], 0.072, 8)
  kit.rod(s.steel, [x, y + 0.54, z], [x, y + h - 0.40, z], 0.048, 8)
  kit.rod(s.steel, [x, y + h - 0.46, z], [x, y + h - 0.38, z], 0.085, 8)
  kit.box(s.steel, x, y + h - 0.36, z, 0.34, 0.055, 0.34)
  kit.box(s.light, x, y + h - 0.19, z, 0.18, 0.26, 0.18)
  kit.box(s.glass, x, y + h - 0.19, z, 0.25, 0.29, 0.25)
  for (const sx of [-0.135, 0.135]) for (const sz of [-0.135, 0.135]) {
    kit.rod(s.steel, [x + sx, y + h - 0.35, z + sz], [x + sx, y + h - 0.02, z + sz], 0.013, 6)
  }
  kit.box(s.steel, x, y + h, z, 0.44, 0.065, 0.44)
  kit.box(s.steel, x, y + h + 0.065, z, 0.26, 0.065, 0.26)
  kit.rod(s.bronze, [x, y + h + 0.095, z], [x, y + h + 0.21, z], 0.022, 8)
}

function addChalet(
  kit: Architecture, s: Surfaces, foliage: THREE.Material, cx: number, baseY: number, cz: number,
  w: number, d: number, floors: number, yaw = 0, balcony = true,
) {
  const pt = frame(cx, baseY, cz, yaw)
  const groundH = 2.85, upperH = floors * 2.65, eaveY = groundH + upperH
  const slope = 0.40, ohX = 1.25, ohZ = 1.35, halfZ = d * 0.5 + ohZ, ridge = Math.tan(slope) * d * 0.5

  const fDepth = Math.max(1.2, baseY + 6.5)
  kit.box(s.stone, ...pt(0, -fDepth * 0.5, 0), w + 0.36, fDepth, d + 0.36, 0, yaw)
  // Raised dressed-granite damp-proof plinth skirt on ground floor
  kit.box(s.stone, ...pt(0, 0.28, 0), w + 0.10, 0.56, d + 0.10, 0, yaw)
  kit.box(s.plaster, ...pt(0, groundH * 0.5, 0), w, groundH, d, 0, yaw)
  kit.box(s.timber, ...pt(0, groundH + upperH * 0.5, 0), w + 0.16, upperH, d + 0.16, 0, yaw)
  kit.box(s.timberDark, ...pt(0, groundH, 0), w + 0.36, 0.22, d + 0.36, 0, yaw)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    kit.box(s.stone, ...pt(sx * w * 0.5, groundH * 0.5, sz * d * 0.5), 0.38, groundH, 0.38, 0, yaw)
    kit.box(s.timberDark, ...pt(sx * (w * 0.5 + 0.06), groundH + upperH * 0.5, sz * (d * 0.5 + 0.06)), 0.24, upperH + 0.1, 0.24, 0, yaw)
  }
  for (let i = 0; i < 4; i++) {
    const sh = ridge / 4
    kit.box(s.timber, ...pt(0, eaveY + (i + 0.5) * sh, 0), w + 0.06, sh + 0.04, d * (1 - (i * 2 + 1) * 0.12), 0, yaw)
  }

  const slopeLen = halfZ / Math.cos(slope)
  for (const side of [-1, 1]) {
    const midY = eaveY + ridge - Math.tan(slope) * (halfZ * 0.5) + 0.16
    kit.box(s.slate, ...pt(0, midY, side * halfZ * 0.5), w + ohX * 2, 0.18, slopeLen + 0.12, side * slope, yaw)
    kit.box(s.timber, ...pt(0, midY - 0.13, side * halfZ * 0.5), w + ohX * 1.92, 0.10, slopeLen, side * slope, yaw)
    const ey = eaveY + ridge - Math.tan(slope) * halfZ
    kit.box(s.timberDark, ...pt(0, ey + 0.06, side * halfZ), w + ohX * 2.04, 0.24, 0.10, 0, yaw)
    // Snow-guard steel rail & rain gutter
    kit.rod(s.steel, pt(-w * 0.5 - ohX * 0.9, ey + 0.26, side * (halfZ - 0.45)),
      pt(w * 0.5 + ohX * 0.9, ey + 0.26, side * (halfZ - 0.45)), 0.025, 6)
    kit.rod(s.metal, pt(-w * 0.5 - ohX * 1.0, ey - 0.04, side * (halfZ + 0.07)),
      pt(w * 0.5 + ohX * 1.0, ey - 0.04, side * (halfZ + 0.07)), 0.042, 6)
    for (let rx = -w * 0.46; rx <= w * 0.46 + 0.01; rx += 1.25) {
      kit.box(s.timberDark, ...pt(rx, ey + 0.02, side * (halfZ - 0.48)), 0.11, 0.14, 1.0, side * slope, yaw)
    }
  }
  kit.box(s.timberDark, ...pt(0, eaveY + ridge + 0.22, 0), w + ohX * 2.1, 0.26, 0.28, 0, yaw)
  for (const pf of [-0.65, 0, 0.65]) {
    const pz = pf * d * 0.5
    kit.box(s.timberDark, ...pt(0, eaveY + ridge - Math.tan(slope) * Math.abs(pz) - 0.18, pz), w + ohX * 2.05, 0.22, 0.18, 0, yaw)
  }
  kit.box(s.stone, ...pt(w * 0.24, eaveY + ridge + 0.55, d * 0.16), 0.85, 1.85, 0.85, 0, yaw)
  kit.box(s.slate, ...pt(w * 0.24, eaveY + ridge + 1.52, d * 0.16), 1.06, 0.12, 1.06, 0, yaw)

  const addWin = (lx: number, ly: number, lz: number, wyaw: number, ww = 1.15, wh = 1.32) => {
    const [bx, by, bz] = pt(lx, ly, lz), ny = yaw + wyaw, wpt = frame(bx, by, bz, ny)
    // Recessed glazed interior depth box + deep surround jambs + drip sill + louvered shutters
    kit.box(s.timberDark, ...wpt(0, 0, 0.02), ww + 0.16, wh + 0.14, 0.08, 0, ny)
    kit.panel(s.chaletWindow, ...wpt(0, 0, 0.068), ww - 0.04, wh - 0.04, ny)
    kit.panel(s.glass, ...wpt(0, 0, 0.086), ww - 0.04, wh - 0.04, ny)
    kit.box(C.whiteTrim, ...wpt(0, wh * 0.5 + 0.045, 0.095), ww + 0.20, 0.09, 0.12, 0, ny)
    kit.box(C.whiteTrim, ...wpt(0, -wh * 0.5 - 0.045, 0.115), ww + 0.24, 0.095, 0.18, 0, ny)
    for (const side of [-1, 1]) {
      kit.box(C.whiteTrim, ...wpt(side * (ww * 0.5 + 0.03), 0, 0.088), 0.065, wh + 0.02, 0.08, 0, ny)
    }
    kit.box(C.whiteTrim, ...wpt(0, 0, 0.092), 0.045, wh - 0.02, 0.04, 0, ny)
    kit.box(C.whiteTrim, ...wpt(0, 0.14, 0.092), ww - 0.02, 0.045, 0.04, 0, ny)
    for (const side of [-1, 1]) {
      const sx = side * (ww * 0.5 + 0.28)
      kit.box(C.shutter, ...wpt(sx, 0, 0.098), 0.44, wh, 0.055, 0, ny)
      kit.box(s.timberDark, ...wpt(sx, 0, 0.124), 0.32, wh - 0.16, 0.015, 0, ny)
      for (const hy of [-wh * 0.32, wh * 0.32]) {
        kit.box(s.steel, ...wpt(sx - side * 0.13, hy, 0.130), 0.18, 0.032, 0.012, 0, ny)
      }
    }
  }

  const bays = Math.max(2, Math.floor(w / 2.7))
  for (let i = 0; i < bays; i++) {
    const lx = -w * 0.34 + (i / (bays - 1)) * w * 0.68
    if (i === 1 && bays >= 3) {
      kit.box(s.timberDark, ...pt(lx, 1.15, -d * 0.5 - 0.03), 1.32, 2.3, 0.12, 0, yaw)
      kit.box(s.stone, ...pt(lx, 0.08, -d * 0.5 - 0.32), 1.65, 0.16, 0.58, 0, yaw)
    } else addWin(lx, 1.52, -d * 0.5 - 0.02, Math.PI, 1.25, 1.35)
    for (let f = 0; f < floors; f++) addWin(lx, groundH + f * 2.65 + 1.38, -d * 0.5 - 0.10, Math.PI, 1.12, 1.32)
  }
  for (let f = 0; f < floors; f++) for (const oz of [-0.18, 0.18]) {
    addWin(-w * 0.5 - 0.10, groundH + f * 2.65 + 1.38, oz * d, -Math.PI / 2, 1.05, 1.26)
  }

  if (balcony) {
    const by = groundH + 0.08, bz = -d * 0.5 - 0.72
    kit.box(s.planks, ...pt(0, by, bz), w + 0.4, 0.16, 1.35, 0, yaw)
    kit.box(s.timberDark, ...pt(0, by + 0.96, bz - 0.62), w + 0.44, 0.09, 0.11, 0, yaw)
    kit.box(s.timberDark, ...pt(0, by + 0.14, bz - 0.62), w + 0.42, 0.07, 0.08, 0, yaw)
    for (let sx = -w * 0.48; sx <= w * 0.48 + 0.01; sx += 0.34) {
      kit.box(s.timber, ...pt(sx, by + 0.54, bz - 0.62), 0.11, 0.78, 0.04, 0, yaw)
    }
    for (let cx2 = -w * 0.42; cx2 <= w * 0.42 + 0.01; cx2 += w * 0.28) {
      kit.beam(s.timberDark, pt(cx2, by - 0.95, -d * 0.5), pt(cx2, by - 0.06, bz - 0.45), 0.14, 0.16)
    }
    for (let fx = -w * 0.35; fx <= w * 0.35 + 0.01; fx += 2.2) {
      kit.box(s.timberDark, ...pt(fx, by + 0.92, bz - 0.76), 1.36, 0.20, 0.22, 0, yaw)
      addFoliage(kit, foliage, ...pt(fx, by + 1.00, bz - 0.76), 1.34, 0.26, 0.48, yaw)
    }
  }
}

function addBullwheel(kit: Architecture, s: Surfaces, cx: number, cy: number, cz: number, r: number) {
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2
    const p0: Vec3 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r]
    kit.beam(s.steel, p0, [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r], 0.24, 0.28)
    if (i % 2 === 0) kit.beam(s.steel, [cx, cy, cz], p0, 0.16, 0.18)
  }
  kit.rod(s.metal, [cx, cy - 1.35, cz], [cx, cy + 0.95, cz], 0.36, 12)
  kit.rod(s.steel, [cx, cy + 0.22, cz], [cx, cy + 0.34, cz], 0.56, 12)
  kit.rod(s.red, [cx, cy - 1.55, cz], [cx, cy - 0.65, cz], 0.64, 12)
  kit.box(s.steel, cx, cy - 1.95, cz, 1.85, 0.75, 1.85)
}

export function createWengen(s: Surfaces) {
  const kit = new Architecture()
  const signs = makeSigns()

  // Village approach, plaza paving and sloped embankments
  kit.box(s.paving, -22.8, -0.15, 0.1, 25.6, 0.3, 10.7)
  kit.box(s.concrete, -22.8, -3.15, 0.1, 25.6, 5.7, 10.7)
  kit.box(s.paving, -37.2, -0.48, 0.1, 3.6, 0.3, 10.7, 0, 0, 0.20)
  kit.box(s.concrete, -37.2, -3.45, 0.1, 3.6, 5.6, 10.7)
  for (const sz of [-1.76, 1.76, -4.96, 4.96]) kit.box(s.stone, -22.6, 0.0015, sz, 24.0, 0.003, 0.105)
  for (let gx = -32; gx <= -12.8; gx += 3.2) kit.box(s.stone, gx, 0.0015, 0, 0.065, 0.003, 9.8)
  kit.box(C.darkMat, -10.68, 0.0012, 0, 0.14, 0.0024, 9.6)
  for (let dz = -4.65; dz <= 4.66; dz += 0.24) kit.box(s.metal, -10.68, 0.0028, dz, 0.12, 0.0024, 0.08)
  kit.box(s.metal, -10.0, 0.0025, 0, 1.24, 0.005, 3.30)
  kit.box(C.darkMat, -10.0, 0.004, 0, 1.14, 0.006, 3.20)
  for (let mx = -10.48; mx <= -9.52; mx += 0.12) kit.box(s.metal, mx, 0.0075, 0, 0.028, 0.003, 3.12)

  kit.box(s.paving, -13.85, -0.15, 8.2, 7.6, 0.3, 6.2)
  kit.box(s.concrete, -13.85, -3.15, 8.2, 7.6, 5.7, 6.2)

  kit.box(s.stone, -24.5, -1.65, -5.55, 28.4, 3.3, 0.85)
  kit.box(C.grass, -24.5, -2.45, -8.8, 29.0, 0.8, 6.9, -0.24)
  kit.box(C.grassDeep, -24.5, -4.15, -15.4, 29.4, 0.9, 9.0, -0.24)
  kit.box(C.stoneDark, -24.5, -4.8, -12.4, 29.4, 2.5, 14.8)
  kit.box(C.grass, 3.6, -2.95, -14.8, 28.4, 0.9, 10.8, -0.26)
  kit.box(C.stoneDark, 3.6, -4.9, -14.8, 28.4, 2.4, 10.8)

  kit.box(C.grass, -28.0, -0.95, 11.2, 21.4, 1.3, 11.6, 0.14)
  kit.box(C.stoneDark, -28.0, -3.8, 11.2, 21.4, 4.5, 11.6)
  kit.box(C.grass, -13.8, -1.45, 13.8, 8.0, 1.2, 6.4, 0.22)
  kit.box(C.stoneDark, -13.8, -4.1, 13.8, 8.0, 4.0, 6.4)
  kit.box(C.grass, 3.6, -2.65, 12.1, 28.4, 0.8, 10.2, 0.18)
  kit.box(C.stoneDark, 3.6, -4.8, 12.1, 28.4, 2.5, 10.2)
  kit.box(C.grass, 16.5, -2.35, -1.2, 3.4, 0.8, 36.4, 0, 0, -0.42)
  kit.box(C.stoneDark, 16.5, -4.6, -1.2, 3.4, 3.0, 36.4)

  // Village chalets and street furniture
  addChalet(kit, s, signs.foliage, -22.6, 0, 10.0, 10.6, 7.2, 2, 0, true)
  addChalet(kit, s, signs.foliage, -33.4, 0, 9.9, 8.6, 6.8, 2, 0.06, true)
  addChalet(kit, s, signs.foliage, -24.2, -5.8, -15.4, 9.6, 6.8, 1, -0.07, false)

  // North parapet wall (-Z): dressed granite masonry, coping overhang reveal, bolted balusters (chough at y=1.08)
  kit.box(s.stone, -23.6, 0.29, -5.58, 26.8, 0.58, 0.42)
  kit.box(s.steel, -23.6, 0.57, -5.58, 26.8, 0.024, 0.44)
  kit.box(s.concrete, -23.6, 0.61, -5.58, 26.8, 0.08, 0.50)
  for (let cx = -35.6; cx <= -11.4; cx += 2.2) kit.box(s.steel, cx, 0.651, -5.58, 0.014, 0.004, 0.50)
  kit.box(s.timber, -23.6, 1.04, -5.58, 26.8, 0.08, 0.10)
  for (let px = -36.5; px <= -10.8; px += 1.6) {
    kit.box(s.steel, px, 0.656, -5.58, 0.085, 0.014, 0.085)
    kit.rod(s.steel, [px, 0.65, -5.58], [px, 1.01, -5.58], 0.022, 6)
    kit.box(s.steel, px, 0.996, -5.58, 0.06, 0.014, 0.07)
  }
  kit.contactStrip(-23.6, 0.005, -5.12, 0.50, 26.6, -Math.PI / 2)
  for (const px of [-25.6, -19.6, -13.6]) addPlanter(kit, s, signs.foliage, px, 0, -5.32, 2.2, 0.54)
  for (const bx of [-22.6, -16.6]) addBench(kit, s, bx, 0, -5.22, 2.1, 0)

  // South parapet wall (+Z) & alpine ski rack
  kit.box(s.stone, -27.2, 0.22, 5.45, 19.6, 0.44, 0.36)
  kit.box(s.steel, -27.2, 0.43, 5.45, 19.6, 0.02, 0.38)
  kit.box(s.concrete, -27.2, 0.46, 5.45, 19.6, 0.06, 0.44)
  kit.contactStrip(-27.2, 0.005, 5.05, 0.46, 19.4, Math.PI / 2)
  addPlanter(kit, s, signs.foliage, -24.8, 0, 5.38, 2.6, 0.56, 0.52)
  addPlanter(kit, s, signs.foliage, -30.5, 0, 5.38, 2.2, 0.56, 0.52)
  // Mortised timber ski rack with steel post shoes, rubber bumper bar & realistic alpine skis
  kit.contactPad(-19.5, 0.005, 5.52, 2.55, 0.65)
  kit.box(s.timberDark, -19.5, 0.58, 5.58, 2.4, 0.085, 0.09)
  kit.box(s.timberDark, -19.5, 1.12, 5.66, 2.4, 0.085, 0.09)
  kit.box(C.darkMat, -19.5, 1.12, 5.61, 2.34, 0.04, 0.02)
  for (const sx of [-20.55, -18.45]) {
    kit.box(s.metal, sx, 0.03, 5.48, 0.14, 0.06, 0.16)
    kit.beam(s.timberDark, [sx, 0.05, 5.48], [sx, 1.24, 5.72], 0.095, 0.095)
  }
  ;([C.skiCrimson, C.skiSilver, C.skiNavy, C.skiSlate, C.skiOchre, C.skiCrimson] as Finish[]).forEach((col, i) => {
    const sx = -20.25 + i * 0.29
    for (const pair of [0, 0.095]) {
      const px = sx + pair
      kit.beam(col, [px, 0.03, 5.42], [px + 0.032, 1.66, 5.73], 0.070, 0.020)
      kit.beam(C.darkMat, [px, 0.03, 5.432], [px + 0.032, 1.65, 5.742], 0.070, 0.008)
      kit.box(s.steel, px + 0.016, 0.78, 5.54, 0.055, 0.19, 0.05, 0.18)
    }
  })

  // Fountain (Dorfbrunnen at exact -15.9, 7.6), Wanderweg signpost and route kiosk
  kit.contactPad(-15.9, 0.005, 7.6, 2.95, 1.75)
  kit.box(s.stone, -15.9, 0.018, 7.6, 2.66, 0.036, 1.46)
  kit.box(s.stone, -15.9, .31, 7.6, 2.35, .62, 1.15)
  // Dark stone basin interior floor & damp patina waterline band
  kit.box(C.wetStone, -15.9, 0.625, 7.6, 2.11, 0.02, 0.91)
  for (const side of [-1, 1]) {
    kit.box(s.stone, -15.9, .73, 7.6 + side * .515, 2.35, .22, .12)
    kit.box(s.concrete, -15.9, .85, 7.6 + side * .515, 2.41, .04, .16)
    kit.box(C.wetStone, -15.9, 0.76, 7.6 + side * 0.453, 2.11, 0.10, 0.012)
    kit.box(s.stone, -15.9 + side * 1.115, .73, 7.6, .12, .22, .91)
    kit.box(s.concrete, -15.9 + side * 1.115, .85, 7.6, .16, .04, .97)
    kit.box(C.wetStone, -15.9 + side * 1.053, 0.76, 7.6, 0.012, 0.10, 0.91)
  }
  // Traditional Swiss iron bucket-rest grate across the basin under the spout
  for (const gz of [7.46, 7.74]) kit.rod(s.steel, [-16.95, 0.855, gz], [-16.22, 0.855, gz], 0.012, 6)
  for (const gx of [-16.82, -16.58, -16.34]) kit.rod(s.steel, [gx, 0.855, 7.42], [gx, 0.855, 7.78], 0.009, 6)
  const basin = new THREE.PlaneGeometry(2.12, .92, 56, 24).rotateX(-Math.PI / 2)
  const water = new THREE.Mesh(basin, new THREE.MeshStandardMaterial({
    color: 0x4b807b, metalness: .14, roughness: .12, envMapIntensity: 1.5,
    transparent: true, opacity: .70, depthWrite: false,
  }))
  water.receiveShadow = true
  water.position.set(-15.9, .787, 7.6)
  const surface = basin.attributes.position
  const ripples = Array.from({ length: surface.count }, (_, i) =>
    Math.hypot(surface.getX(i) + .6, surface.getZ(i)))
  kit.contactPad(-17.15, 0.005, 7.6, 0.72, 0.72)
  kit.box(s.stone, -17.15, 0.11, 7.6, 0.44, 0.22, 0.44)
  kit.box(s.timber, -17.15, 0.96, 7.6, 0.34, 1.76, 0.34)
  kit.box(s.timberDark, -17.15, 1.82, 7.6, 0.40, 0.06, 0.40)
  kit.box(s.slate, -17.15, 1.89, 7.6, 0.48, 0.09, 0.48)
  kit.box(s.bronze, -17.15, 1.96, 7.6, 0.10, 0.08, 0.10)
  // Forged bronze fountain spout with rosette collar
  kit.box(s.bronze, -16.97, 1.28, 7.6, 0.05, 0.14, 0.14)
  kit.rod(s.bronze, [-16.98, 1.28, 7.6], [-16.52, 1.22, 7.6], 0.026, 8)
  kit.rod(s.glass, [-16.54, 1.20, 7.6], [-16.50, 0.78, 7.6], 0.017, 6)
  addBench(kit, s, -15.8, 0, 9.5, 2.3, Math.PI)

  // Wanderweg signpost with granite footing collar, bolted flange, blade clamps & Swiss trail finial
  kit.contactPad(-15.8, 0.005, 5.30, 0.56, 0.56)
  kit.rod(s.stone, [-15.8, 0, 5.30], [-15.8, 0.09, 5.30], 0.145, 10)
  kit.rod(s.steel, [-15.8, 0.09, 5.30], [-15.8, 0.13, 5.30], 0.105, 10)
  kit.rod(s.metal, [-15.8, 0.12, 5.30], [-15.8, 2.75, 5.30], 0.036, 10)
  kit.rod(s.red, [-15.8, 2.75, 5.30], [-15.8, 2.83, 5.30], 0.040, 10)
  kit.rod(C.whiteTrim, [-15.8, 2.78, 5.30], [-15.8, 2.80, 5.30], 0.041, 10)
  for (const cy of [2.22, 2.48]) kit.rod(s.steel, [-15.8, cy - 0.045, 5.30], [-15.8, cy + 0.045, 5.30], 0.048, 10)
  const wYaw = -Math.PI * 0.88, wnX = Math.sin(wYaw) * 0.014, wnZ = Math.cos(wYaw) * 0.014
  kit.panel(signs.trailUpL, -15.44 + wnX, 2.48, 5.21 + wnZ, 0.78, 0.20, wYaw)
  kit.panel(signs.trailUpR, -15.44 - wnX, 2.48, 5.21 - wnZ, 0.78, 0.20, wYaw + Math.PI)
  kit.panel(signs.trailDownR, -16.16 + wnX, 2.22, 5.39 + wnZ, 0.78, 0.20, wYaw)
  kit.panel(signs.trailDownL, -16.16 - wnX, 2.22, 5.39 - wnZ, 0.78, 0.20, wYaw + Math.PI)

  // Route kiosk with galvanized steel post shoes, timber knee braces & split-slate pitched roof
  const kYaw = -Math.PI * 0.68, kpt = frame(-12.9, 0, 5.45, kYaw)
  kit.contactPad(...kpt(0, 0.005, 0), 1.85, 0.76, kYaw)
  for (const sx of [-0.66, 0.66]) {
    kit.box(s.metal, ...kpt(sx, 0.015, 0), 0.19, 0.03, 0.19, 0, kYaw)
    kit.box(s.metal, ...kpt(sx, 0.10, 0), 0.14, 0.18, 0.14, 0, kYaw)
    kit.box(s.timberDark, ...kpt(sx, 1.35, 0), 0.12, 2.42, 0.12, 0, kYaw)
    kit.beam(s.timberDark, kpt(sx, 2.26, 0), kpt(sx - Math.sign(sx) * 0.24, 2.50, 0), 0.075, 0.075)
  }
  kit.box(s.steel, ...kpt(0, 1.52, 0), 1.24, 1.54, 0.08, 0, kYaw)
  kit.panel(signs.routeBoard, ...kpt(0, 1.52, 0.05), 1.16, 1.45, kYaw)
  kit.box(s.slate, ...kpt(0, 2.62, 0.18), 1.72, 0.09, 0.68, 0.34, kYaw)
  kit.box(s.slate, ...kpt(0, 2.62, -0.18), 1.72, 0.09, 0.68, -0.34, kYaw)
  kit.box(s.steel, ...kpt(0, 2.75, 0), 1.76, 0.06, 0.12, 0, kYaw)

  // Stone bollards, timber divider rail & planters at far west village edge
  for (const bz of [-4.4, -3.1, -1.8, -.6, .6, 1.8, 3.1, 4.4]) {
    kit.contactPad(-27.7, 0.005, bz, 0.42, 0.42)
    kit.rod(s.stone, [-27.7, 0, bz], [-27.7, 0.68, bz], 0.11, 10)
    kit.rod(s.metal, [-27.7, 0.68, bz], [-27.7, 0.74, bz], 0.115, 10)
  }
  kit.box(s.timber, -27.7, .78, 0, 9.2, .086, .14, 0, Math.PI / 2)
  for (const z of [-2.4, 0, 2.4]) {
    addPlanter(kit, s, signs.foliage, -28.35, 0, z, 1.1, 2.25, .65)
  }
  for (const lx of [-31.0, -23.0, -15.2]) addLantern(kit, s, lx, 0.65, -5.58, 2.95)
  addLantern(kit, s, -28.0, 0.49, 5.45, 3.11); addLantern(kit, s, -17.4, 0, 5.45, 3.6)

  // Station substructure, track pits and boarding platform
  kit.box(s.paving, -5.98, -0.15, -0.5, 8.04, 0.3, 8.2)
  kit.box(s.concrete, -5.98, -3.15, -0.5, 8.04, 5.7, 8.2)
  kit.box(s.paving, -6.07, -0.15, 5.5, 7.86, 0.3, 3.8)
  kit.box(s.concrete, -6.07, -3.15, 5.5, 7.86, 5.7, 3.8)
  kit.box(s.concrete, -6.1, -3.0, -7.5, 8.2, 6.0, 5.8)
  kit.box(s.concrete, 6.7, -3.18, -6.86, 17.4, 5.65, 7.08)

  kit.box(s.concrete, 0.12, -3.92, 1.9, 4.16, 4.15, 10.6)
  kit.box(s.concrete, 10.78, -3.92, 1.9, 4.36, 4.15, 10.6)
  for (const tx of [0, 10.8]) kit.box(C.darkMat, tx, -1.83, 1.5, 0.45, 0.04, 9.6)
  for (const wx of [-1.93, 2.17, 8.63, 12.93]) kit.box(C.yellow, wx, -0.75, 1.0, 0.04, 0.12, 7.8)
  for (const lz of [4.0, 4.4]) kit.rod(s.steel, [2.14, -1.85, lz], [2.14, -0.05, lz], 0.018, 6)
  for (let ly = -1.6; ly <= -0.35; ly += 0.32) kit.rod(s.steel, [2.14, ly, 4.0], [2.14, ly, 4.4], 0.014, 6)

  kit.box(s.concrete, 5.4, -3.0, 2.0, 6.4, 6.0, 10.7)
  kit.box(s.paving, 5.4, 0.005, 2.0, 6.2, 0.02, 10.5)
  kit.box(s.concrete, 14.19, -3.0, 1.6, 2.42, 6.0, 9.9)
  for (const rx of [2.38, 8.42]) {
    kit.rod(C.yellow, [rx, 1.04, -3.3], [rx, 1.04, 7.1], 0.026, 8)
    kit.rod(C.yellow, [rx, 0.56, -3.3], [rx, 0.56, 7.1], 0.02, 6)
    for (let rz = -3.2; rz <= 7.1; rz += 2.05) kit.rod(s.steel, [rx, 0, rz], [rx, 1.06, rz], 0.026, 8)
  }

  // Platform edge nosing, tactile safety warning line & glass safety rails
  kit.box(s.metal, -1.98, 0.003, -0.5, 0.07, 0.008, 8.1)
  kit.box(C.stoneDark, -2.04, 0.003, -0.5, 0.06, 0.008, 8.1)
  kit.box(C.yellow, -2.18, 0.004, -0.5, 0.13, 0.008, 8.0)
  kit.box(C.darkMat, -2.26, 0.004, -0.5, 0.03, 0.008, 8.0)
  kit.box(C.darkMat, -2.10, 0.005, 0, 0.25, 0.01, 2.15)
  for (let tz = -0.9; tz <= 0.91; tz += 0.3) kit.box(C.yellow, -2.08, 0.009, tz, 0.18, 0.006, 0.08)
  const addRail = (z0: number, z1: number) => {
    kit.rod(s.metal, [-2.02, 1.06, z0], [-2.02, 1.06, z1], 0.024, 10)
    kit.rod(s.metal, [-2.02, 0.16, z0], [-2.02, 0.16, z1], 0.016, 8)
    kit.panel(s.glass, -2.02, 0.56, (z0 + z1) * 0.5, z1 - z0 - 0.08, 0.78, -Math.PI / 2)
    const n = Math.max(2, Math.round((z1 - z0) / 1.05) + 1)
    for (let i = 0; i < n; i++) {
      const pz = z0 + (i / (n - 1)) * (z1 - z0)
      kit.rod(s.metal, [-2.02, 0, pz], [-2.02, 1.06, pz], 0.022, 8)
      kit.rod(s.steel, [-2.02, 0, pz], [-2.02, 0.045, pz], 0.062, 8)
      // Stainless glass clamp spigots
      for (const cy of [0.24, 0.88]) kit.box(s.metal, -2.02, cy, pz, 0.055, 0.045, 0.065)
    }
  }
  addRail(-4.35, -1.18); addRail(1.18, 3.55)
  for (const ez of [-1.18, 1.18]) kit.rod(s.red, [-2.02, 0.76, ez], [-2.02, 0.98, ez], 0.028, 8)
  kit.panel(s.glass, -2.26, 0.56, 4.05, 1.0, 0.92, -Math.PI / 2)

  // Station west facade, sloped aluminum sills, dark-larch backing vs proud warm larch fins, clock & canopy
  for (const side of [-1, 1]) {
    kit.box(s.concrete, -10.0, 0.34, side * 4.35, 0.45, 0.68, 4.9)
    // Recessed dark plinth reveal + sloped anthracite aluminum exterior window sill
    kit.box(s.steel, -10.22, 0.04, side * 4.35, 0.04, 0.08, 4.86)
    kit.box(s.steel, -10.06, 0.695, side * 3.72, 0.56, 0.055, 3.44)
    kit.contactStrip(-10.48, 0.005, side * 4.35, 0.46, 4.9, Math.PI)
    kit.box(s.timber, -10.05, 1.92, side * 1.88, 3.85, 0.56, 0.38, 0, 0, Math.PI / 2)
    kit.box(s.steel, -10.34, 1.92, side * 1.88, 0.06, 3.85, 0.42)
    kit.box(s.steel, -10.05, 0.04, side * 1.88, 0.64, 0.08, 0.46)
    kit.beam(s.timber, [-10.05, 2.95, side * 1.72], [-10.05, 3.62, side * 1.05], 0.24, 0.42)
    kit.panel(s.glass, -10.0, 2.28, side * 3.72, 3.3, 3.2, -Math.PI / 2)
    for (const mz of [2.08, 3.18, 4.28, 5.38]) kit.box(s.steel, -10.0, 2.28, side * mz, 0.14, 3.24, 0.09)
    kit.box(s.steel, -10.0, 1.38, side * 3.72, 0.12, 0.05, 3.32)
    kit.box(s.steel, -10.0, 2.48, side * 3.72, 0.14, 0.08, 3.32)
    kit.box(s.steel, -10.0, 3.86, side * 3.72, 0.18, 0.12, 3.36)
    // Dark smoked-larch recessed wall behind warm honey-larch vertical architectural fins
    kit.box(s.timberDark, -10.0, 4.35, side * 6.08, 8.7, 0.42, 1.38, 0, 0, Math.PI / 2)
    kit.box(s.steel, -10.22, 0.06, side * 6.08, 0.16, 0.12, 1.42)
    kit.box(s.steel, -10.22, 8.66, side * 6.08, 0.16, 0.10, 1.42)
    for (let fz = 5.45; fz <= 6.72; fz += 0.42) kit.box(s.timber, -10.28, 4.35, side * fz, 8.58, 0.20, 0.09, 0, 0, Math.PI / 2)
  }
  kit.box(s.timber, -10.05, 3.72, 0, 0.56, 0.36, 4.14)
  kit.box(s.steel, -10.20, 3.24, 0, 0.08, 0.56, 2.66)
  kit.panel(signs.transom, -10.26, 3.24, 0, 2.58, 0.50, -Math.PI / 2)

  kit.box(s.stone, -10.24, 1.04, 3.32, 0.44, 0.09, 2.05)
  kit.box(s.steel, -10.16, 2.66, 3.32, 0.07, 0.48, 1.92)
  kit.panel(signs.ticketHeader, -10.21, 2.66, 3.32, 1.84, 0.44, -Math.PI / 2)
  kit.box(s.steel, -10.16, 1.62, -3.28, 0.08, 1.56, 1.24)
  kit.panel(signs.routeBoard, -10.22, 1.62, -3.28, 1.18, 1.48, -Math.PI / 2)
  // Swiss SBB-style station clock (exact coordinates for animated hands)
  kit.rod(s.steel, [-10.06, 3.22, -3.12], [-10.29, 3.22, -3.12], 0.415, 24)
  kit.rod(s.metal, [-10.27, 3.22, -3.12], [-10.305, 3.22, -3.12], 0.398, 24)
  kit.panel(signs.clock, -10.31, 3.22, -3.12, 0.78, 0.78, -Math.PI / 2)

  // Entry canopy with bolted strut gusset plates, recessed light channels & brushed aluminum drip cap
  kit.box(s.steel, -11.5, 4.14, 0, 3.05, 0.44, 11.2)
  kit.box(s.metal, -11.5, 4.37, 0, 3.09, 0.04, 11.26)
  kit.box(s.timber, -11.5, 3.90, 0, 2.92, 0.08, 10.9)
  kit.box(s.red, -13.03, 3.95, 0, 0.04, 0.07, 11.24)
  for (const lz of [-3.6, -1.2, 1.2, 3.6]) {
    kit.box(s.steel, -11.45, 3.86, lz, 2.20, 0.04, 0.21)
    kit.box(s.light, -11.45, 3.845, lz, 2.10, 0.025, 0.13)
  }
  for (const sz of [-5.1, -2.02, 2.02, 5.1]) {
    kit.box(s.steel, -10.06, 2.55, sz, 0.14, 0.34, 0.22)
    kit.box(s.steel, -12.55, 3.87, sz, 0.32, 0.12, 0.22)
    kit.beam(s.steel, [-10.08, 2.55, sz], [-12.55, 3.90, sz], 0.13, 0.13)
  }
  kit.box(s.steel, -13.01, 4.42, 0, 0.12, 0.96, 4.92)
  kit.box(s.metal, -13.03, 4.91, 0, 0.16, 0.03, 4.96)
  kit.panel(signs.entryFascia, -13.08, 4.42, 0, 4.80, 0.90, -Math.PI / 2)

  kit.panel(s.glass, -10.0, 6.52, 0, 10.7, 4.25, -Math.PI / 2)
  for (const mz of [-5.35, -3.56, -1.78, 0, 1.78, 3.56, 5.35]) kit.box(s.steel, -10.0, 6.52, mz, 0.18, 4.3, 0.12)
  kit.box(s.steel, -10.0, 6.52, 0, 0.16, 0.12, 10.76)

  // Ticket gates, boarding hall and attendant booth
  for (const side of [-1, 1]) {
    kit.contactPad(-9.55, 0.005, side * 1.62, 0.34, 0.34)
    kit.rod(s.steel, [-9.55, 0, side * 1.62], [-9.55, 0.03, side * 1.62], 0.095, 10)
    kit.rod(s.metal, [-9.55, 0.03, side * 1.62], [-9.55, 0.88, side * 1.62], 0.055, 10)
    kit.rod(s.red, [-9.55, 0.72, side * 1.62], [-9.55, 0.82, side * 1.62], 0.058, 10)
    kit.contactPad(-8.25, 0.005, side * 1.68, 1.56, 0.56)
    kit.box(s.steel, -8.25, 0.02, side * 1.68, 1.36, 0.04, 0.32)
    kit.box(s.steel, -8.25, 0.48, side * 1.68, 1.28, 0.96, 0.24)
    kit.box(s.metal, -8.25, 0.98, side * 1.68, 1.32, 0.06, 0.26)
    kit.box(C.greenOk, -8.25, 0.95, side * 1.55, 1.05, 0.04, 0.03)
    kit.panel(signs.gateReader, -8.91, 0.74, side * 1.68, 0.21, 0.28, -Math.PI / 2)
    kit.panel(s.glass, -7.85, 0.56, side * 1.53, 0.62, 0.74, side > 0 ? Math.PI : 0)
    kit.panel(s.glass, -8.25, 0.56, side * 3.1, 2.5, 0.92, -Math.PI / 2)
    kit.rod(s.metal, [-8.25, 1.04, side * 1.82], [-8.25, 1.04, side * 4.42], 0.024, 8)
    for (const gz of [1.85, 3.15, 4.4]) {
      kit.rod(s.steel, [-8.25, 0, side * gz], [-8.25, 0.035, side * gz], 0.055, 8)
      kit.rod(s.metal, [-8.25, 0, side * gz], [-8.25, 1.04, side * gz], 0.022, 8)
    }
  }
  kit.box(s.steel, -8.1, 3.14, 0, 0.08, 0.52, 2.66)
  kit.panel(signs.gateHeader, -8.15, 3.14, 0, 2.58, 0.48, -Math.PI / 2)
  kit.panel(signs.exit, -8.05, 3.14, 0, 2.58, 0.48, Math.PI / 2)
  for (const rz of [-1.05, 1.05]) kit.rod(s.steel, [-8.1, 3.40, rz], [-8.1, 8.55, rz], 0.018, 6)

  kit.contactPad(-8.35, 0.005, 3.35, 2.86, 0.96)
  kit.box(s.timber, -8.35, 0.52, 3.35, 2.6, 1.04, 0.68)
  kit.box(s.concrete, -8.35, 1.06, 3.35, 2.68, 0.06, 0.76)
  kit.box(s.timberDark, -8.4, 2.1, 4.35, 2.7, 2.6, 0.14)
  kit.box(s.light, -8.4, 3.35, 3.4, 2.2, 0.06, 0.24)
  addBench(kit, s, -5.0, 0, -3.95, 2.6, 0); addBench(kit, s, -8.8, 0, -3.95, 1.8, 0)
  kit.box(s.red, -6.12, 1.38, 4.36, 0.22, 0.34, 0.10); kit.box(s.metal, -6.12, 1.44, 4.30, 0.12, 0.12, 0.04)

  for (const side of [-1, 1]) {
    kit.box(s.concrete, -6.08, 0.42, side * 4.55, 7.65, 0.84, 0.34)
    kit.box(s.timber, -6.08, 0.88, side * 4.55, 7.68, 0.09, 0.40)
    kit.contactStrip(-6.08, 0.005, side * 4.18, 0.42, 7.6, side > 0 ? Math.PI / 2 : -Math.PI / 2)
    kit.panel(s.glass, -6.08, 4.72, side * 4.55, 7.6, 7.6, side > 0 ? Math.PI : 0)
    for (const gx of [-9.88, -8.0, -6.12, -4.24, -2.26]) kit.box(s.steel, gx, 4.72, side * 4.55, 0.16, 7.65, 0.18)
    for (const gy of [3.5, 6.1, 8.5]) kit.box(s.steel, -6.08, gy, side * 4.55, 7.66, 0.12, 0.14)
  }
  kit.box(s.concrete, -3.88, 0.56, 5.95, 3.05, 1.12, 2.55)
  kit.box(s.steel, -3.88, 1.14, 5.95, 3.12, 0.05, 2.62)
  kit.box(s.steel, -3.88, 2.98, 5.95, 3.18, 0.24, 2.7)
  kit.panel(s.glass, -2.35, 2.0, 5.95, 2.5, 1.75, Math.PI / 2)
  kit.panel(s.glass, -3.88, 2.0, 7.22, 3.0, 1.75, 0)
  kit.box(C.darkMat, -3.2, 1.05, 5.85, 1.1, 0.25, 1.8)
  kit.box(C.greenOk, -2.75, 1.22, 5.45, 0.12, 0.08, 0.12)
  kit.box(s.red, -2.75, 1.22, 5.75, 0.12, 0.08, 0.12)
  kit.box(s.light, -3.88, 2.82, 5.95, 1.6, 0.06, 0.45)

  // Open-channel roof wings
  kit.box(s.slate, -6.71, 9.22, 2.15, 8.98, 0.24, 10.95, 0, 0, -0.07)
  kit.box(s.timber, -6.71, 9.04, 2.15, 8.80, 0.12, 10.75, 0, 0, -0.07)
  kit.box(s.steel, -2.22, 8.90, 2.15, 0.16, 0.56, 11.0)
  kit.box(s.steel, -11.2, 9.52, 2.15, 0.18, 0.52, 11.0)
  kit.rod(s.steel, [-10.9, 9.76, -3.2], [-10.9, 9.76, 7.5], 0.028, 6)
  for (let rz = -3.0; rz <= 7.4; rz += 2.6) kit.beam(s.timber, [-11.0, 9.26, rz], [-2.26, 8.64, rz], 0.24, 0.48)
  for (const lz of [-1.7, 0.9, 3.5]) {
    kit.box(s.steel, -5.6, 8.58, lz, 4.4, 0.10, 0.22); kit.box(s.light, -5.6, 8.51, lz, 4.2, 0.04, 0.14)
  }
  for (const cz of [-4.55, 4.55, 7.2]) {
    kit.box(s.steel, -9.9, 0.03, cz, 0.44, 0.06, 0.44)
    kit.box(s.steel, -6.12, 0.03, cz, 0.44, 0.06, 0.44)
    kit.box(s.steel, -9.9, 4.5, cz, 0.28, 9.0, 0.28)
    kit.box(s.steel, -6.12, 4.5, cz, 0.28, 9.0, 0.28)
    kit.beam(s.steel, [-6.12, 6.85, cz], [-2.28, 8.66, cz], 0.14, 0.16)
  }

  kit.box(s.slate, 5.4, 9.18, 2.15, 6.36, 0.24, 10.95)
  kit.box(s.timber, 5.4, 9.00, 2.15, 6.18, 0.12, 10.75)
  for (const ex of [2.24, 8.56]) kit.box(s.steel, ex, 9.08, 2.15, 0.16, 0.56, 11.0)
  for (let rz = -3.0; rz <= 7.4; rz += 2.6) {
    kit.beam(s.timber, [2.30, 8.82, rz], [8.50, 8.82, rz], 0.24, 0.44)
    if (rz < 6.0) {
      kit.box(s.steel, 3.25, 4.45, rz, 0.28, 8.9, 0.28); kit.box(s.steel, 7.55, 4.45, rz, 0.28, 8.9, 0.28)
      kit.beam(s.steel, [3.25, 6.8, rz], [7.55, 8.65, rz], 0.12, 0.12)
      kit.beam(s.steel, [7.55, 6.8, rz], [3.25, 8.65, rz], 0.12, 0.12)
    }
  }
  for (const lz of [-1.2, 2.4, 5.6]) kit.box(s.light, 5.4, 8.62, lz, 0.22, 0.06, 2.2)

  kit.box(s.slate, 14.36, 9.12, 1.75, 2.64, 0.24, 10.15, 0, 0, 0.06)
  kit.box(s.timber, 14.36, 8.96, 1.75, 2.50, 0.10, 9.95, 0, 0, 0.06)
  kit.box(s.steel, 13.04, 9.0, 1.75, 0.16, 0.52, 10.2)
  for (let rz = -3.0; rz <= 6.4; rz += 2.35) {
    kit.box(s.steel, 14.65, 4.45, rz, 0.28, 8.9, 0.28)
    kit.beam(s.steel, [14.65, 7.1, rz], [13.12, 8.85, rz], 0.14, 0.14)
  }
  for (let sz = -3.2; sz <= 6.5; sz += 0.58) kit.box(s.timber, 15.22, 4.45, sz, 8.8, 0.12, 0.18, 0, 0, Math.PI / 2)

  // Rear drive hall, dock back wall detailing, end buffers and bullwheel machinery
  kit.box(s.slate, 2.2, 9.48, -7.12, 26.8, 0.30, 7.50)
  kit.box(s.timber, 2.2, 9.26, -7.12, 26.4, 0.14, 7.30)
  for (const tz of [-3.48, -6.8, -10.3]) kit.beam(s.steel, [-11.0, 8.95, tz], [15.4, 8.95, tz], 0.36, 0.52)
  kit.box(s.concrete, 2.2, 1.4, -10.35, 25.8, 2.8, 0.44)
  kit.box(s.timber, 2.2, 4.65, -10.35, 25.8, 3.7, 0.36)
  kit.panel(s.glass, 2.2, 7.68, -10.35, 25.2, 2.35, 0)
  for (let mx = -10.0; mx <= 15.2; mx += 3.15) kit.box(s.steel, mx, 4.5, -10.35, 0.24, 9.0, 0.28)
  for (const sx of [-10.0, 15.2]) {
    kit.box(s.concrete, sx, 1.4, -7.45, 0.42, 2.8, 5.8)
    kit.box(s.timberDark, sx, 5.75, -7.45, 0.34, 5.9, 5.8)
  }
  kit.box(s.steel, -10.22, 2.83, -7.45, 0.14, 0.08, 5.92)
  kit.box(s.steel, -10.22, 8.66, -7.45, 0.14, 0.10, 5.92)
  for (const fy of [0.95, 1.90]) kit.box(s.steel, -10.215, fy, -7.45, 0.016, 0.018, 5.72)
  for (const fz of [-6.4, -8.5]) kit.box(s.steel, -10.215, 1.40, fz, 0.016, 2.74, 0.018)

  // Rear dock wall stripe (clamped strictly inside x >= -9.75 so it never pokes through west flank), signs & louvers
  kit.box(s.red, 2.6, 2.86, -10.11, 24.4, 0.14, 0.08)
  for (const ry of [0.95, 1.9]) kit.box(C.stoneDark, 2.6, ry, -10.12, 24.4, 0.05, 0.04)
  for (const bx of [0, 10.8]) {
    kit.box(s.steel, bx, 3.68, -10.13, 4.24, 0.84, 0.08)
    kit.panel(signs.dockWall, bx, 3.68, -10.08, 4.12, 0.78, 0)
  }
  for (const [x0, x1] of [[-9.4, -2.9], [2.9, 7.9], [13.5, 14.8]] as [number, number][]) {
    for (let lx = x0; lx <= x1 + 0.01; lx += 0.42) kit.box(s.steel, lx, 4.72, -10.09, 0.08, 3.4, 0.16)
  }
  for (const wx of [-6.85, -3.5, 3.5, 7.3, 13.6]) {
    kit.box(s.steel, wx, 2.38, -10.06, 0.22, 0.34, 0.14)
    kit.box(s.light, wx, 2.57, -10.06, 0.18, 0.05, 0.12)
    kit.box(s.light, wx, 2.19, -10.06, 0.18, 0.05, 0.12)
  }
  kit.box(s.red, -9.78, 2.86, -7.45, 0.08, 0.14, 5.5)
  for (let lz = -9.8; lz <= -5.0; lz += 0.46) kit.box(s.steel, -9.77, 4.72, lz, 0.16, 3.4, 0.08)
  // Continuous exterior warm-larch vertical fins across the entire west upper flank (-6.8..-10.1)
  for (let fz = -7.08; fz >= -10.12; fz -= 0.42) {
    kit.box(s.timber, -10.24, 5.75, fz, 5.76, 0.18, 0.09, 0, 0, Math.PI / 2)
  }
  for (const wz of [-6.2, -8.8]) {
    kit.box(s.steel, -9.76, 2.38, wz, 0.14, 0.34, 0.22)
    kit.box(s.light, -9.76, 2.57, wz, 0.12, 0.05, 0.18)
    kit.box(s.light, -9.76, 2.19, wz, 0.12, 0.05, 0.18)
  }

  for (const tx of [0, 10.8]) {
    kit.box(s.concrete, tx, -0.55, -4.45, 3.5, 1.4, 1.9)
    for (const dx of [-1.25, 1.25]) {
      kit.beam(s.steel, [tx + dx, 0.05, -4.8], [tx + dx, 0.65, -3.75], 0.22, 0.22)
      kit.rod(s.metal, [tx + dx, 0.38, -4.55], [tx + dx, 0.38, -3.45], 0.11, 10)
      kit.box(s.red, tx + dx, 0.38, -3.40, 0.34, 0.34, 0.10)
      kit.box(C.yellow, tx + dx, 0.38, -3.34, 0.24, 0.24, 0.04)
    }
    kit.box(s.steel, tx, 7.22, -4.5, 1.55, 0.42, 2.15)
    kit.beam(s.steel, [tx - 1.55, 4.9, -4.6], [tx - 0.75, 7.2, -4.6], 0.22, 0.22)
    kit.beam(s.steel, [tx + 1.55, 4.9, -4.6], [tx + 0.75, 7.2, -4.6], 0.22, 0.22)
    addBullwheel(kit, s, tx, 6.85, -7.2, 2.02)
    kit.box(s.steel, tx - 2.45, 2.5, -7.2, 0.32, 5.2, 0.32)
    kit.box(s.steel, tx + 2.45, 2.5, -7.2, 0.32, 5.2, 0.32)
    kit.box(s.steel, tx, 4.88, -7.2, 5.25, 0.38, 1.85)
  }

  kit.box(s.steel, 5.4, 4.88, -5.25, 19.6, 0.16, 1.15)
  kit.rod(C.yellow, [-4.3, 5.95, -4.72], [15.1, 5.95, -4.72], 0.026, 8)
  kit.rod(C.yellow, [-4.3, 5.48, -4.72], [15.1, 5.48, -4.72], 0.02, 6)
  for (let cx = -4.2; cx <= 15.1; cx += 2.4) kit.rod(C.yellow, [cx, 4.94, -4.72], [cx, 5.96, -4.72], 0.024, 6)

  const group = kit.finish()
  group.add(water)
  const hands = [0, 1, 2].map(i => {
    const hand = new Architecture()
    const length = [.19, .28, .23][i]
    hand.box(i === 2 ? s.red : s.steel, 0, (length - .05) / 2, 0, .004, length + .05, [.032, .022, .011][i])
    if (i === 2) hand.rod(s.red, [-.003, length, 0], [.003, length, 0], .028, 12)
    const mesh = hand.finish()
    mesh.position.set(-10.318 - i * .007, 3.22, -3.12)
    group.add(mesh)
    return mesh
  })
  return {
    group,
    update(stationSeconds: number, time: number) {
      for (let i = 0; i < ripples.length; i++) {
        const radius = ripples[i]
        surface.setY(i, .012 * Math.sin(radius * 39 - time * 8) / (1 + radius * 6))
      }
      surface.needsUpdate = true
      basin.computeVertexNormals()
      hands[0].rotation.x = stationSeconds * Math.PI / 21600
      hands[1].rotation.x = stationSeconds * Math.PI / 1800
      hands[2].rotation.x = stationSeconds * Math.PI / 30
    },
  }
}
