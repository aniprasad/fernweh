import * as THREE from 'three'
import { addBicycle, Architecture, bayEntrance, frame, type Surfaces, sign } from './architecture'
import { LeafBatch, leafMaterial } from './leaves'

type Vec3 = [number, number, number]

const C = {
  shutter: 0x2c4a38,
  bark: 0x3b2c20,
  yellow: 0xdfaf1d,
  stoneDark: 0x585753,
  darkMat: 0x24282d,
  greenOk: 0x2ab359,
  whiteTrim: 0xeae5da,
  wetStone: 0x474947,
} as const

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

  return {
    entryFascia, dockWall, transom, routeBoard, ticketHeader, clock, gateReader, exit,
    trailUpL: wanderweg('Männlichen', '2 h 30', false), trailUpR: wanderweg('Männlichen', '2 h 30', true),
    trailDownR: wanderweg('Lauterbrunnen', '1 h 10', true), trailDownL: wanderweg('Lauterbrunnen', '1 h 10', false),
  }
}

function fillBox(plants: LeafBatch, x: number, y: number, z: number, w: number, d: number, yaw = 0) {
  const pt = frame(x,y,z,yaw)
  const columns = Math.max(1, Math.round(w/.24)), rows = Math.max(1, Math.round(d/.28))
  for (let j=0; j<rows; j++) for (let i=0; i<columns; i++) {
    const seed = x*9.21+z*37.14+i*1.83+j*2.18
    const root = pt(w*((i+.5)/columns-.5)+.03*Math.sin(seed),0,d*((j+.5)/rows-.5)+.04*Math.cos(seed))
    const growth = .89+.14*Math.sin(7.6*seed)
    for (let n=0; n<14; n++) {
      const a = seed+n*2.4
      const reach = growth*(.09+.008*n)
      const rise = growth*(.26-.018*n+.04*Math.sin(9*a))
      plants.blade(n%4,root,a,reach,rise,.069,.081*growth,n<5 ? 0xddeecc : 0xb7c49d,2)
    }
    for (let n=0; n<4; n++) {
      const a = seed*4.83+n*1.61
      const height = growth*(.356+.067*Math.cos(2.36*a))
      plants.blade(4+n,root,a,.124+.084*Math.sin(9*a),height,.025,.092*growth,0xffe8da,2)
    }
  }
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

function addPlanter(kit: Architecture, s: Surfaces, foliage: LeafBatch, x: number, y: number, z: number, w: number, d: number, h = 0.54) {
  kit.contactPad(x, y + 0.005, z, w + 0.34, d + 0.34)
  kit.box(s.stone, x, y + h * 0.5, z, w, h, d)
  // Recessed shadow reveal directly under coping overhang
  kit.box(s.steel, x, y + h - 0.01, z, w + 0.02, 0.024, d + 0.02)
  kit.box(s.concrete, x, y + h + 0.032, z, w + 0.10, 0.064, d + 0.10)
  kit.box(C.bark, x, y + h + 0.03, z, w - 0.14, 0.08, d - 0.14)
  fillBox(foliage, x, y + h + .05, z, w - .14, d - .14)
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
  kit: Architecture, s: Surfaces, foliage: LeafBatch, cx: number, baseY: number, cz: number,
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
      const door = frame(...pt(lx,0,-d*.5),yaw)
      kit.box(s.timberDark,...door(0,1.15,-.06),1.38,2.3,.15,0,yaw)
      kit.box(s.timber,...door(0,1.12,-.146),1.12,2.14,.046,0,yaw)
      kit.box(s.stone,...door(0,.08,-.32),1.65,.16,.58,0,yaw)
      kit.panel(s.chaletWindow,...door(0,1.55,-.174),.92,.93,yaw+Math.PI)
      kit.panel(s.glass,...door(0,1.55,-.182),.92,.93,yaw+Math.PI)
      for (const x of [-.468,0,.468]) kit.box(s.timberDark,...door(x,1.55,-.19),.043,.97,.031,0,yaw)
      for (const y of [1.08,1.55,2.02]) kit.box(s.timberDark,...door(0,y,-.19),.98,.04,.033,0,yaw)
      for (const x of [-.25,.25]) kit.box(s.timberDark,...door(x,.58,-.18),.412,.68,.037,0,yaw)
      kit.rod(s.bronze,door(-.48,.87,-.202),door(-.48,1.17,-.202),.028,10)
      kit.box(s.bronze,...door(-.414,1.014,-.25),.17,.024,.044,0,yaw)
      kit.box(s.steel,...door(0,.184,-.172),1.13,.062,.06,0,yaw)
      kit.contactStrip(...door(0,.17,-.23),.19,1.27,yaw-Math.PI/2)
    } else addWin(lx, 1.52, -d * 0.5 - 0.02, Math.PI, 1.25, 1.35)
    addWin(lx, 1.52, d * .5 + .02, 0, 1.15, 1.35)
    for (let f = 0; f < floors; f++) {
      const ly = groundH + f * 2.65 + 1.38
      addWin(lx, ly, -d * .5 - .10, Math.PI, 1.12, 1.32)
      addWin(lx, ly, d * .5 + .10, 0, 1.12, 1.32)
    }
  }
  for (let f = 0; f < floors; f++) for (const oz of [-0.18, 0.18]) {
    addWin(-w * 0.5 - 0.10, groundH + f * 2.65 + 1.38, oz * d, -Math.PI / 2, 1.05, 1.26)
    addWin(w * 0.5 + 0.10, groundH + f * 2.65 + 1.38, oz * d, Math.PI / 2, 1.05, 1.26)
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
      fillBox(foliage, ...pt(fx, by + 1.00, bz - 0.76), 1.34, 0.22, yaw)
    }
    for (const side of [-1,1]) {
      const x = side*(w*.5-.18)
      kit.rod(s.metal,pt(x,0,-d*.5-.23),pt(x,eaveY-1.34,-d*.5-.23),.063)
      kit.rod(s.metal,pt(x,eaveY-1.34,-d*.5-.23),pt(x,eaveY-.62,-halfZ-.07),.063)
      for (const y of [.51,2.41,4.9]) kit.box(s.steel,...pt(x,y,-d*.5-.16),.151,.056,.29,0,yaw)
    }
  }
}

// The two clay courts and putting lanes are visible beneath the departing
// car. Their footprints follow the village orthoimage, in survey metres.
export function villageGreen() {
  const kit = new Architecture()
  const fence = 0x364339, tape = 0xd1c9b5
  const clay = sign(672,744,ctx => {
    ctx.fillStyle = '#ad6644'
    ctx.fillRect(0,0,672,744)
    let seed = 1920
    const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296
    for (let i=0; i<8800; i++) {
      ctx.fillStyle = random()<.5 ? 'rgba(255,226,186,.072)' : 'rgba(66,32,17,.062)'
      ctx.fillRect(random()*672,random()*744,4+random()*42,1+random()*4)
    }
    ctx.scale(20,20)
    for (const x of [8.4,25.2]) {
      ctx.save()
      ctx.translate(x,18.6)
      for (const z of [-12.1,12.1]) {
        const dust = ctx.createRadialGradient(0,z,.1,0,z,5.2)
        dust.addColorStop(0,'rgba(105,54,32,.41)')
        dust.addColorStop(1,'rgba(105,54,32,0)')
        ctx.fillStyle = dust
        ctx.fillRect(-5.3,z-5.3,10.6,10.6)
      }
      ctx.lineWidth=.102
      ctx.strokeStyle='#edddc8'
      ctx.strokeRect(-5.485,-11.885,10.97,23.77)
      ctx.strokeRect(-4.115,-11.885,8.23,23.77)
      ctx.strokeRect(-4.115,-6.4,8.23,12.8)
      ctx.fillStyle='#edddc8'
      ctx.fillRect(-.05,-6.4,.10,12.8)
      ctx.fillStyle='rgba(41,27,25,.29)'
      ctx.fillRect(-6.7,-.91,12.84,.89)
      ctx.restore()
    }
  },{roughness:.98,metalness:0,emissive:0})
  const net = new THREE.MeshBasicMaterial({
    color:0x242c26, transparent:true, opacity:.46, depthWrite:false, side:THREE.DoubleSide,
  })
  const yaw = .616, court = frame(-678.85,1275.91,387.28,yaw)
  kit.box(clay,...court(0,-.23,0),33.6,.46,37.2,0,yaw)
  for (const side of [-1,1]) {
    const x = side*8.4
    kit.panel(net,...court(x,.48,0),12.8,.91,yaw)
    for (const end of [-1,1]) {
      const pole = x+6.4*end
      kit.rod(fence,court(pole,0,0),court(pole,1.13,0),.06)
      kit.beam(tape,court(x,.92,0),court(pole,1.07,0),.055,.086)
    }
    for (let i=-7;i<=7;i++) {
      kit.rod(fence,court(16.7*side,-.38,i*2.64),court(16.7*side,2.61,i*2.64),.047,6)
      kit.rod(fence,court(i*2.38,-.38,18.5*side),court(i*2.38,2.61,18.5*side),.047,6)
    }
    kit.beam(fence,court(16.7*side,2.58,-18.5),court(16.7*side,2.58,18.5),.063)
    kit.beam(fence,court(-16.7,2.58,18.5*side),court(16.7,2.58,18.5*side),.063)
    kit.panel(net,...court(0,1.34,18.5*side),33.5,2.49,yaw)
    kit.panel(net,...court(16.7*side,1.34,0),37,2.49,yaw+Math.PI/2)
  }

  const lanes = [
    [-721,264,-716,258,1281.84],[-728,270,-724,272,1282.2],[-729,274,-728,282,1282.28],
    [-730,288,-721,286,1282.56],[-727,293,-718,290,1282.52],[-726,298,-718,299,1282.22],
    [-723,304,-719,302,1281.92],[-718,274,-717,282,1282.62],[-711,274,-710,281,1282.52],
    [-708,276,-706,286,1282.42],[-712,288,-709,296,1282.25],[-707,288,-705,296,1282.32],
  ]
  for (const [i,[x,z,ex,ez,y]] of lanes.entries()) {
    const length = Math.hypot(ex-x,ez-z), angle = Math.atan2(ex-x,ez-z)
    const pt = frame(x,y,z,angle)
    kit.box(0x918b76,...pt(0,-.17,length/2),1.32,.39,length,0,angle)
    kit.box(0x486e59,...pt(0,.026,length/2),1.12,.044,length,0,angle)
    kit.rod(0x918b76,pt(0,-.36,length),pt(0,.04,length),1.06,12)
    kit.rod(0x486e59,pt(0,.04,length),pt(0,.063,length),.93,12)
    kit.rod(0x373c33,pt(0,.063,length),pt(0,.074,length),.102)
    kit.box(i%2 ? 0x853a2c : 0xd0c6ab,...pt(.15,.174,length*.45),.57,.25,.34,0,.49+angle)
    kit.rod(fence,pt(-.74,-.36,.06),pt(-.74,.72,.06),.039,6)
    kit.box(0xa33024,...pt(-.74,.72,.06),.27,.25,.054,0,angle)
  }
  const verge = [
    [-684.6,1279.69,277.3],[-683,1279.35,280],[-681.9,1279.17,282.5],[-680.4,1278.89,286.6],
    [-677.9,1278.7,291],[-675.8,1278.6,295],[-673.9,1278.52,298.3],[-671.2,1278.3,303],
    [-668.5,1278.3,307],[-666.8,1278.3,309],
  ]
  for (const [i,[x,y,z]] of verge.entries()) {
    kit.rod(0x72563a,[x,y-.22,z],[x,y+1.09,z],.066,6)
    if (!i) continue
    const [u,v,w] = verge[i-1]
    for (const h of [.45,.96]) kit.beam(0x826647,[x,y+h,z],[u,v+h,w],.068,.107)
  }
  const fields = kit.finish()
  fields.name = 'Wengen sports ground'
  return fields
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

function entryCanopy(kit: Architecture, s: Surfaces, fascia: THREE.Material) {
  // A rooflight between the eave and the facade lets the morning sun
  // through the rafters onto the ticket windows and the gates.
  for (const [x,w] of [[-13.18,.6],[-10.5,1.08]]) {
    kit.box(s.steel,x,4.14,0,w,.44,11.24)
    kit.box(s.metal,x,4.37,0,w+.04,.04,11.28)
    kit.box(s.timber,x,3.89,0,w,.1,11.04)
  }
  kit.box(s.glass,-11.96,4.27,0,1.88,.025,11.08)
  for (let i=-8; i<=8; i++) {
    const z = i*.66
    kit.box(s.timber,-11.74,3.84,z,3.44,.26,.126)
    kit.box(s.steel,-11.96,4.12,z,1.86,.326,.072)
    if (Math.abs(i)%4===2) kit.box(s.light,-11.77,3.706,z,2.82,.026,.064)
  }
  for (const side of [-1,1]) {
    for (const z of [1.98*side,5.28*side]) {
      kit.box(s.steel,-10.21,2.74,z,.32,.46,.26)
      kit.beam(s.timber,[-10.26,2.67,z],[-13.22,3.76,z],.2,.24)
      kit.box(s.steel,-13.15,3.77,z,.42,.22,.235)
    }
    const z = side*1.98
    kit.box(s.timber,-8.86,3.69,z,2.54,.32,.25)
    kit.box(s.timber,-7.72,1.84,z,3.68,.22,.25,0,0,Math.PI/2)
    kit.box(s.steel,-7.72,.13,z,.26,.26,.29)
    kit.contactPad(-7.72,.005,z,.76,.7)
    kit.beam(s.timber,[-7.72,2.72,z],[-7.72,3.62,side*1.07],.18,.22)
  }
  kit.box(s.timber,-7.72,3.72,0,.28,.34,4.24)
  kit.box(s.red,-13.495,3.97,0,.04,.085,11.24)
  kit.box(s.steel,-13.49,4.46,0,.13,1.08,5.65)
  kit.box(s.metal,-13.5,5.01,0,.19,.04,5.72)
  kit.panel(fascia,-13.565,4.46,0,5.54,1.04,-Math.PI/2)
}

function ticketOffice(kit: Architecture, s: Surfaces) {
  // A single counter wraps from the square to the platform. Keep both
  // returns glazed so the clerk is visible from the car at departure.
  kit.contactPad(-8.66,.006,3.27,3.55,2.64)
  kit.contactStrip(-8.58,.005,1.92,.42,2.92,Math.PI/2)
  kit.contactStrip(-6.9,.005,3.27,.46,2.32)
  kit.box(s.timberDark,-10.23,.52,3.24,.18,1.04,2.12)
  kit.box(s.timber,-8.59,.52,2.22,2.84,1.04,.19)
  kit.box(s.timber,-7.22,.52,3.27,.18,1.04,2.28)
  kit.box(s.stone,-10.13,1.04,3.24,.72,.09,2.26)
  kit.box(s.stone,-8.44,1.04,2.3,2.66,.09,.48)
  kit.box(s.stone,-7.35,1.04,3.45,.48,.09,1.82)
  kit.panel(s.glass,-8.57,1.82,2.23,2.84,1.48,Math.PI)
  kit.panel(s.glass,-7.2,1.82,3.27,2.12,1.48,Math.PI/2)
  for (const z of [2.22,4.32]) kit.box(s.steel,-7.21,1.8,z,.1,1.56,.1)
  kit.box(s.timberDark,-8.56,2.72,3.24,2.97,.42,2.34)
  kit.box(s.timber,-8.56,2.48,3.24,2.97,.08,2.34)
  kit.box(s.light,-8.85,2.428,3.25,1.85,.036,.16)
}

export function createWengen(s: Surfaces, boxes: THREE.Texture) {
  const kit = new Architecture()
  const signs = makeSigns()
  const breeze = { value:0 }
  const foliage = new LeafBatch(leafMaterial(boxes,breeze))

  // The graded terrain runs up to the plinths below the plaza.
  kit.box(s.paving, -22.8, -0.15, 0.1, 25.6, 0.3, 10.7)
  kit.box(s.concrete, -22.8, -3.15, 0.1, 25.6, 5.7, 10.7)
  kit.box(s.paving, -37.2, -0.48, 0.1, 3.6, 0.3, 10.7, 0, 0, 0.20)
  kit.box(s.concrete, -37.2, -3.45, 0.1, 3.6, 5.6, 10.7)
  kit.box(C.darkMat, -10.68, 0.0012, 0, 0.14, 0.0024, 9.6)
  for (let dz = -4.65; dz <= 4.66; dz += 0.24) kit.box(s.metal, -10.68, 0.0028, dz, 0.12, 0.0024, 0.08)
  kit.box(s.metal, -10.0, 0.0025, 0, 1.24, 0.005, 3.30)
  kit.box(C.darkMat, -10.0, 0.004, 0, 1.14, 0.006, 3.20)
  for (let mx = -10.48; mx <= -9.52; mx += 0.12) kit.box(s.metal, mx, 0.0075, 0, 0.028, 0.003, 3.12)

  kit.box(s.paving, -13.85, -0.15, 8.2, 7.6, 0.3, 6.2)
  kit.box(s.concrete, -13.85, -3.15, 8.2, 7.6, 5.7, 6.2)

  kit.box(s.stone, -24.5, -1.65, -5.55, 28.4, 3.3, 0.85)

  // Village chalets and street furniture
  addChalet(kit, s, foliage, -22.6, 0, 10.0, 10.6, 7.2, 2, 0, true)
  addChalet(kit, s, foliage, -33.4, 0, 9.9, 8.6, 6.8, 2, 0.06, true)
  addChalet(kit, s, foliage, -24.2, -5.8, -15.4, 9.6, 6.8, 1, -0.07, false)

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
  for (const px of [-25.6, -19.6, -13.6]) addPlanter(kit, s, foliage, px, 0, -5.32, 2.2, 0.54)
  for (const bx of [-22.6, -16.6]) addBench(kit, s, bx, 0, -5.22, 2.1, 0)

  // South parapet and summer bike parking.
  kit.box(s.stone, -27.2, 0.22, 5.45, 19.6, 0.44, 0.36)
  kit.box(s.steel, -27.2, 0.43, 5.45, 19.6, 0.02, 0.38)
  kit.box(s.concrete, -27.2, 0.46, 5.45, 19.6, 0.06, 0.44)
  kit.contactStrip(-27.2, 0.005, 5.05, 0.46, 19.4, Math.PI / 2)
  addPlanter(kit, s, foliage, -24.8, 0, 5.38, 2.6, 0.56, 0.52)
  addPlanter(kit, s, foliage, -30.5, 0, 5.38, 2.2, 0.56, 0.52)
  for (const x of [-21.8,-19.6]) {
    kit.rod(s.metal,[x-.51,0,5.21],[x-.51,.87,5.21],.035)
    kit.rod(s.metal,[x+.51,0,5.21],[x+.51,.87,5.21],.035)
    kit.rod(s.metal,[x-.54,.87,5.21],[x+.54,.87,5.21],.035)
  }
  addBicycle(kit,-21.95,0,5.02,-.105,0x903324)
  addBicycle(kit,-19.6,0,5.08,3.03,0x37626d)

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
    addPlanter(kit, s, foliage, -28.35, 0, z, 1.1, 2.25, .65)
  }
  for (const lx of [-31.0, -23.0, -15.2]) addLantern(kit, s, lx, 0.65, -5.58, 2.95)
  addLantern(kit, s, -28.0, 0.49, 5.45, 3.11); addLantern(kit, s, -17.4, 0, 5.45, 3.6)

  // Station substructure, track pits and boarding platform
  kit.box(s.paving, -5.98, -0.15, -0.5, 8.04, 0.3, 8.2)
  kit.box(s.concrete, -5.98, -3.15, -0.5, 8.04, 5.7, 8.2)
  kit.box(s.paving, -6.07, -0.15, 5.5, 7.86, 0.3, 3.8)
  kit.box(s.concrete, -6.07, -3.15, 5.5, 7.86, 5.7, 3.8)
  kit.box(s.concrete, -6.08, -3, -7.5, 8.24, 6, 5.8)
  kit.box(s.concrete, 6.72, -3, -6.875, 17.36, 6, 7.05)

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
    for (const mz of [2.08, 4.28, 5.38]) kit.box(s.steel, -10.0, 2.28, side * mz, 0.14, 3.24, 0.09)
    kit.box(s.steel, -10.0, 1.06, side * 3.72, 0.12, 0.05, 3.32)
    kit.box(s.steel, -10.0, 2.48, side * 3.72, 0.14, 0.08, 3.32)
    kit.box(s.steel, -10.0, 3.86, side * 3.72, 0.18, 0.12, 3.36)
    // Dark smoked-larch recessed wall behind warm honey-larch vertical architectural fins
    kit.box(s.timberDark, -10.0, 4.35, side * 6.08, 8.7, 0.42, 1.38, 0, 0, Math.PI / 2)
    kit.box(s.steel, -10.22, 0.06, side * 6.08, 0.16, 0.12, 1.42)
    kit.box(s.steel, -10.22, 8.66, side * 6.08, 0.16, 0.10, 1.42)
    for (let fz = 5.45; fz <= 6.72; fz += 0.42) kit.box(s.timber, -10.28, 4.35, side * fz, 8.58, 0.20, 0.09, 0, 0, Math.PI / 2)
  }
  kit.box(s.timber, -10.05, 3.72, 0, 0.56, 0.36, 4.14)
  kit.box(s.steel, -10.05, 3.28, 0, 0.4, 0.56, 2.66)
  kit.panel(signs.transom, -10.26, 3.28, 0, 2.58, 0.50, -Math.PI / 2)
  kit.panel(signs.exit, -9.84, 3.28, 0, 2.58, 0.48, Math.PI / 2)
  ticketOffice(kit, s)
  kit.box(s.steel, -10.16, 2.66, 3.32, 0.07, 0.48, 1.92)
  kit.panel(signs.ticketHeader, -10.21, 2.66, 3.32, 1.84, 0.44, -Math.PI / 2)
  kit.box(s.timber, -10.01, 2.26, -3.28, .22, 3.18, 1.58)
  for (const z of [-4.06, -2.5]) kit.box(s.steel, -10.01, 2.26, z, .26, 3.2, .06)
  kit.box(s.steel, -10.16, 1.62, -3.28, 0.08, 1.56, 1.24)
  kit.panel(signs.routeBoard, -10.22, 1.62, -3.28, 1.18, 1.48, -Math.PI / 2)
  // Swiss SBB-style station clock (exact coordinates for animated hands)
  kit.rod(s.steel, [-10.06, 3.22, -3.12], [-10.29, 3.22, -3.12], 0.415, 24)
  kit.rod(s.metal, [-10.27, 3.22, -3.12], [-10.305, 3.22, -3.12], 0.398, 24)
  kit.panel(signs.clock, -10.31, 3.22, -3.12, 0.78, 0.78, -Math.PI / 2)

  entryCanopy(kit, s, signs.entryFascia)

  kit.panel(s.glass, -10.0, 6.52, 0, 10.7, 4.25, -Math.PI / 2)
  for (const mz of [-5.35, -3.56, -1.78, 0, 1.78, 3.56, 5.35]) kit.box(s.steel, -10.0, 6.52, mz, 0.18, 4.3, 0.12)
  kit.box(s.steel, -10.0, 6.52, 0, 0.16, 0.12, 10.76)
  for (const side of [-1,1]) {
    kit.box(s.timber,-10.15,6.55,side*5.35,4.4,.34,.24,0,0,Math.PI/2)
    kit.beam(s.timber,[-10.14,4.52,side*5.33],[-10.14,8.63,side*1.78],.24,.29)
    kit.box(s.timber,-10.16,8.69,side*2.7,.32,.27,5.46)
  }

  // Ticket gates and boarding hall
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
  }
  kit.panel(s.glass,-7.72,.56,-3.2,2.2,.92,-Math.PI/2)
  kit.rod(s.metal,[-7.72,1.04,-2.08],[-7.72,1.04,-4.32],.024)
  for (const z of [-3.2,-4.32]) {
    kit.rod(s.steel,[-7.72,0,z],[-7.72,.035,z],.055)
    kit.rod(s.metal,[-7.72,0,z],[-7.72,1.04,z],.022)
  }
  addBench(kit, s, -5.0, 0, -3.95, 2.6, 0); addBench(kit, s, -8.8, 0, -3.95, 1.8, 0)
  kit.box(s.red, -6.12, 1.38, 4.36, 0.22, 0.34, 0.10); kit.box(s.metal, -6.12, 1.44, 4.30, 0.12, 0.12, 0.04)

  for (const side of [-1, 1]) {
    kit.box(s.concrete, -6.08, 0.42, side * 4.55, 7.65, 0.84, 0.34)
    kit.box(s.timber, -6.08, 0.88, side * 4.55, 7.68, 0.09, 0.40)
    kit.contactStrip(-6.08, 0.005, side * 4.18, 0.42, 7.6, side > 0 ? Math.PI / 2 : -Math.PI / 2)
    kit.panel(s.glass, -6.08, 4.72, side * 4.55, 7.6, 7.6, side > 0 ? Math.PI : 0)
    for (const gx of [-9.88, -8.0, -6.12, -4.24, -2.26]) kit.box(s.steel, gx, 4.72, side * 4.55, 0.16, 7.65, 0.18)
    for (const gy of [3.5, 6.1, 8.5]) kit.box(s.steel, -6.08, gy, side * 4.55, 7.66, 0.12, 0.14)
    const z = side*4.34
    kit.box(s.timber,-6.08,3.42,z,7.66,.36,.38)
    kit.box(s.light,-5.06,3.224,z,4.82,.036,.069)
    for (const x of [-9.78,-6.12,-2.39]) {
      kit.box(s.timber,x,2.13,z,2.58,.21,.19,0,0,Math.PI/2)
      kit.beam(s.timber,[x,3.47,z],[x,6.14,side*2.96],.22,.29)
      kit.beam(s.timber,[x,6.14,side*2.96],[x,8.79,side*2.96],.22,.26)
    }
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
  // Close the uphill end of the waiting room above the control booth.
  kit.panel(s.glass,-6.09,5.83,7.2,7.56,5.42)
  kit.panel(s.glass,-7.72,1.74,7.2,4.26,2.78)
  kit.box(s.stone,-7.72,.18,7.18,4.3,.36,.25)
  for (const h of [3.14,5.83,8.58]) kit.box(s.timber,-6.08,h,7.26,7.7,.27,.31)
  kit.box(s.steel,-8,4.29,7.2,.19,8.58,.2)
  for (const x of [-4.24,-2.36]) kit.box(s.steel,x,5.84,7.2,.19,5.48,.2)
  for (const side of [-1,1]) {
    kit.beam(s.timber,[-6.12,3.17,7.29],[-6.12+side*3.7,8.56,7.29],.24,.29)
  }

  kit.box(s.slate, 5.4, 9.18, 2.15, 6.36, 0.24, 10.95)
  kit.box(s.timber, 5.4, 9.00, 2.15, 6.18, 0.12, 10.75)
  for (const ex of [2.24, 8.56]) kit.box(s.steel, ex, 9.08, 2.15, 0.16, 0.56, 11.0)
  for (const x of [3.25,7.55]) kit.box(s.timber,x,8.54,2.1,.38,.39,10.4)
  // The lengthwise girders span the open sightline through the cabin.
  for (let rz = -3.0; rz <= 7.4; rz += 2.6) {
    kit.beam(s.timber, [2.30, 8.82, rz], [8.50, 8.82, rz], 0.24, 0.44)
    if (rz < 6.0 && Math.abs(rz) > .5) {
      kit.box(s.steel, 3.25, 4.45, rz, 0.28, 8.9, 0.28); kit.box(s.steel, 7.55, 4.45, rz, 0.28, 8.9, 0.28)
      kit.beam(s.steel, [3.25, 6.8, rz], [7.55, 8.65, rz], 0.12, 0.12)
      kit.beam(s.steel, [7.55, 6.8, rz], [3.25, 8.65, rz], 0.12, 0.12)
    }
  }
  for (const lz of [-1.2, 2.4, 5.6]) kit.box(s.light, 5.4, 8.62, lz, 0.22, 0.06, 2.2)
  bayEntrance(kit,s,signs.dockWall,7.18,8.57)
  for (const x of [-10.8,-2.48,2.54,8.23,13.38,15.15]) {
    kit.box(s.metal,x,9.48,2.08,.084,.081,10.72)
    for (let z=-3.04;z<7.4;z+=1.47) kit.box(s.steel,x,9.27,z,.074,.47,.082)
  }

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
  kit.box(s.concrete, 2.2, .48, -10.35, 25.8, .96, .44)
  kit.box(s.timber, 2.2, 2.66, -10.35, 25.8, .28, .44)
  kit.panel(s.glass, 2.2, 1.74, -10.35, 25.2, 1.58)
  for (let x=-8.42; x<15; x+=3.15) kit.box(s.steel,x,1.74,-10.35,.08,1.6,.18)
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
  kit.box(s.steel, 2.6, .95, -10.12, 24.4, .08, .15)
  for (const bx of [0, 10.8]) {
    kit.box(s.steel, bx, 3.68, -10.13, 4.24, 0.84, 0.08)
    kit.panel(signs.dockWall, bx, 3.68, -10.08, 4.12, 0.78, 0)
  }
  for (const [x0, x1] of [[-9.4, -2.9], [2.9, 7.9], [13.5, 14.8]] as [number, number][]) {
    for (let lx = x0; lx <= x1 + 0.01; lx += 0.42) kit.box(s.steel, lx, 4.72, -10.09, 0.08, 3.4, 0.16)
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
  group.add(water,foliage.finish())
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
      breeze.value = time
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
