import * as THREE from 'three'
import { addBicycle, Architecture, bayEntrance, decking, frame, loadSurfaces, sign, wornPaving, type Surfaces } from './architecture'
import { routes } from './journey'
import { halos, type Lamp } from './lamps'
import { avenueLight } from './traffic'

type Vec3 = [number, number, number]
type Finish = THREE.Material | number

const TAU = Math.PI * 2
const FONT = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif'

const C = {
  charcoal: 0x20252b,
  curbDark: 0x3b4046,
  safetyYellow: 0xe2b11e,
  soil: 0x2f2923,
  amber: 0xe39b24,
  cladSilver: 0x9aa3ab,
  whiteTrim: 0xeceae2,
} as const

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makePalette(s: Surfaces) {
  // NYC glazed ceramic subway-tile wall (running bond off-white with fine grout lines)
  const tileWall = sign(256, 256, ctx => {
    const rnd = seeded(957)
    ctx.fillStyle = '#aba79e'
    ctx.fillRect(0, 0, 256, 256)
    const rows = 8, cols = 4, rh = 256 / rows, cw = 256 / cols
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (cw * 0.5)
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + shift, y = r * rh
        const tone = 224 + Math.floor((rnd() - 0.5) * 14)
        ctx.fillStyle = `rgb(${tone},${tone - 2},${tone - 7})`
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4)
        ctx.fillStyle = 'rgba(255,255,255,0.16)'
        ctx.fillRect(x + 2, y + 2, cw - 4, 2)
        ctx.fillStyle = 'rgba(40,44,48,0.08)'
        ctx.fillRect(x + 2, y + rh - 4, cw - 4, 2)
      }
    }
  }, { roughness: 0.30, metalness: 0.06, emissive: 0.0, castShadow: true })
  if (tileWall.map) {
    tileWall.map.wrapS = tileWall.map.wrapT = THREE.RepeatWrapping
    tileWall.map.repeat.set(2, 2)
    tileWall.bumpMap = tileWall.map
    tileWall.bumpScale = 0.008
  }

  return {
    s,
    tileWall,
    signalGreen: new THREE.MeshStandardMaterial({
      color: 0x22b85c, emissive: new THREE.Color(0x1fd168), emissiveIntensity: 0.85, roughness: 0.24, metalness: 0.08,
    }),
  }
}

type Palette = ReturnType<typeof makePalette> & { lamps: Lamp[] }

function drawTramIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, sz: number) {
  ctx.save()
  ctx.strokeStyle = '#f4f3ee'
  ctx.fillStyle = '#f4f3ee'
  ctx.lineWidth = Math.max(2.5, sz * 0.075)
  ctx.lineCap = 'round'
  // Track cable + vertical hanger
  ctx.beginPath()
  ctx.moveTo(cx - sz * 0.48, cy - sz * 0.42)
  ctx.lineTo(cx + sz * 0.48, cy - sz * 0.30)
  ctx.moveTo(cx, cy - sz * 0.36)
  ctx.lineTo(cx, cy - sz * 0.08)
  ctx.stroke()
  // Simple original aerial cabin silhouette
  const w = sz * 0.74, h = sz * 0.48
  ctx.beginPath()
  ctx.roundRect(cx - w / 2, cy - sz * 0.08, w, h, sz * 0.08)
  ctx.fill()
  ctx.fillStyle = '#171a1e'
  ctx.fillRect(cx - w * 0.38, cy - sz * 0.01, w * 0.22, h * 0.46)
  ctx.fillRect(cx - w * 0.11, cy - sz * 0.01, w * 0.22, h * 0.46)
  ctx.fillRect(cx + w * 0.16, cy - sz * 0.01, w * 0.22, h * 0.46)
  ctx.fillStyle = '#c62a24'
  ctx.fillRect(cx - w * 0.46, cy + h * 0.62, w * 0.92, h * 0.16)
  ctx.restore()
}

function drawArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, dir: 'down' | 'up' | 'left' | 'right', col: string) {
  ctx.save()
  ctx.translate(cx, cy)
  const rot = dir === 'down' ? 0 : dir === 'up' ? Math.PI : dir === 'left' ? Math.PI / 2 : -Math.PI / 2
  ctx.rotate(rot)
  ctx.fillStyle = col
  const sw = r * 0.44
  ctx.beginPath()
  ctx.moveTo(-sw / 2, -r)
  ctx.lineTo(sw / 2, -r)
  ctx.lineTo(sw / 2, r * 0.06)
  ctx.lineTo(r * 0.88, r * 0.06)
  ctx.lineTo(0, r)
  ctx.lineTo(-r * 0.88, r * 0.06)
  ctx.lineTo(-sw / 2, r * 0.06)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

type FarePage = 'fares' | 'single' | 'reader'

function txt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, spec: string, col: string,
  align: CanvasTextAlign = 'left') {
  ctx.fillStyle = col
  ctx.font = `${spec} ${FONT}`
  ctx.textAlign = align
  ctx.fillText(s, x, y)
}

function drawFare(ctx: CanvasRenderingContext2D, page: FarePage) {
  ctx.fillStyle = '#161b22'; ctx.fillRect(0, 0, 256, 384)
  ctx.fillStyle = '#c62a24'; ctx.fillRect(0, 0, 256, 56)
  txt(ctx, 'TRAMWAY FARE', 128, 37, '700 23px', '#f5f4ef', 'center')
  const button = (label: string, y: number, active: boolean) => {
    ctx.fillStyle = active ? '#244b3c' : '#252c35'
    ctx.fillRect(22, y - 24, 212, 48)
    ctx.strokeStyle = active ? '#28c766' : '#4a5562'; ctx.lineWidth = 2
    ctx.strokeRect(22, y - 24, 212, 48)
    txt(ctx, label, 128, y + 7, '600 19px', '#f5f4ef', 'center')
  }
  if (page === 'fares') {
    txt(ctx, 'SELECT A FARE', 128, 91, '500 15px', '#b6c2cb', 'center')
    button('SINGLE RIDE', 140, true)
    button('ROUND TRIP', 200, false)
    button('ADD VALUE', 260, false)
  } else {
    txt(ctx, 'SINGLE RIDE', 128, 108, '700 25px', '#f5f4ef', 'center')
    txt(ctx, 'To Roosevelt Island', 128, 141, '500 18px', '#b6c2cb', 'center')
    if (page === 'single') {
      button('CONTINUE', 200, true)
      button('BACK', 260, false)
    } else {
      txt(ctx, 'USE CARD READER', 128, 211, '600 20px', '#5ee39c', 'center')
      drawArrow(ctx, 128, 262, 26, 'down', '#5ee39c')
    }
  }
  txt(ctx, 'TAP AT GATE TO BOARD', 128, 356, '500 15px', '#9aa5b0', 'center')
}

function makeSigns() {
  const paintPanelBg = (ctx: CanvasRenderingContext2D, w: number, h: number, accentBottom = true) => {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#1e2228')
    g.addColorStop(1, '#14181d')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f4f3ee'
    ctx.fillRect(0, 12, w, 4)
    if (accentBottom) {
      ctx.fillStyle = '#c62a24'
      ctx.fillRect(0, h - 12, w, 12)
    }
    ctx.strokeStyle = 'rgba(235,238,242,0.16)'
    ctx.lineWidth = 2
    ctx.strokeRect(6, 6, w - 12, h - 12)
  }

  const manhattanFascia = sign(1024, 192, ctx => {
    paintPanelBg(ctx, 1024, 192, true)
    ctx.fillStyle = '#232930'; ctx.fillRect(30, 38, 102, 102)
    ctx.strokeStyle = '#c62a24'; ctx.lineWidth = 4; ctx.strokeRect(30, 38, 102, 102)
    drawTramIcon(ctx, 81, 89, 82)
    txt(ctx, 'ROOSEVELT ISLAND TRAMWAY', 156, 88, '700 40px', '#f5f4ef')
    txt(ctx, 'SECOND AVENUE  ·  E 59–60 ST  ·  TRAMWAY PLAZA', 158, 134, '500 22px', '#bcc4cc')
    ctx.fillStyle = 'rgba(244,243,238,0.22)'; ctx.fillRect(796, 40, 2, 104)
    txt(ctx, 'BOARDING', 990, 88, '700 28px', '#f5f4ef', 'right')
    txt(ctx, 'EAST RIVER', 990, 130, '500 21px', '#9ea8b2', 'right')
  }, { roughness: 0.34, metalness: 0.14, emissive: 0.24 })

  const manhattanBoardingGantry = sign(1024, 176, ctx => {
    paintPanelBg(ctx, 1024, 176, false)
    ctx.fillStyle = '#22b85c'; ctx.fillRect(0, 0, 18, 176)
    txt(ctx, 'TO ROOSEVELT ISLAND', 46, 80, '700 46px', '#f5f4ef')
    txt(ctx, 'CABIN 1  ·  BOARDING  ·  ALL PASSENGERS', 48, 128, '500 24px', '#bcc4cc')
    ctx.fillStyle = '#1f2b26'; ctx.fillRect(854, 30, 132, 116)
    drawArrow(ctx, 920, 88, 42, 'down', '#28c766')
  }, { roughness: 0.26, metalness: 0.10, emissive: 0.38 })

  const manhattanExitGantry = sign(1024, 176, ctx => {
    paintPanelBg(ctx, 1024, 176, false)
    ctx.fillStyle = '#f4f3ee'; ctx.fillRect(0, 0, 18, 176)
    txt(ctx, 'EXIT  ·  SECOND AVENUE', 46, 80, '700 46px', '#f5f4ef')
    txt(ctx, 'E 59TH ST  ·  E 60TH ST  ·  MANHATTAN', 48, 128, '500 24px', '#bcc4cc')
    drawArrow(ctx, 920, 88, 42, 'down', '#f5f4ef')
  }, { roughness: 0.26, metalness: 0.10, emissive: 0.36 })

  const manhattanDockWall = sign(1024, 192, ctx => {
    paintPanelBg(ctx, 1024, 192, true)
    drawTramIcon(ctx, 84, 96, 86)
    txt(ctx, 'MANHATTAN', 156, 104, '700 62px', '#f5f4ef')
    txt(ctx, 'SECOND AVENUE  ·  EAST 59–60 STREET', 158, 148, '500 23px', '#b8c0c8')
    txt(ctx, 'BERTH', 986, 88, '600 24px', '#9fa8b2', 'right')
    txt(ctx, 'TRAMWAY PLAZA', 986, 130, '600 24px', '#f5f4ef', 'right')
  }, { roughness: 0.32, metalness: 0.12, emissive: 0.30 })

  const routeBoard = sign(512, 640, ctx => {
    ctx.fillStyle = '#181c21'; ctx.fillRect(0, 0, 512, 640)
    ctx.fillStyle = '#f4f3ee'; ctx.fillRect(24, 24, 464, 4)
    ctx.fillStyle = '#c62a24'; ctx.fillRect(24, 108, 464, 4)
    drawTramIcon(ctx, 64, 68, 56)
    txt(ctx, 'EAST RIVER TRAMWAY', 112, 66, '700 28px', '#f5f4ef')
    txt(ctx, 'MANHATTAN  ↔  ROOSEVELT ISLAND', 112, 94, '500 17px', '#aeb7c0')

    // Elevation profile across East River & Queensboro Bridge
    ctx.fillStyle = '#222931'; ctx.fillRect(24, 128, 464, 192)
    ctx.fillStyle = '#1f4158'; ctx.fillRect(154, 286, 212, 34)
    // Stylized Queensboro Bridge trusses silhouette in background
    ctx.strokeStyle = 'rgba(180,192,204,0.34)'; ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(46, 266); ctx.lineTo(466, 266)
    ctx.moveTo(156, 294); ctx.lineTo(156, 210); ctx.lineTo(256, 250); ctx.lineTo(364, 210); ctx.lineTo(364, 294)
    ctx.stroke()
    // Tramway cable arc
    ctx.strokeStyle = '#d9322c'; ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(64, 224); ctx.quadraticCurveTo(230, 148, 444, 256)
    ctx.stroke()
    for (const [nx, ny] of [[64, 224], [444, 256]]) {
      ctx.fillStyle = '#f5f4ef'; ctx.beginPath(); ctx.arc(nx, ny, 6.5, 0, TAU); ctx.fill()
    }
    txt(ctx, '2ND AVE', 44, 206, '700 18px', '#f5f4ef')
    txt(ctx, 'EAST RIVER', 260, 309, '600 15px', '#9bc3dc', 'center')
    txt(ctx, 'ROOSEVELT', 474, 232, '700 17px', '#f5f4ef', 'right')
    txt(ctx, 'ISLAND', 474, 250, '700 17px', '#f5f4ef', 'right')

    const rows: [string, string][] = [
      ['SPAN LENGTH', '957 m  (3,140 ft)'],
      ['SUPPORT TOWERS', '3'],
      ['CROSSING TIME', '3 min'],
      ['LANDMARK', 'Queensboro Bridge'],
      ['ISLAND EXIT', 'Main Street'],
      ['MANHATTAN EXIT', '2nd Ave & E 59–60 St'],
    ]
    rows.forEach(([k, v], i) => {
      const y = 368 + i * 42
      txt(ctx, k, 32, y, '600 16px', '#98a3ad')
      txt(ctx, v, 480, y, '600 18px', '#f5f4ef', 'right')
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(32, y + 12, 448, 1.5)
    })
  }, { roughness: 0.28, metalness: 0.12, emissive: 0.28 })

  const gateReader = sign(192, 256, ctx => {
    ctx.fillStyle = '#15191e'; ctx.fillRect(0, 0, 192, 256)
    ctx.strokeStyle = '#404852'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, 176, 240)
    drawArrow(ctx, 96, 78, 36, 'down', '#28c766')
    ctx.strokeStyle = '#dce2e8'; ctx.lineWidth = 3.5
    for (const r of [14, 24, 34]) {
      ctx.beginPath(); ctx.arc(96, 154, r, -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke()
    }
    txt(ctx, 'TAP & GO', 96, 194, '700 24px', '#f5f4ef', 'center')
    txt(ctx, 'FARE GATE', 96, 224, '500 17px', '#9ca6b0', 'center')
  }, { roughness: 0.24, metalness: 0.12, emissive: 0.36 })

  const glass = { roughness: .22, metalness: .10, emissive: .42 }
  const fareHeader = sign(512,112,ctx=>{
    ctx.fillStyle = '#ac281e'; ctx.fillRect(0,0,512,112)
    drawTramIcon(ctx,55,56,65)
    txt(ctx,'Tickets',114,78,'700 64px','#faf8f2')
    txt(ctx,'TRAMWAY',488,68,'600 28px','#f2dacf','right')
  },{emissive:.16})
  const kioskScreen = sign(256,384,ctx => drawFare(ctx,'fares'),glass)
  const pages: FarePage[] = ['fares','single','reader']
  const activeScreen = sign(256,384*pages.length,ctx => {
    for (const page of pages) {
      drawFare(ctx,page)
      ctx.translate(0,384)
    }
  },glass)
  const display = activeScreen.map
  if (!display) throw new Error('Missing fare screen texture')
  display.repeat.y = 1/pages.length
  const showFare = (page: FarePage) => {
    display.offset.y = 1-(1+pages.indexOf(page))/pages.length
  }
  showFare('fares')

  const stairsSign = sign(640, 144, ctx => {
    paintPanelBg(ctx, 640, 144, false)
    txt(ctx, 'EXIT  ·  SECOND AVENUE', 32, 66, '700 34px', '#f5f4ef')
    txt(ctx, 'STAIRS TO E 59–60 ST', 34, 108, '500 22px', '#bcc4cc')
    drawArrow(ctx, 568, 72, 34, 'down', '#f5f4ef')
  }, { roughness: 0.28, metalness: 0.12, emissive: 0.34 })

  const elevatorSign = sign(640, 144, ctx => {
    paintPanelBg(ctx, 640, 144, false)
    ctx.strokeStyle = '#f5f4ef'; ctx.lineWidth = 4; ctx.strokeRect(34, 38, 68, 68)
    drawArrow(ctx, 56, 72, 16, 'up', '#f5f4ef')
    drawArrow(ctx, 80, 72, 16, 'down', '#f5f4ef')
    txt(ctx, 'ELEVATOR', 128, 68, '700 36px', '#f5f4ef')
    txt(ctx, 'STREET LEVEL  ·  2ND AVE', 130, 108, '500 22px', '#bcc4cc')
  }, { roughness: 0.28, metalness: 0.12, emissive: 0.34 })

  const clockFace = sign(256, 256, ctx => {
    ctx.clearRect(0, 0, 256, 256)
    ctx.fillStyle = '#20262d'; ctx.beginPath(); ctx.arc(128, 128, 124, 0, TAU); ctx.fill()
    ctx.strokeStyle = '#b9c2ca'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(128, 128, 118, 0, TAU); ctx.stroke()
    const dial = ctx.createRadialGradient(118, 112, 16, 128, 128, 112)
    dial.addColorStop(0, '#222830'); dial.addColorStop(1, '#14181d')
    ctx.fillStyle = dial; ctx.beginPath(); ctx.arc(128, 128, 112, 0, TAU); ctx.fill()
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0
      ctx.save(); ctx.translate(128, 128); ctx.rotate((i / 60) * TAU)
      ctx.fillStyle = major ? '#f4f3ee' : '#7f8892'
      ctx.fillRect(major ? -4 : -1.5, -104, major ? 8 : 3, major ? 22 : 9)
      ctx.restore()
    }
    ctx.fillStyle = '#f4f3ee'; ctx.beginPath(); ctx.arc(128, 128, 6, 0, TAU); ctx.fill()
  }, { roughness: 0.22, metalness: 0.18, emissive: 0.30 })

  const islandExitTransom = sign(1024, 176, ctx => {
    paintPanelBg(ctx, 1024, 176, false)
    ctx.fillStyle = '#f4f3ee'; ctx.fillRect(0, 0, 18, 176)
    txt(ctx, 'ROOSEVELT ISLAND', 46, 80, '700 48px', '#f5f4ef')
    txt(ctx, 'EXIT  ·  TRAMWAY PLAZA  ·  RIVERFRONT VIEW', 48, 128, '500 24px', '#bcc4cc')
    drawArrow(ctx, 920, 88, 42, 'down', '#f5f4ef')
  }, { roughness: 0.26, metalness: 0.10, emissive: 0.36 })

  const islandCityBoundTransom = sign(1024, 176, ctx => {
    paintPanelBg(ctx, 1024, 176, false)
    ctx.fillStyle = '#c62a24'; ctx.fillRect(0, 0, 18, 176)
    txt(ctx, 'CITY-BOUND  ·  MANHATTAN', 46, 80, '700 44px', '#f5f4ef')
    txt(ctx, 'SECOND AVENUE  ·  CABIN 1 BOARDING', 48, 128, '500 24px', '#bcc4cc')
    ctx.fillStyle = '#1f2b26'; ctx.fillRect(854, 30, 132, 116)
    drawArrow(ctx, 920, 88, 42, 'down', '#28c766')
  }, { roughness: 0.26, metalness: 0.10, emissive: 0.38 })

  const islandBrowFascia = sign(1024, 176, ctx => {
    paintPanelBg(ctx, 1024, 176, true)
    drawTramIcon(ctx, 84, 88, 82)
    txt(ctx, 'ROOSEVELT ISLAND', 154, 96, '700 54px', '#f5f4ef')
    txt(ctx, 'AERIAL TRAMWAY  ·  EAST RIVER', 156, 138, '500 22px', '#bcc4cc')
    ctx.fillStyle = 'rgba(244,243,238,0.22)'; ctx.fillRect(772, 34, 2, 104)
    txt(ctx, 'CITY-BOUND', 990, 84, '700 28px', '#f5f4ef', 'right')
    txt(ctx, 'MANHATTAN', 990, 126, '500 22px', '#9ea8b2', 'right')
  }, { roughness: 0.34, metalness: 0.14, emissive: 0.24 })

  const islandDockWall = sign(1024, 192, ctx => {
    paintPanelBg(ctx, 1024, 192, true)
    drawTramIcon(ctx, 84, 96, 86)
    txt(ctx, 'ROOSEVELT ISLAND', 156, 104, '700 56px', '#f5f4ef')
    txt(ctx, 'TRAMWAY PLAZA  ·  MAIN STREET  ·  EAST RIVER', 158, 148, '500 22px', '#b8c0c8')
  }, { roughness: 0.32, metalness: 0.12, emissive: 0.30 })

  const islandSkylinePlaque = sign(1024, 280, ctx => {
    const bg = ctx.createLinearGradient(0, 0, 0, 280)
    bg.addColorStop(0, '#20262c'); bg.addColorStop(1, '#161b20')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1024, 280)
    ctx.strokeStyle = '#c5b07c'; ctx.lineWidth = 4; ctx.strokeRect(10, 10, 1004, 260)
    ctx.strokeStyle = 'rgba(197,176,124,0.34)'; ctx.lineWidth = 1.5; ctx.strokeRect(18, 18, 988, 244)

    // Stylized East River & Midtown skyline silhouette from Roosevelt Island looking West (-Z)
    ctx.fillStyle = '#2d3740'
    const blocks: [number, number, number, number][] = [
      [42, 134, 48, 76], [96, 146, 36, 64], [148, 108, 42, 102], [206, 128, 38, 82],
      [260, 118, 44, 92], [322, 86, 34, 124], [364, 122, 48, 88], [428, 96, 52, 114],
      [492, 114, 44, 96], [552, 102, 54, 108], [620, 124, 58, 86], [692, 134, 52, 76],
      [758, 126, 60, 84], [834, 138, 56, 72], [904, 144, 72, 66],
    ]
    for (const [bx, by, bw, bh] of blocks) ctx.fillRect(bx, by, bw, bh)
    // Chrysler-style stepped spire around x=339
    ctx.beginPath(); ctx.moveTo(339, 54); ctx.lineTo(351, 86); ctx.lineTo(327, 86); ctx.closePath(); ctx.fill()
    // Queensboro Bridge double cantilever span on the south (-X = left)
    ctx.strokeStyle = '#d9c58e'; ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(34, 168); ctx.lineTo(256, 168)
    ctx.moveTo(76, 210); ctx.lineTo(76, 118); ctx.lineTo(136, 152); ctx.lineTo(196, 118); ctx.lineTo(196, 210)
    ctx.stroke()
    ctx.fillStyle = '#c5b07c'; ctx.fillRect(34, 208, 956, 2)

    const landmarks: [number, number, string][] = [
      [136, 116, 'QUEENSBORO BRIDGE'],
      [339, 56, 'MIDTOWN EAST'],
      [520, 98, 'SUTTON PLACE'],
      [718, 124, 'SECOND AVE TERMINAL'],
      [918, 136, 'UPPER EAST SIDE'],
    ]
    for (const [lx, ly, label] of landmarks) {
      ctx.strokeStyle = 'rgba(217,197,142,0.55)'; ctx.lineWidth = 1.6
      ctx.beginPath(); ctx.moveTo(lx, ly - 4); ctx.lineTo(lx, 48); ctx.stroke()
      ctx.fillStyle = '#e5d4a2'; ctx.beginPath(); ctx.arc(lx, ly, 3.5, 0, TAU); ctx.fill()
      txt(ctx, label, lx, 38, '700 18px', '#f5f2e8', 'center')
    }
    txt(ctx, 'EAST RIVER OVERLOOK  ·  ROOSEVELT ISLAND', 36, 246, '600 19px', '#b8c0c8')
    txt(ctx, 'S   ·   SW   ·   W   ·   NW', 988, 246, '600 19px', '#e5d4a2', 'right')
  }, { roughness: 0.40, metalness: 0.24, emissive: 0.18 })

  const islandPlazaBlade = sign(512, 256, ctx => {
    paintPanelBg(ctx, 512, 256, true)
    const rows: [string, 'up' | 'right' | 'left', string][] = [
      ['CITY-BOUND TRAM', 'up', '#28c766'],
      ['MAIN STREET · SUBWAY', 'right', '#f5f4ef'],
      ['RIVERFRONT PROMENADE', 'left', '#f5f4ef'],
    ]
    rows.forEach(([label, dir, col], i) => {
      const cy = 62 + i * 68
      drawArrow(ctx, 52, cy, 18, dir, col)
      txt(ctx, label, 92, cy + 9, '700 26px', '#f5f4ef')
      if (i < 2) {
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(30, cy + 34, 452, 2)
      }
    })
  }, { roughness: 0.30, metalness: 0.12, emissive: 0.30 })

  return {
    manhattanFascia,
    manhattanBoardingGantry,
    manhattanExitGantry,
    manhattanDockWall,
    routeBoard,
    gateReader,
    kioskScreen,
    fareHeader,
    activeScreen,
    showFare,
    stairsSign,
    elevatorSign,
    clockFace,
    islandExitTransom,
    islandCityBoundTransom,
    islandBrowFascia,
    islandDockWall,
    islandSkylinePlaque,
    islandPlazaBlade,
  }
}

type Signs = ReturnType<typeof makeSigns>

interface ClockRig {
  hands: THREE.Group[]
}

// The planters can be viewed directly from above: model individual curved
// leaves and flowers instead of exposing intersecting billboard edges.
class GrassSwayer {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly indices: number[] = []
  private readonly flex: number[] = []
  private readonly tint = new THREE.Color()

  addBed(cx: number, y: number, cz: number, width: number, depth: number, seed: number) {
    const rnd = seeded(seed)
    const count = Math.ceil(width*depth*(width*depth > 2 ? 22 : 66))
    const point = (x: number, h: number, z: number, paint: number) => {
      this.positions.push(x,y+h,z)
      this.tint.setHex(paint)
      this.colors.push(this.tint.r,this.tint.g,this.tint.b)
      this.flex.push(h*h)
      return this.flex.length-1
    }
    for (let i = 0; i < count; i++) {
      const x = cx + ((i+rnd())/count-.5)*width, z = cz + (rnd()-.5)*depth
      const height = .16+.28*rnd()
      for (let k=0;k<12;k++) {
        const a = k*2.39996+i, dx = Math.cos(a), dz = Math.sin(a)
        const wide = k%3 === 0
        const half = wide ? .017+.016*rnd() : .004+.006*rnd()
        const h = height*(.6+.4*rnd())*(wide ? .69 : 1)
        const reach = (.08+rnd()*.133)*(wide ? 1 : .8)
        const tint = wide ? 0x46622f : rnd()>.5 ? 0x708239 : 0x9d984b
        const start = point(x-dz*half*.5,-.01,z+dx*half*.5,0x26321d)
        point(x+dz*half*.5,-.01,z-dx*half*.5,0x26321d)
        point(x+dx*reach*.31-dz*half,h*.66,z+dz*reach*.31+dx*half,0x4e6929)
        point(x+dx*reach*.31+dz*half,h*.66,z+dz*reach*.31-dx*half,0x4b632b)
        point(x+dx*reach,h,z+dz*reach,tint)
        this.indices.push(start,start+1,start+2,start+1,start+3,start+2,start+2,start+3,start+4)
      }
      if (i%3 === 1) continue
      const h = height+.057, r = .023 + .024*rnd()
      const tint = seed%3 === 2 ? 0xffecd1 : rnd()>.5 ? 0xf8b524 : 0xee8322
      const stem = point(x-.003,0,z,0x30491e)
      point(x+.003,0,z,0x30491e)
      point(x-.002,h,z,0x77883b)
      point(x+.002,h,z,0x77883b)
      this.indices.push(stem,stem+1,stem+2,stem+2,stem+1,stem+3)
      const centre = point(x,h+.014,z,0x6d3f18)
      for (let petal=0;petal<9;petal++) {
        const a=TAU*petal/9+i
        const at=(angle: number, size: number, lift: number, col: number) =>
          point(x+size*Math.sin(angle),h+lift+size*.51*Math.cos(angle+i),z+size*Math.cos(angle),col)
        const j = at(a-.35,.011,.009,0x663917)
        at(a+.35,.011,.009,0x633412)
        at(a-.27,r,0,tint)
        at(a+.27,r,-.003,tint)
        this.indices.push(centre,j,j+1,j,j+2,j+1,j+1,j+2,j+3)
      }
    }
  }

  finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions,3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('bend', new THREE.Float32BufferAttribute(this.flex,1))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    const time = { value: 0 }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    mat.onBeforeCompile = shader => {
      shader.uniforms.time = time
      shader.vertexShader = `uniform float time; attribute float bend;\n` + shader.vertexShader.replace(
        '#include <begin_vertex>', `
          vec3 transformed = position;
          float gust = sin(dot(position.xz,vec2(.83,.52))-time*1.7);
          transformed.xz += bend * (.096*gust+.04*sin(2.58*time+position.z*2.)) * vec2(.85,.46);
        `)
    }
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = false
    mesh.receiveShadow = true
    return { mesh, update(seconds: number) { time.value = seconds } }
  }
}

function addSignPanel(
  kit: Architecture,
  p: Palette,
  front: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  depth: number,
  yaw: number,
  back?: THREE.Material,
) {
  const nx = Math.sin(yaw)
  const nz = Math.cos(yaw)
  kit.box(p.s.steel, x, y, z, w + 0.08, h + 0.08, depth, 0, yaw)
  kit.box(p.s.metal, x, y + h * 0.5 + 0.048, z, w + 0.12, 0.022, depth + 0.03, 0, yaw)
  const offset = depth * 0.5 + 0.008
  kit.panel(front, x + nx * offset, y, z + nz * offset, w, h, yaw)
  if (back) {
    kit.panel(back, x - nx * offset, y, z - nz * offset, w, h, yaw + Math.PI)
  }
}

function addClock(kit: Architecture, p: Palette, dial: THREE.Material, x: number, y: number, z: number): ClockRig {
  // Mounted facing -X so clockwise hand rotation is +X around dial center.
  kit.rod(p.s.steel, [x + 0.18, y, z], [x + 0.01, y, z], 0.40, 24)
  kit.rod(p.s.metal, [x + 0.02, y, z], [x - 0.008, y, z], 0.386, 24)
  kit.panel(dial, x - 0.012, y, z, 0.74, 0.74, -Math.PI / 2)
  const hands = [0, 1, 2].map(i => {
    const hand = new Architecture()
    const length = [0.18, 0.27, 0.29][i]
    const width = [0.030, 0.020, 0.009][i]
    const mat: Finish = i === 2 ? p.s.red : C.whiteTrim
    hand.box(mat, 0, (length - 0.04) * 0.5, 0, 0.005, length + 0.04, width)
    if (i === 2) hand.rod(p.s.red, [-0.003, length * 0.78, 0], [0.003, length * 0.78, 0], 0.022, 10)
    const mesh = hand.finish()
    mesh.position.set(x - 0.020 - i * 0.007, y, z)
    return mesh
  })
  return { hands }
}

function updateClock(rig: ClockRig, totalSeconds: number) {
  rig.hands[0].rotation.x = (totalSeconds / 43200) * TAU
  rig.hands[1].rotation.x = (totalSeconds / 3600) * TAU
  rig.hands[2].rotation.x = (totalSeconds / 60) * TAU
}

function addUrbanBench(kit: Architecture, p: Palette, x: number, y: number, z: number, len: number, yaw = 0) {
  const pt = frame(x, y, z, yaw)
  kit.contactPad(...pt(0, 0.005, -0.02), len + 0.24, 0.74, yaw)
  for (const sx of [-len * 0.38, 0, len * 0.38]) {
    if (len < 1.9 && sx === 0) continue
    kit.box(p.s.steel, ...pt(sx, 0.014, 0), 0.12, 0.028, 0.48, 0, yaw)
    kit.box(p.s.steel, ...pt(sx, 0.22, -0.16), 0.05, 0.42, 0.07, 0, yaw)
    kit.box(p.s.steel, ...pt(sx, 0.22, 0.16), 0.05, 0.42, 0.07, 0, yaw)
    kit.box(p.s.steel, ...pt(sx, 0.41, 0), 0.055, 0.048, 0.44, 0, yaw)
    kit.box(p.s.steel, ...pt(sx, 0.64, -0.195), 0.048, 0.45, 0.052, -0.16, yaw)
  }
  for (const sz of [-0.145, 0, 0.145]) {
    kit.box(p.s.timber, ...pt(0, 0.455, sz), len, 0.046, 0.11, 0, yaw)
  }
  for (const [sy, sz] of [[0.67, -0.21], [0.82, -0.235]]) {
    kit.box(p.s.timber, ...pt(0, sy, sz), len, 0.10, 0.04, -0.16, yaw)
  }
  for (const sx of [-len*.38,len*.38]) {
    kit.contactPad(...pt(sx,.007,0),.54,.95,yaw)
    kit.beam(p.s.steel,pt(sx,.406,.117),pt(sx,.641,.117),.037)
    kit.beam(p.s.steel,pt(sx,.641,-.18),pt(sx,.641,.141),.044)
    for (const dz of [-.145,.145]) kit.rod(p.s.metal,pt(sx,.478,dz),pt(sx,.484,dz),.012,6)
  }
}

function addPlanter(
  kit: Architecture,
  p: Palette,
  grass: GrassSwayer,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  seed: number,
) {
  kit.contactPad(x, y + 0.005, z, w + 0.28, d + 0.28)
  kit.box(p.s.concrete, x, y + h * 0.5, z, w, h, d)
  kit.box(p.s.steel, x, y + h - 0.015, z, w + 0.03, 0.03, d + 0.03)
  for (const side of [-1,1]) {
    kit.box(p.s.stone,x+side*(w-.04)*.5,y+h+.03,z,.13,.06,d+.09)
    kit.box(p.s.stone,x,y+h+.03,z+side*(d-.04)*.5,w-.17,.06,.13)
  }
  kit.box(C.soil, x, y+h+.009, z, w-.14, .028, d-.14)
  grass.addBed(x, y+h+.022, z, w-.23, d-.23, seed)
}

function addGlassCableRail(
  kit: Architecture,
  p: Palette,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height = 1.06,
  stepLights = true,
  woodTop = false,
  startPost = true,
  endPost = true,
) {
  const dx = x2 - x1
  const dz = z2 - z1
  const len = Math.hypot(dx, dz)
  const yaw = Math.atan2(-dz, dx)
  const mx = (x1 + x2) * 0.5
  const mz = (z1 + z2) * 0.5

  // Low perimeter toe curb + laminated glass + stainless tension cable + top handrail
  kit.box(p.s.steel, mx, 0.065, mz, len + 0.04, 0.13, 0.07, 0, yaw)
  kit.box(woodTop ? p.s.timber : p.s.metal, mx, height, mz, len + 0.06, 0.044, 0.076, 0, yaw)
  kit.box(p.s.steel, mx, height - 0.036, mz, len + 0.04, 0.024, 0.038, 0, yaw)
  kit.rod(p.s.metal, [x1, height - 0.14, z1], [x2, height - 0.14, z2], 0.008, 6)
  kit.panel(p.s.glass, mx, 0.13 + (height - 0.28) * 0.5, mz, Math.max(0.1, len - 0.08), height - 0.28, yaw)

  const bays = Math.max(1, Math.round(len / 2.1))
  for (let i = 0; i <= bays; i++) {
    if (i === 0 && !startPost) continue
    if (i === bays && !endPost) continue
    const t = i / bays
    const px = x1 + dx * t
    const pz = z1 + dz * t
    kit.box(p.s.steel, px, 0.015, pz, 0.11, 0.03, 0.12, 0, yaw)
    kit.box(p.s.steel, px, height * 0.5, pz, 0.052, height, 0.072, 0, yaw)
    for (const cy of [0.26, height - 0.24]) {
      kit.box(p.s.metal, px, cy, pz, 0.072, 0.042, 0.048, 0, yaw)
    }
    if (stepLights && i < bays && i % 2 === 0) {
      const lx = x1 + dx * ((i + 0.5) / bays)
      const lz = z1 + dz * ((i + 0.5) / bays)
      kit.box(p.s.steel, lx, 0.085, lz, 0.34, 0.042, 0.082, 0, yaw)
      kit.box(p.s.light, lx, 0.080, lz, 0.26, 0.018, 0.086, 0, yaw)
      p.lamps.push([lx,.085,lz,0xffc882,.035,.77])
    }
  }
}

function addPlatformEdge(kit: Architecture, p: Palette, zMin: number, zMax: number) {
  const len = zMax - zMin
  const midZ = (zMin + zMax) * 0.5
  // Flush stainless edge nosing at x=-1.96, ADA tactile yellow strip at x=-2.14, flat doorway crossing mat
  kit.box(p.s.metal, -1.98, 0.002, midZ, 0.045, 0.006, len)
  kit.box(C.charcoal, -2.03, 0.002, midZ, 0.055, 0.006, len)
  kit.box(C.safetyYellow, -2.14, 0.003, midZ, 0.16, 0.006, len - 0.08)
  kit.box(C.charcoal, -2.24, 0.003, midZ, 0.03, 0.006, len - 0.08)
  kit.box(C.charcoal, -2.08, 0.004, 0, 0.24, 0.008, 2.16)
  for (let mz = -0.9; mz <= 0.91; mz += 0.30) {
    kit.box(C.safetyYellow, -2.06, 0.0085, mz, 0.16, 0.004, 0.07)
  }

  // Guardrails strictly at x=-2.02 leaving z=[-1.18, +1.18] completely open (required >= +-1.10)
  const addSegment = (z0: number, z1: number) => {
    const segLen = z1 - z0
    const cz = (z0 + z1) * 0.5
    kit.rod(p.s.metal, [-2.02, 1.06, z0], [-2.02, 1.06, z1], 0.025, 10)
    kit.rod(p.s.metal, [-2.02, 0.16, z0], [-2.02, 0.16, z1], 0.016, 8)
    kit.panel(p.s.glass, -2.02, 0.58, cz, segLen - 0.08, 0.80, -Math.PI / 2)
    const count = Math.max(2, Math.round(segLen / 1.05) + 1)
    for (let i = 0; i < count; i++) {
      const pz = z0 + (i / (count - 1)) * segLen
      kit.rod(p.s.steel, [-2.02, 0, pz], [-2.02, 0.042, pz], 0.060, 8)
      kit.rod(p.s.metal, [-2.02, 0, pz], [-2.02, 1.06, pz], 0.022, 8)
      for (const cy of [0.26, 0.88]) kit.box(p.s.metal, -2.02, cy, pz, 0.056, 0.044, 0.064)
    }
  }
  addSegment(zMin + 0.12, -1.18)
  addSegment(1.18, zMax - 0.12)
  for (const ez of [-1.18, 1.18]) {
    kit.rod(p.s.red, [-2.02, 0.74, ez], [-2.02, 0.98, ez], 0.029, 10)
  }
}

function addFareGateBank(
  kit: Architecture,
  p: Palette,
  signs: Signs,
  gateX: number,
  frontSign: THREE.Material,
  backSign: THREE.Material,
  consoleZs: number[],
  wallHalfZ: number,
  ceilingY: number,
) {
  // Center aisle |z| <= 1.59 is strictly unobstructed (required |z| <= 1.15 with camera margin).
  for (const gz of consoleZs) {
    const isCenterEdge = Math.abs(Math.abs(gz) - 1.72) < 0.05
    kit.contactPad(gateX, 0.005, gz, 1.58, 0.50)
    kit.box(p.s.steel, gateX, 0.022, gz, 1.42, 0.044, 0.30)
    kit.box(p.s.metal, gateX, 0.49, gz, 1.34, 0.92, 0.24)
    kit.box(p.s.steel, gateX, 0.97, gz, 1.38, 0.05, 0.26)
    kit.box(isCenterEdge ? p.signalGreen : C.amber, gateX, 0.995, gz, 1.04, 0.024, 0.05)
    kit.panel(signs.gateReader, gateX - 0.678, 0.72, gz, 0.21, 0.28, -Math.PI / 2)
    kit.panel(signs.gateReader, gateX + 0.678, 0.72, gz, 0.21, 0.28, Math.PI / 2)
    if (isCenterEdge) {
      const innerZ = gz - Math.sign(gz) * 0.145
      kit.panel(p.s.glass, gateX + 0.34, 0.54, innerZ, 0.62, 0.74, gz > 0 ? Math.PI : 0)
    }
  }
  for (let i = 0; i < consoleZs.length - 1; i++) {
    const zA = consoleZs[i], zB = consoleZs[i + 1]
    if (Math.sign(zA) !== Math.sign(zB)) continue
    const midZ = (zA + zB) * 0.5
    const gap = Math.abs(zB - zA) - 0.26
    if (gap > 0.2) {
      kit.panel(p.s.glass, gateX + 0.08, 0.52, midZ, gap - 0.06, 0.76, -Math.PI / 2)
      kit.box(p.s.red, gateX + 0.08, 0.88, midZ, 0.024, 0.036, gap - 0.08)
    }
  }
  // Glazed end-wing screens sealing outer consoles to hall side walls so the fare line feels complete
  const outerZ = Math.max(...consoleZs.map(Math.abs))
  const wingLen = wallHalfZ - (outerZ + 0.12)
  if (wingLen > 0.15) {
    for (const side of [-1, 1]) {
      const z0 = side * (outerZ + 0.12)
      const z1 = side * (wallHalfZ - 0.06)
      kit.rod(p.s.metal, [gateX, 1.02, z0], [gateX, 1.02, z1], 0.020, 8)
      kit.panel(p.s.glass, gateX, 0.54, (z0 + z1) * 0.5, Math.abs(z1 - z0) - 0.04, 0.86, -Math.PI / 2)
    }
  }
  addSignPanel(kit, p, frontSign, gateX, 3.26, 0, 2.94, 0.50, 0.09, -Math.PI / 2, backSign)
  for (const rz of [-1.18, 1.18]) {
    kit.rod(p.s.steel, [gateX, 3.55, rz], [gateX, ceilingY, rz], 0.022, 8)
  }
}

function addQueueStanchions(kit: Architecture, p: Palette, xs: number[], z: number) {
  for (let i = 0; i < xs.length; i++) {
    const px = xs[i]
    kit.contactPad(px, 0.005, z, 0.34, 0.34)
    kit.rod(p.s.steel, [px, 0, z], [px, 0.028, z], 0.145, 12)
    kit.rod(p.s.metal, [px, 0.028, z], [px, 0.94, z], 0.030, 10)
    kit.rod(p.s.steel, [px, 0.86, z], [px, 0.95, z], 0.038, 10)
    if (i < xs.length - 1) {
      kit.box(C.charcoal, (px + xs[i + 1]) * 0.5, 0.87, z, Math.abs(xs[i + 1] - px) - 0.06, 0.055, 0.012)
    }
  }
}

function addBollardLight(kit: Architecture, p: Palette, x: number, y: number, z: number) {
  kit.contactPad(x, y + 0.005, z, 0.32, 0.32)
  kit.rod(p.s.steel, [x, y, z], [x, y + 0.04, z], 0.11, 12)
  kit.rod(p.s.steel, [x, y + 0.04, z], [x, y + 0.72, z], 0.075, 12)
  kit.rod(p.s.light, [x, y + 0.72, z], [x, y + 0.79, z], 0.064, 12)
  p.lamps.push([x,y+.755,z,0xffc487,.083,1.3])
  kit.rod(p.s.steel, [x, y + 0.79, z], [x, y + 0.86, z], 0.088, 12)
}

function addPlazaLamp(kit: Architecture, p: Palette, x: number, y: number, z: number, h = 3.85) {
  kit.contactPad(x, y + 0.005, z, 0.44, 0.44)
  kit.box(p.s.steel, x, y + 0.035, z, 0.28, 0.07, 0.28)
  kit.rod(p.s.steel, [x, y + 0.07, z], [x, y + 0.65, z], 0.095, 10)
  kit.rod(p.s.steel, [x, y + 0.65, z], [x, y + h - 0.24, z], 0.054, 10)
  kit.rod(p.s.metal, [x, y + h - 0.28, z], [x, y + h - 0.22, z], 0.088, 10)
  kit.rod(p.s.steel, [x, y + h - 0.10, z], [x, y + h, z], 0.32, 16)
  kit.rod(p.s.light, [x, y + h - 0.135, z], [x, y + h - 0.095, z], 0.22, 14)
  p.lamps.push([x,y+h-.166,z,0xffcc92,.179,1.12])
  kit.rod(p.s.steel, [x, y + h - 0.24, z], [x, y + h - 0.10, z], 0.042, 10)
}

function addBullwheelAssembly(kit: Architecture, p: Palette, tx: number, rearSignZ: number) {
  const dir = rearSignZ
  const bufZ = dir * 3.45
  const sadZ = dir * 4.55
  const bwZ = dir * 6.95
  const bwY = 6.95
  const r = 1.92

  kit.box(p.s.concrete, tx, -0.58, dir * 4.45, 3.4, 1.36, 1.9)
  for (const ox of [-1.18, 1.18]) {
    kit.beam(p.s.steel, [tx + ox, 0.05, dir * 4.8], [tx + ox, 0.62, dir * 3.75], 0.20, 0.20)
    kit.rod(p.s.metal, [tx + ox, 0.36, dir * 4.55], [tx + ox, 0.36, bufZ], 0.10, 10)
    kit.box(p.s.red, tx + ox, 0.36, dir * 3.42, 0.32, 0.32, 0.09)
    kit.box(C.safetyYellow, tx + ox, 0.36, dir * 3.36, 0.22, 0.22, 0.04)
  }

  kit.box(p.s.steel, tx, 7.22, sadZ, 1.56, 0.40, 2.05)
  kit.box(p.s.red, tx, 7.22, dir * 3.50, 1.32, 0.26, 0.12)
  kit.beam(p.s.steel, [tx - 1.52, 4.95, sadZ], [tx - 0.72, 7.2, sadZ], 0.22, 0.22)
  kit.beam(p.s.steel, [tx + 1.52, 4.95, sadZ], [tx + 0.72, 7.2, sadZ], 0.22, 0.22)

  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * TAU
    const a1 = ((i + 1) / 12) * TAU
    const p0: Vec3 = [tx + Math.cos(a0) * r, bwY, bwZ + Math.sin(a0) * r]
    const p1: Vec3 = [tx + Math.cos(a1) * r, bwY, bwZ + Math.sin(a1) * r]
    kit.beam(p.s.steel, p0, p1, 0.24, 0.28)
    if (i % 2 === 0) kit.beam(p.s.red, [tx, bwY, bwZ], p0, 0.14, 0.16)
  }
  kit.rod(p.s.metal, [tx, bwY - 1.35, bwZ], [tx, bwY + 0.85, bwZ], 0.34, 12)
  kit.rod(p.s.steel, [tx, bwY + 0.22, bwZ], [tx, bwY + 0.36, bwZ], 0.56, 12)
  kit.rod(p.s.red, [tx, bwY - 1.52, bwZ], [tx, bwY - 0.68, bwZ], 0.62, 12)
  kit.box(p.s.steel, tx, bwY - 1.92, bwZ, 1.85, 0.72, 1.85)
  for (const sx of [-2.35, 2.35]) kit.box(p.s.steel, tx + sx, 2.5, bwZ, 0.30, 5.1, 0.30)
  kit.box(p.s.steel, tx, 4.92, bwZ, 5.05, 0.36, 1.80)
}

function driveVents(kit: Architecture, p: Palette, x: number, z: number) {
  kit.box(p.s.red,x,2.92,z,.07,.12,5.88)
  for (const dz of [-2.74,0,2.74]) kit.box(p.s.steel,x,5.75,z+dz,.095,5.62,.082)
  for (const dz of [-1.36,1.36]) {
    kit.box(C.charcoal,x,4.03,z+dz,.1,1.38,2.32)
    for (let i = 0; i < 10; i++) kit.box(p.s.metal,x-.078,3.43+i*.13,z+dz,.16,.051,2.3,0,0,.32)
  }
}

function secondAvenue(kit: Architecture, p: Palette, planting: GrassSwayer) {
  const curb = -5.44
  const lamps = [
    { state: 'red', lit: 0xff432b }, { state: 'amber', lit: 0xffb134 }, { state: 'green', lit: 0x45ef96 },
  ].map(light => ({ ...light, lens: new THREE.MeshBasicMaterial() }))
  kit.box(p.s.paving,-12,curb-.16,11.06,48,.32,2.94)
  kit.box(p.s.concrete,-12,curb-.15,12.63,48,.30,.21)
  kit.box(p.s.paving,-15.2,curb-.17,8.93,3.39,.34,1.33)
  kit.box(p.s.paving,-6.06,curb-.20,6.21,8.08,.32,3.55)
  kit.box(p.s.paving,-8.3,curb-.20,8.81,3.49,.32,1.66)
  for (const x of [-16.74,-13.66]) {
    kit.rod(C.curbDark,[x,curb,9.16],[x,curb+.78,9.16],.079,8)
    kit.rod(C.cladSilver,[x,curb+.65,9.16],[x,curb+.72,9.16],.082,8)
  }
  for (const x of [-31.3,-9.7,5.5]) {
    kit.box(C.charcoal,x,-5.606,13.08,1.11,.068,.52)
    for (let i=-5;i<=5;i++) kit.box(C.curbDark,x+i*.09,-5.563,13.08,.043,.024,.49)
  }
  for (let i = -34; i < 12; i+=2) {
    kit.box(C.curbDark,i,curb+.002,11.06,.025,.006,2.94)
    if ((i < -13 || i > -6) && i < 10) {
      kit.rod(p.s.steel,[i,curb,12.28],[i,curb+.89,12.28],.081)
      kit.rod(C.cladSilver,[i,curb+.69,12.28],[i,curb+.74,12.28],.083)
      kit.contactPad(i,curb+.006,12.28,.52,.48)
    }
  }
  const street = sign(512,112,ctx => {
    ctx.fillStyle = '#12553f'
    ctx.fillRect(0,0,512,112)
    ctx.strokeStyle = ctx.fillStyle = '#f9f7ec'
    ctx.lineWidth = 4
    ctx.strokeRect(5,5,502,102)
    ctx.font = `bold 78px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillText('2 AV',256,84)
  })
  for (const [x,z,dir] of [[-13,12.2,1],[26,36.6,-1]]) {
    const top = curb+6.95
    kit.rod(p.s.metal,[x,curb-.4,z],[x,top,z],.103)
    kit.rod(C.curbDark,[x,curb-.38,z],[x,curb+.84,z],.227)
    kit.beam(p.s.metal,[x,top,z],[x,top,z+dir*6.98],.12)
    kit.beam(p.s.metal,[x,top-1.1,z],[x,top,z+dir*2.9],.083)
    addSignPanel(kit,p,street,x-.82,curb+3.94,z,1.43,.313,.05,0,street)
    const lightZ = z+dir*6.7
    kit.box(0x836025,x,top-.67,lightZ,.36,1.36,.49)
    kit.box(C.safetyYellow,x+.171,top-.67,lightZ,.06,1.35,.478)
    lamps.forEach(({lens},i) => {
      const y = top-.29-i*.396
      kit.rod(C.charcoal,[x+.19,y,lightZ],[x+.24,y,lightZ],.166,14)
      kit.rod(lens,[x+.24,y,lightZ],[x+.26,y,lightZ],.127,14)
      kit.box(C.charcoal,x+.295,y+.156,lightZ,.199,.026,.28)
    })
  }
  for (const x of [-32,17]) {
    kit.rod(p.s.steel,[x,-5.98,12],[x,2.7,12],.09)
    kit.beam(p.s.metal,[x,2.56,12],[x,3.12,14.4],.118)
    kit.box(C.curbDark,x,3.1,14.74,.46,.18,1.11)
    kit.box(p.s.light,x,3,14.74,.36,.05,1)
    p.lamps.push([x,2.96,14.85,0xffcf9f,.235,1.14])
  }
  for (const x of [-29,1]) {
    const z = 12.1
    kit.rod(C.charcoal,[x,curb,z],[x,curb+.77,z],.155,10)
    kit.rod(C.charcoal,[x-.30,curb+.44,z],[x+.30,curb+.44,z],.106,10)
    kit.rod(0xc64226,[x,curb+.72,z],[x,curb+.81,z],.19,12)
    kit.rod(0xc64226,[x,curb+.8,z],[x,curb+.918,z],.134,10)
    kit.rod(C.charcoal,[x,curb+.9,z],[x,curb+.963,z],.05,6)
    kit.contactPad(x,curb+.005,z,.93,.68)
  }
  for (const [x,z] of [[11.4,13.12],[10.69,34.6]]) {
    kit.box(0x908877, x, -5.6, z, 2.86, .014, 1.55)
    for (let j = -5; j <= 5; j++) {
      kit.box(0xe2a846, x+j*.212, -5.589, z+(z>20 ? -.49 : .49), .17, .012, .43)
    }
    for (const [x,z] of [[-19.5,19.1],[2,29.6],[15.7,22.14],[-9.12,26.61]]) {
      kit.rod(C.charcoal,[x,-5.64,z],[x,-5.588,z],.438,18)
      kit.rod(C.curbDark,[x,-5.588,z],[x,-5.582,z],.36,18)
      for (let i=-3;i<=3;i++) kit.box(C.charcoal,x,-5.575,z+i*.083,.61-.025*i*i,.01,.023)
    }
  }
  for (const sx of [-8.75,-6.08,-3.41]) {
    kit.box(p.s.steel,sx,-3.58,4.38,2.5,3.93,.08)
    for (let y = -5.44; y < -1.85; y+=.17) kit.box(p.s.metal,sx,y,4.42,2.36,.139,.063)
    kit.box(C.charcoal,sx,-2.61,4.48,2.21,.31,.034)
    for (const dx of [-.71,0,.71]) kit.box(0x374652,sx+dx,-2.61,4.51,.61,.225,.03)
    kit.box(p.s.steel,sx,-1.62,4.51,1.2,.15,.27)
    kit.box(p.s.light,sx,-1.665,4.66,1.08,.054,.07)
    p.lamps.push([sx,-1.74,4.72,0xffd2a0,.108])
  }
  kit.box(p.s.steel,-5.62,-.58,4.38,9.21,.23,.18)
  kit.box(0x535452,5.51,-3.86,5.76,15.76,3.55,.35)
  for (const x of [-2.13,2.27,5.4,8.52,12.97]) {
    kit.box(p.s.concrete,x,-3.78,5.98,.41,3.69,.41)
    kit.box(p.s.stone,x,-5.38,5.97,.69,.53,.69)
  }
  for (let x=-1.51;x<13;x+=1.78) {
    kit.box(C.charcoal,x,-3.22,5.98,1.54,1.59,.13)
    for (let k=0;k<9;k++) kit.box(p.s.steel,x,-3.89+.166*k,6.11,1.47,.09,.19,-.32)
  }
  kit.box(p.s.stone,5.51,-2.04,5.97,15.7,.19,.52)
  // Raised beds keep greenery clear of the public sidewalk and track pits.
  for (const x of [-3.5,2.38,8.26]) {
    kit.box(p.s.stone,x,-5.36,8.72,5.58,.44,1.38)
    kit.box(C.soil,x,-5.13,8.72,5.39,.05,1.21)
    planting.addBed(x,-5.1,8.72,5.28,1.07,Math.round(148+x))
  }
  addCart(kit,p,-23.4,curb,10.07)
  p.lamps.push([-23.4,curb+1.57,10.46,0xffc27d,.067])
  return (seconds: number) => {
    const active = avenueLight(seconds)
    for (const {state,lit,lens} of lamps) lens.color.setHex(state === active ? lit : 0x271f1d)
  }
}

function addCart(kit: Architecture, p: Palette, x: number, y: number, z: number) {
  const { metal, steel } = p.s
  kit.contactPad(x,y+.006,z,3,1.3)
  for (const dx of [-.72,.72]) {
    kit.rod(C.charcoal,[x+dx,y+.23,z-.5],[x+dx,y+.23,z+.5],.23,12)
    kit.rod(metal,[x+dx,y+.23,z+.5],[x+dx,y+.23,z+.54],.135,10)
    kit.rod(metal,[x+dx,y+.93,z],[x+dx,y+1.68,z],.024)
  }
  kit.box(metal,x,y+.68,z,2.08,.72,.89)
  kit.box(steel,x,y+.74,z+.45,1.88,.44,.03)
  kit.box(metal,x,y+1.06,z,2.17,.08,.96)
  kit.box(metal,x,y+1.65,z,1.68,.048,.68)
  kit.panel(p.s.glass,x,y+1.32,z+.24,1.48,.54)
  for (let i=0;i<6;i++) {
    kit.rod([0xb83728,0xf5b33b,0xe3dbad][i%3],[x+.37+i*.081,y+1.1,z+.35],[x+.37+i*.081,y+1.28,z+.35],.039,6)
  }
  kit.rod(steel,[x,y+1.05,z],[x,y+2.87,z],.032)
  kit.rod(C.amber,[x,y+2.72,z],[x,y+2.86,z],.073)
  for (let j=0;j<12;j++) {
    const yaw = j*TAU/12
    kit.box(j%2 ? 0x245d91 : 0xf2b731,x+1.29*Math.sin(yaw),y+2.212,z+1.29*Math.cos(yaw),.692,.18,.048,0,yaw)
  }
}

function parasol(x: number, y: number, z: number) {
  const canopy = new THREE.ConeGeometry(1.34,.46,12,1,true,Math.PI/12).toNonIndexed()
  const colors = new THREE.BufferAttribute(new Float32Array(canopy.attributes.position.count*3),3)
  const tint = new THREE.Color()
  for (let i=0; i<colors.count; i++) {
    tint.setHex(Math.floor(i/3)%2 ? 0xf2b731 : 0x245d91)
    colors.setXYZ(i,tint.r,tint.g,tint.b)
  }
  canopy.setAttribute('color',colors)
  const mesh = new THREE.Mesh(canopy,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}))
  mesh.position.set(x,y+2.53,z)
  mesh.castShadow = true
  return mesh
}

function fareMachines(kit: Architecture, p: Palette, signs: Signs) {
  const { steel,metal,red,glass,light } = p.s
  for (const [i,x] of [-11.85,-10.95].entries()) {
    kit.contactPad(x,.008,-4.98,1.34,1.52)
    kit.box(steel,x,.975,-5.02,.78,1.95,.47)
    kit.box(metal,x,1.008,-4.79,.721,1.786,.04)
    kit.box(C.charcoal,x,1.24,-4.753,.535,.756,.055)
    kit.panel(i === 0 ? signs.activeScreen : signs.kioskScreen,x,1.24,-4.722,.44,.66,0)
    kit.panel(glass,x,1.24,-4.719,.473,.692,0)
    kit.box(red,x,1.804,-4.751,.716,.176,.047)
    kit.panel(signs.fareHeader,x,1.804,-4.725,.698,.151)
    kit.box(steel,x,1.682,-4.679,.739,.053,.23)
    kit.box(light,x,1.65,-4.632,.58,.014,.035)
    kit.box(C.charcoal,x,.537,-4.76,.49,.201,.053)
    kit.box(metal,x,.45,-4.706,.52,.027,.132)
    kit.box(C.charcoal,x-.092,.812,-4.73,.316,.097,.09)
    kit.box(p.signalGreen,x-.092,.826,-4.679,.214,.012,.008)
    kit.box(steel,x+.19,.792,-4.721,.138,.19,.134,-.12)
    for (let i=0;i<12;i++) {
      kit.box(i===11 ? 0x479778 : 0x929591,x+.151+(i%3)*.039,.842-Math.floor(i/3)*.032,
        -4.641,.027,.019,.009)
    }
    for (let i=0;i<7;i++) kit.box(C.charcoal,x,.184+i*.021,-4.761,.497,.011,.025)
    for (const side of [-1,1]) {
      for (const y of [.357,1.02,1.62]) kit.rod(steel,[x+side*.319,y,-4.768],[x+side*.319,y,-4.751],.011,6)
    }
    p.lamps.push([x,1.612,-4.633,0xffe7bc,.043,.47])
  }
}

function buildManhattan(p: Palette, signs: Signs) {
  const kit = new Architecture()
  const grass = new GrassSwayer()
  const updateSignal = secondAvenue(kit,p,grass)
  const groundY = -5.6
  const footY = -7.2
  const subH = Math.abs(footY)

  // 1. Elevated Tramway Plaza Concourse Deck (x[-22.5, -10.2], z[-5.55, +5.55], y=0)
  kit.box(p.s.paving, -16.35, -0.18, 0, 12.3, 0.36, 11.1)
  kit.box(p.s.concrete, -16.35, -0.56, 0, 12.42, 0.44, 11.24)
  kit.box(p.s.steel, -16.35, -0.02, -5.58, 12.46, 0.08, 0.08)
  kit.box(p.s.steel, -16.35, -0.02, 5.58, 12.46, 0.08, 0.08)
  kit.box(p.s.steel, -22.53, -0.02, 0, 0.08, 0.08, 11.24)
  for (let gx = -21.2; gx <= -11.4; gx += 2.45) {
    kit.box(C.curbDark, gx, 0.0015, 0, 0.045, 0.003, 10.7)
  }
  for (const gz of [-3.65, -1.82, 1.82, 3.65]) {
    kit.box(C.curbDark, -16.35, 0.0015, gz, 11.9, 0.003, 0.045)
  }
  kit.box(C.charcoal, -10.72, 0.0015, 0, 0.14, 0.003, 9.8)
  for (let dz = -4.6; dz <= 4.61; dz += 0.24) {
    kit.box(p.s.metal, -10.72, 0.0032, dz, 0.11, 0.0024, 0.08)
  }
  kit.box(C.charcoal, -10.12, 0.003, 0, 0.96, 0.006, 3.24)
  for (let mx = -10.52; mx <= -9.72; mx += 0.11) {
    kit.box(p.s.metal, mx, 0.0068, 0, 0.026, 0.003, 3.16)
  }

  // Heavy elevated NYC steel-and-concrete viaduct piers down to street level (y=-5.6) & footings (y=-7.2)
  for (const bx of [-21.4, -16.4, -11.4]) {
    kit.box(p.s.steel, bx, -1.04, 0, 0.42, 0.56, 10.6)
    for (const sz of [-4.4, 4.4]) {
      kit.box(p.s.steel, bx, (groundY - 0.8) * 0.5, sz, 0.46, Math.abs(groundY) - 0.8, 0.46)
      kit.beam(p.s.steel, [bx, -2.55, sz], [bx, -1.10, sz - Math.sign(sz) * 1.45], 0.22, 0.24)
      kit.box(p.s.concrete, bx, (groundY + 0.55 + footY) * 0.5, sz, 1.05, (groundY + 0.55) - footY, 1.05)
      kit.box(p.s.stone, bx, groundY + 0.58, sz, 1.12, 0.08, 1.12)
    }
  }
  for (const sz of [-4.4, 4.4]) {
    kit.box(p.s.steel, -16.4, -1.06, sz, 10.6, 0.48, 0.34)
  }

  // Protected plaza perimeter railings (open Manhattan & bridge views, gaps at stairs & elevator, sealed return corners)
  addGlassCableRail(kit, p, -22.42, -5.45, -22.42, 5.45, 1.10, true, true, true, true)
  addGlassCableRail(kit, p, -22.42, -5.45, -17.65, -5.45, 1.10, true, true, false, true)
  addGlassCableRail(kit, p, -14.85, -5.45, -10.35, -5.45, 1.10, true, true, true, true)
  addGlassCableRail(kit, p, -22.42, 5.45, -16.75, 5.45, 1.10, true, true, false, true)
  addGlassCableRail(kit, p, -13.65, 5.45, -10.35, 5.45, 1.10, true, true, true, true)
  addGlassCableRail(kit, p, -10.35, -5.45, -10.35, -4.42, 1.10, false, true, false, true)
  addGlassCableRail(kit, p, -10.35, 4.42, -10.35, 5.45, 1.10, false, true, true, false)

  // Perimeter plaza contact strips, benches, planters, ticket kiosks & modern NYC plaza lamps (all |z| >= 4.45)
  kit.contactStrip(-22.14, 0.004, 0, 0.38, 10.6, 0)
  for (const side of [-1, 1]) {
    kit.contactStrip(-16.4, 0.004, side * 5.18, 0.38, 11.6, side > 0 ? Math.PI / 2 : -Math.PI / 2)
  }
  addUrbanBench(kit, p, -20.0, 0, -4.88, 2.3, 0)
  addUrbanBench(kit, p, -19.8, 0, 4.88, 2.3, Math.PI)
  addPlanter(kit, p, grass, -21.75, 0, -4.92, 0.96, 0.64, 0.56, 101)
  addPlanter(kit, p, grass, -21.75, 0, 4.92, 0.96, 0.64, 0.56, 102)
  addPlanter(kit, p, grass, -12.6, 0, 4.95, 1.9, 0.62, 0.56, 103)
  addPlanter(kit, p, grass, -13.3, 0, -4.95, 1.4, 0.62, 0.56, 104)
  for (const [lx, lz] of [[-22.05, -5.18], [-22.05, 5.18], [-13.65, -5.18], [-13.65, 5.18]] as [number, number][]) {
    addPlazaLamp(kit, p, lx, 0, lz, 3.85)
  }

  fareMachines(kit,p,signs)

  // 2. Street-Level Circulation Cue A: Steel Switchback Staircase (-Z side down to street y=-5.6)
  for (const sx of [-17.58, -14.92]) {
    kit.box(p.s.steel, sx, 1.65, -5.52, 0.16, 3.3, 0.16)
  }
  addSignPanel(kit, p, signs.stairsSign, -16.25, 2.98, -5.52, 2.46, 0.54, 0.10, 0)
  kit.box(p.s.concrete, -16.25, -0.18, -6.18, 2.86, 0.36, 1.32)
  addGlassCableRail(kit, p, -17.58, -6.80, -14.85, -6.80, 1.08, false, false, true, true)
  addGlassCableRail(kit, p, -14.85, -5.45, -14.85, -6.80, 1.08, false, false, false, false)
  const stepsPerFlight = 14
  for (let i = 0; i < stepsPerFlight; i++) {
    const sx = -17.52 - i * 0.23
    const sy = -0.20 - i * 0.186
    kit.box(p.s.concrete, sx, sy, -6.18, 0.26, 0.14, 1.26)
  }
  for (const sz of [-5.56, -6.80]) {
    kit.beam(p.s.steel, [-17.42, -0.20, sz], [-20.72, -2.88, sz], 0.08, 0.28)
    kit.beam(p.s.metal, [-17.42, 0.92, sz], [-20.72, -1.76, sz], 0.036, 0.042)
    for (let k = 0; k <= 4; k++) {
      const f = k / 4
      const px = -17.42 - f * 3.30
      const py = -0.14 - f * 2.68
      kit.box(p.s.steel, px, py + 0.54, sz, 0.04, 1.08, 0.04)
    }
  }
  kit.box(p.s.concrete, -21.4, -2.96, -6.88, 1.65, 0.32, 2.75)
  kit.box(p.s.steel, -21.4, (-2.96 + footY) * 0.5, -6.88, 0.42, -2.96 - footY, 0.42)
  for (const bz of [-8.22, -6.88, -5.54]) kit.box(p.s.steel, -22.18, -2.26, bz, 0.06, 1.12, 0.06)
  kit.rod(p.s.metal, [-22.18, -1.72, -8.22], [-22.18, -1.72, -5.54], 0.024, 8)
  kit.rod(p.s.metal, [-22.18, -1.72, -8.22], [-20.65, -1.72, -8.22], 0.024, 8)
  kit.panel(p.s.glass, -22.18, -2.26, -6.88, 2.62, 0.92, -Math.PI / 2)
  kit.panel(p.s.glass, -21.42, -2.26, -8.22, 1.48, 0.92, Math.PI)
  for (let i = 0; i < stepsPerFlight; i++) {
    const sx = -20.52 + i * 0.23
    const sy = -2.98 - i * 0.186
    kit.box(p.s.concrete, sx, sy, -7.58, 0.26, 0.14, 1.26)
  }
  for (const sz of [-6.96, -8.20]) {
    kit.beam(p.s.steel, [-20.65, -2.98, sz], [-17.35, -5.66, sz], 0.08, 0.28)
    kit.beam(p.s.metal, [-20.65, -1.86, sz], [-17.35, -4.54, sz], 0.036, 0.042)
    for (let k = 0; k <= 4; k++) {
      const f = k / 4
      const px = -20.65 + f * 3.30
      const py = -2.92 - f * 2.68
      kit.box(p.s.steel, px, py + 0.54, sz, 0.04, 1.08, 0.04)
    }
  }
  kit.box(p.s.concrete, -16.4, (groundY - 0.02 + footY) * 0.5, -7.58, 2.2, (groundY - 0.02) - footY, 1.65)

  // 3. Street-Level Circulation Cue B: Architectural Glass Elevator Shaft (+Z side at x=-15.2, z=+6.95)
  const elX = -15.2, elZ = 6.95, elW = 2.65, elD = 2.55, elTop = 4.15
  kit.box(p.s.concrete, elX, (groundY + 0.15 + footY) * 0.5, elZ, elW + 0.45, (groundY + 0.15) - footY, elD + 0.45)
  kit.box(p.s.paving, elX, -0.18, 5.62, elW + 0.4, 0.36, 0.38)
  for (const ox of [-elW * 0.5, elW * 0.5]) {
    for (const oz of [-elD * 0.5, elD * 0.5]) {
      kit.box(p.s.steel, elX + ox, (elTop + groundY) * 0.5, elZ + oz, 0.18, elTop - groundY, 0.18)
    }
  }
  for (const ry of [groundY + 2.35, -2.8, 0.0, 2.35, elTop]) {
    kit.box(p.s.steel, elX, ry, elZ + elD * 0.5, elW + 0.12, 0.14, 0.14)
    kit.box(p.s.steel, elX, ry, elZ - elD * 0.5, elW + 0.12, 0.14, 0.14)
    kit.box(p.s.steel, elX - elW * 0.5, ry, elZ, 0.14, 0.14, elD + 0.12)
    kit.box(p.s.steel, elX + elW * 0.5, ry, elZ, 0.14, 0.14, elD + 0.12)
  }
  const glassH = elTop - groundY
  const glassMidY = (elTop + groundY) * 0.5
  kit.panel(p.s.glass, elX, glassMidY, elZ + elD * 0.5, elW - 0.14, glassH - 0.2, 0)
  kit.panel(p.s.glass, elX - elW * 0.5, glassMidY, elZ, elD - 0.14, glassH - 0.2, -Math.PI / 2)
  kit.panel(p.s.glass, elX + elW * 0.5, glassMidY, elZ, elD - 0.14, glassH - 0.2, Math.PI / 2)
  kit.panel(p.s.glass, elX, 3.25, elZ - elD * 0.5, elW - 0.14, 1.75, Math.PI)
  kit.box(C.cladSilver, elX, elTop + 0.16, elZ, elW + 0.34, 0.30, elD + 0.34)
  kit.box(p.s.metal, elX, elTop + 0.32, elZ, elW + 0.38, 0.03, elD + 0.38)
  kit.box(p.s.metal, elX - 0.42, 1.14, elZ - elD * 0.5 + 0.04, 0.80, 2.24, 0.06)
  kit.box(p.s.metal, elX + 0.42, 1.14, elZ - elD * 0.5 + 0.04, 0.80, 2.24, 0.06)
  for (const side of [-1,1]) {
    kit.box(p.s.metal,elX+side*.43,groundY+1.27,elZ+elD*.5+.041,.848,2.23,.06)
    kit.box(C.charcoal,elX+side*1.08,groundY+1.27,elZ+elD*.5+.041,.39,2.27,.13)
    kit.box(p.s.steel,elX+side*.88,.64,elZ-.74,.08,9.71,.09)
  }
  kit.box(p.s.steel,elX,groundY+2.64,elZ+elD*.5+.04,2.61,.48,.14)
  addSignPanel(kit,p,signs.elevatorSign,elX,groundY+2.64,elZ+elD*.5+.126,2.12,.43,.03,0)
  kit.box(p.s.steel, elX, 1.14, elZ - elD * 0.5 + 0.03, 0.03, 2.24, 0.07)
  kit.box(p.s.steel, elX + 1.04, 1.02, elZ - elD * 0.5 - 0.02, 0.16, 0.34, 0.05)
  kit.box(p.signalGreen, elX + 1.04, 1.06, elZ - elD * 0.5 - 0.05, 0.04, 0.04, 0.02)
  addSignPanel(kit, p, signs.elevatorSign, elX, 2.74, elZ - elD * 0.5 - 0.06, 2.38, 0.52, 0.09, Math.PI)

  // Animated glass-and-steel elevator cab inside hoistway (rests cleanly at plaza level y=0 when seconds=0)
  const cabKit = new Architecture()
  cabKit.box(p.s.steel, 0, 0.08, 0, 2.08, 0.16, 1.98)
  cabKit.box(p.s.steel, 0, 2.28, 0, 2.08, 0.14, 1.98)
  cabKit.box(p.s.light, 0, 2.18, 0, 1.65, 0.05, 1.55)
  for (const cx of [-0.98, 0.98]) {
    for (const cz of [-0.94, 0.94]) cabKit.box(p.s.metal, cx, 1.18, cz, 0.09, 2.18, 0.09)
  }
  cabKit.box(p.s.metal, 0, 0.48, 0.95, 1.92, 0.82, 0.06)
  cabKit.panel(p.s.glass, 0, 1.48, 0.95, 1.88, 1.28, 0)
  cabKit.rod(p.s.metal, [-0.88, 0.92, 0.88], [0.88, 0.92, 0.88], 0.022, 8)
  const elevatorCab = cabKit.finish()
  elevatorCab.position.set(elX, 0, elZ)

  // 4. Station Platform, Berth Pits, Operations Island & Rear Drive Substructure (to y=-7.2)
  kit.box(p.s.paving, -6.08, -0.15, 0, 8.24, 0.30, 8.70)
  kit.box(p.s.concrete, -6.08, -0.30 - (subH - 0.30) * 0.5, 0, 8.24, subH - 0.30, 8.70)
  kit.box(p.s.concrete, 2.5, -subH * 0.5, -7.38, 25.4, subH, 6.06)
  kit.box(p.s.concrete, 0.12, (-1.95 + footY) * 0.5, 0.72, 4.16, -1.95 - footY, 10.15)
  kit.box(p.s.concrete, 10.78, (-1.95 + footY) * 0.5, 0.72, 4.36, -1.95 - footY, 10.15)
  for (const tx of [0, 10.8]) kit.box(C.charcoal, tx, -1.93, 0.9, 0.52, 0.04, 9.4)
  for (const wx of [-1.93, 2.17, 8.63, 12.93]) kit.box(C.safetyYellow, wx, -0.82, 0.7, 0.04, 0.12, 8.6)
  for (const lz of [3.5, 3.9]) kit.rod(p.s.steel, [2.14, -1.95, lz], [2.14, -0.05, lz], 0.018, 6)
  for (let ly = -1.72; ly <= -0.32; ly += 0.32) kit.rod(p.s.steel, [2.14, ly, 3.5], [2.14, ly, 3.9], 0.014, 6)

  kit.box(p.s.concrete, 5.4, -subH * 0.5, 0.72, 6.4, subH, 10.15)
  kit.box(p.s.paving, 5.4, 0.004, 0.72, 6.2, 0.016, 9.95)
  kit.box(p.s.concrete, 14.08, -subH * 0.5, 0.52, 2.24, subH, 9.75)
  for (const rx of [2.38, 8.42]) {
    kit.rod(C.safetyYellow, [rx, 1.04, -3.5], [rx, 1.04, 5.6], 0.025, 8)
    kit.rod(C.safetyYellow, [rx, 0.54, -3.5], [rx, 0.54, 5.6], 0.018, 6)
    for (let rz = -3.4; rz <= 5.61; rz += 2.25) kit.rod(p.s.steel, [rx, 0, rz], [rx, 1.06, rz], 0.026, 8)
  }

  kit.box(p.s.concrete, 5.4, 0.48, 0.6, 4.2, 0.96, 4.4)
  kit.box(p.s.steel, 5.4, 0.98, 0.6, 4.3, 0.06, 4.5)
  kit.box(p.s.steel, 5.4, 3.04, 0.6, 4.5, 0.28, 4.7)
  kit.box(p.s.light, 5.4, 2.86, 0.6, 2.8, 0.05, 0.22)
  kit.box(C.charcoal, 5.4, 1.05, 1.75, 2.8, 0.22, 0.72)
  kit.box(p.signalGreen, 4.6, 1.18, 1.65, 0.14, 0.04, 0.14)
  kit.box(C.amber, 4.9, 1.18, 1.65, 0.14, 0.04, 0.14)
  kit.panel(p.s.glass, 5.4, 1.96, 2.78, 4.0, 1.88, 0)
  kit.panel(p.s.glass, 3.34, 1.96, 0.6, 4.2, 1.88, -Math.PI / 2)
  kit.panel(p.s.glass, 7.46, 1.96, 0.6, 4.2, 1.88, Math.PI / 2)
  for (const mx of [3.34, 5.4, 7.46]) kit.box(p.s.steel, mx, 1.96, 2.78, 0.10, 1.94, 0.10)

  // 5. Platform Edge Guardrails, Fare Gates, Waiting Lanes & Platform Furnishings
  addPlatformEdge(kit, p, -4.30, 4.30)
  addFareGateBank(
    kit,
    p,
    signs,
    -8.45,
    signs.manhattanBoardingGantry,
    signs.manhattanExitGantry,
    [-3.82, -2.76, -1.72, 1.72, 2.76, 3.82],
    4.36,
    8.55,
  )
  // Keep the seat and its approach on the public side of the queue belt.
  addQueueStanchions(kit, p, [-7.28, -6.56], 3.45)
  addQueueStanchions(kit, p, [-7.28, -6.56], -3.45)
  addUrbanBench(kit, p, -5.05, 0, -3.96, 2.5, 0)
  addUrbanBench(kit, p, -5.05, 0, 3.96, 2.5, Math.PI)
  for (const qz of [-2.88, 2.88]) kit.box(p.s.metal, -4.85, 0.002, qz, 3.8, 0.003, 0.045)

  // 6. West Entrance Curtain Wall (x=-10.2), Cantilevered Entry Canopy & Animated NYC Clock
  for (const side of [-1, 1]) {
    kit.box(p.s.concrete, -10.2, 0.36, side * 3.12, 0.40, 0.72, 2.72)
    kit.box(p.s.steel, -10.26, 0.74, side * 3.12, 0.50, 0.055, 2.78)
    kit.contactStrip(-10.58, 0.005, side * 3.12, 0.42, 2.70, Math.PI)
    kit.box(p.s.steel, -10.2, 4.35, side * 1.86, 0.36, 8.70, 0.34)
    kit.box(p.s.steel, -10.2, 4.35, side * 4.42, 0.36, 8.70, 0.34)
    kit.panel(p.s.glass, -10.2, 2.28, side * 3.14, 2.38, 3.04, -Math.PI / 2)
    kit.panel(p.s.glass, -10.2, 6.24, side * 3.14, 2.38, 4.32, -Math.PI / 2)
    kit.box(p.s.steel, -10.2, 2.28, side * 3.14, 0.14, 3.08, 0.08)
    kit.box(p.s.steel, -10.2, 3.88, side * 3.14, 0.20, 0.16, 2.54)
    kit.box(p.s.steel, -10.2, 6.24, side * 3.14, 0.14, 4.36, 0.08)
  }
  kit.box(p.s.steel, -10.2, 3.88, 0, 0.34, 0.28, 3.84)
  kit.panel(p.s.glass, -10.2, 6.24, 0, 3.56, 4.32, -Math.PI / 2)
  for (const mz of [-1.18, 1.18]) kit.box(p.s.steel, -10.2, 6.24, mz, 0.14, 4.36, 0.09)
  kit.box(p.s.steel, -10.2, 6.24, 0, 0.14, 0.10, 8.84)

  const clock = addClock(kit, p, signs.clockFace, -10.42, 3.12, -3.12)
  addSignPanel(kit, p, signs.routeBoard, -10.44, 1.66, 3.12, 1.14, 1.42, 0.09, -Math.PI / 2)

  // Cantilevered NYC steel-and-glass Entry Canopy (x[-12.65, -10.2], z[-5.1, +5.1], y=3.74)
  kit.box(p.s.steel, -11.42, 3.74, 0, 2.52, 0.30, 10.2)
  kit.box(C.cladSilver, -11.42, 3.58, 0, 2.40, 0.05, 9.96)
  kit.box(p.s.metal, -11.42, 3.91, 0, 2.58, 0.04, 10.26)
  kit.box(p.s.red, -12.69, 3.62, 0, 0.04, 0.06, 10.22)
  for (let i=0;i<14;i++) {
    const z = -4.87+i*.75
    kit.box(p.s.steel,-11.42,3.552,z,2.39,.012,.018)
    for (const x of [-12.54,-10.28]) kit.rod(p.s.metal,[x,3.539,z],[x,3.556,z],.024,6)
  }
  for (const z of [-4.77,4.77]) {
    kit.rod(p.s.metal,[-11.84,3.367,z],[-11.84,3.586,z],.049)
    kit.rod(0xc4bca9,[-11.84,3.345,z],[-11.84,3.427,z],.125,12)
    kit.rod(0x20242a,[-11.84,3.268,z],[-11.84,3.347,z],.089,12)
    kit.contactPad(-11.55,.009,.83*z,2.25,1.78)
  }
  for (const lz of [-3.3, -1.1, 1.1, 3.3]) {
    kit.box(p.s.steel, -11.4, 3.53, lz, 1.85, 0.04, 0.20)
    kit.box(p.s.light, -11.4, 3.515, lz, 1.76, 0.024, 0.12)
    p.lamps.push([-11.4,3.5,lz,0xffe0b6,.109,.64])
  }
  for (const sz of [-4.42, -1.86, 1.86, 4.42]) {
    kit.rod(p.s.metal, [-10.24, 6.15, sz], [-12.35, 3.90, sz], 0.032, 8)
    kit.box(p.s.steel, -10.24, 6.15, sz, 0.16, 0.28, 0.22)
    kit.box(p.s.steel, -12.35, 3.90, sz, 0.26, 0.14, 0.20)
  }
  addSignPanel(kit, p, signs.manhattanFascia, -12.72, 4.04, 0, 4.82, 0.84, 0.12, -Math.PI / 2)

  // Boarding hall side glazed windscreen walls (z=+-4.38, x[-10.2, -2.24]) with NYC glazed subway-tile plinths
  for (const side of [-1, 1]) {
    const wz = side * 4.38
    kit.box(p.s.concrete, -6.22, 0.44, wz, 7.96, 0.88, 0.28)
    kit.box(p.s.steel, -6.22, 0.90, wz, 8.0, 0.05, 0.34)
    kit.contactStrip(-6.22, 0.005, side * 4.04, 0.40, 7.8, side > 0 ? Math.PI / 2 : -Math.PI / 2)
    for (const tx of [-8.8, -6.2, -3.6]) {
      kit.box(p.tileWall, tx, 0.46, wz - side * 0.15, 2.32, 0.82, 0.04)
    }
    kit.panel(p.s.glass, -6.22, 4.65, wz, 7.84, 7.42, side > 0 ? Math.PI : 0)
    for (const gx of [-10.2, -8.2, -6.2, -4.2, -2.26]) {
      kit.box(p.s.steel, gx, 4.42, wz, 0.22, 8.84, 0.24)
    }
    for (const gy of [3.55, 6.15, 8.50]) {
      kit.box(p.s.steel, -6.22, gy, wz, 8.0, 0.12, 0.16)
    }
  }
  addSignPanel(kit, p, signs.routeBoard, -5.2, 1.98, -4.16, 1.12, 1.40, 0.07, 0)

  // Split the roof to leave both hanger lanes open.
  kit.box(p.s.steel, -6.51, 8.92, 0.82, 8.60, 0.22, 8.58, 0, 0, -0.05)
  kit.box(C.cladSilver, -6.51, 8.78, 0.82, 8.44, 0.08, 8.42, 0, 0, -0.05)
  kit.box(p.s.steel, -2.24, 8.68, 0.82, 0.16, 0.48, 8.64)
  kit.box(p.s.steel, -10.78, 9.12, 0.82, 0.18, 0.48, 8.64)
  kit.box(p.s.metal, -10.82, 9.36, 0.82, 0.22, 0.04, 8.68)
  for (let rz = -3.3; rz <= 4.95; rz += 2.75) {
    kit.beam(p.s.steel, [-10.65, 8.90, rz], [-2.28, 8.48, rz], 0.20, 0.36)
  }
  for (const lz of [-1.8, 0.8, 3.4]) {
    kit.box(p.s.steel, -5.8, 8.44, lz, 4.4, 0.09, 0.22)
    kit.box(p.s.light, -5.8, 8.38, lz, 4.2, 0.036, 0.13)
    p.lamps.push([-5.8,8.33,lz,0xffebc7,.138,.74])
  }
  for (const cz of [-4.38, 4.38]) {
    kit.beam(p.s.steel, [-6.2, 6.8, cz], [-2.30, 8.52, cz], 0.14, 0.16)
  }

  kit.box(p.s.steel, 5.4, 8.86, 0.82, 6.34, 0.22, 8.58)
  kit.box(C.cladSilver, 5.4, 8.72, 0.82, 6.18, 0.08, 8.42)
  for (const ex of [2.25, 8.55]) kit.box(p.s.steel, ex, 8.78, 0.82, 0.16, 0.48, 8.64)
  for (let rz = -3.3; rz <= 4.95; rz += 2.75) {
    kit.beam(p.s.steel, [2.30, 8.56, rz], [8.50, 8.56, rz], 0.20, 0.36)
    kit.box(p.s.steel, 3.25, 4.32, rz, 0.26, 8.64, 0.26)
    kit.box(p.s.steel, 7.55, 4.32, rz, 0.26, 8.64, 0.26)
    kit.beam(p.s.steel, [3.25, 6.65, rz], [7.55, 8.48, rz], 0.11, 0.11)
    kit.beam(p.s.steel, [7.55, 6.65, rz], [3.25, 8.48, rz], 0.11, 0.11)
  }
  for (const lz of [-1.4, 1.4, 3.8]) kit.box(p.s.light, 5.4, 8.42, lz, 0.20, 0.05, 1.9)
  bayEntrance(kit,p.s,signs.manhattanDockWall,5.04,8.91)

  kit.box(p.s.steel, 14.18, 8.82, 0.72, 2.34, 0.22, 8.38, 0, 0, 0.05)
  kit.box(C.cladSilver, 14.18, 8.68, 0.72, 2.20, 0.08, 8.22, 0, 0, 0.05)
  kit.box(p.s.steel, 13.04, 8.74, 0.72, 0.16, 0.46, 8.42)
  for (let rz = -3.3; rz <= 4.75; rz += 2.65) {
    kit.box(p.s.steel, 14.85, 4.32, rz, 0.26, 8.64, 0.26)
    kit.beam(p.s.steel, [14.85, 6.9, rz], [13.12, 8.62, rz], 0.14, 0.14)
  }
  for (let sz = -3.2; sz <= 4.6; sz += 0.62) {
    kit.box(p.s.metal, 15.16, 4.32, sz, 0.10, 8.40, 0.20)
  }

  // Rear drive and bullwheel house.
  kit.box(p.s.steel, 2.4, 9.16, -6.92, 26.2, 0.26, 7.08)
  kit.box(C.cladSilver, 2.4, 8.98, -6.92, 25.8, 0.10, 6.90)
  kit.box(p.s.metal, 2.4, 9.31, -6.92, 26.26, 0.04, 7.12)
  for (const tz of [-3.55, -6.9, -10.25]) {
    kit.beam(p.s.steel, [-10.5, 8.72, tz], [15.3, 8.72, tz], 0.32, 0.46)
  }
  kit.box(p.s.concrete, 2.5, 1.45, -10.28, 25.4, 2.90, 0.40)
  kit.box(C.cladSilver, 2.5, 4.65, -10.28, 25.4, 3.50, 0.32)
  kit.panel(p.s.glass, 2.5, 7.56, -10.28, 24.8, 2.24, 0)
  for (let mx = -10.2; mx <= 15.25; mx += 3.175) {
    kit.box(p.s.steel, mx, 4.5, -10.28, 0.24, 9.0, 0.28)
  }
  for (const sx of [-10.2, 15.16]) {
    kit.box(p.s.concrete, sx, 1.45, -7.35, 0.38, 2.90, 5.90)
    kit.box(C.cladSilver, sx, 5.85, -7.35, 0.30, 5.90, 5.90)
  }
  driveVents(kit,p,-10.39,-7.35)
  kit.box(p.s.red, 2.6, 2.92, -10.04, 24.4, 0.14, 0.08)
  for (const bx of [0, 10.8]) {
    addSignPanel(kit, p, signs.manhattanDockWall, bx, 3.85, -10.02, 4.30, 0.80, 0.09, 0)
  }
  for (const wx of [-6.8, -3.5, 3.6, 7.2, 13.7]) {
    kit.box(p.s.steel, wx, 2.36, -10.00, 0.20, 0.34, 0.14)
    kit.box(p.s.light, wx, 2.55, -10.00, 0.16, 0.05, 0.12)
    kit.box(p.s.light, wx, 2.17, -10.00, 0.16, 0.05, 0.12)
  }

  for (let sr = -3.0; sr <= 4.6; sr += 1.52) {
    kit.box(p.s.metal, -6.51, 9.05, sr, 8.45, 0.055, 0.055, 0, 0, -0.05)
    kit.box(p.s.metal, 5.4, 8.99, sr, 6.20, 0.055, 0.055)
  }
  for (let rx = -9.6; rx <= 14.6; rx += 2.2) {
    kit.box(p.s.metal, rx, 9.31, -6.92, 0.06, 0.06, 6.95)
  }

  addBullwheelAssembly(kit, p, 0, -1)
  addBullwheelAssembly(kit, p, 10.8, -1)
  kit.box(p.s.steel, 5.4, 4.92, -5.20, 19.4, 0.16, 1.12)
  kit.rod(C.safetyYellow, [-4.2, 5.98, -4.68], [15.0, 5.98, -4.68], 0.024, 8)
  kit.rod(C.safetyYellow, [-4.2, 5.50, -4.68], [15.0, 5.50, -4.68], 0.018, 6)
  for (let cx = -4.1; cx <= 15.05; cx += 2.38) {
    kit.rod(C.safetyYellow, [cx, 4.96, -4.68], [cx, 5.98, -4.68], 0.022, 6)
  }

  const group = kit.finish()
  group.name = 'manhattan-tram-station'
  const swayingGrass = grass.finish()
  group.add(...clock.hands, elevatorCab, swayingGrass.mesh, parasol(-23.4,-5.44,10.07))
  group.position.set(-5.4, 25.6, 0)

  return {
    group,
    update(seconds: number, stationSeconds: number) {
      updateClock(clock, stationSeconds)
      swayingGrass.update(seconds)
      updateSignal(seconds)
      const cycle = ((seconds % 36) + 36) % 36
      let elevFrac = 0
      if (cycle >= 14 && cycle < 20) {
        const t = (cycle - 14) / 6
        elevFrac = t * t * (3 - 2 * t)
      } else if (cycle >= 20 && cycle < 30) {
        elevFrac = 1
      } else if (cycle >= 30) {
        const t = (cycle - 30) / 6
        elevFrac = 1 - t * t * (3 - 2 * t)
      }
      elevatorCab.position.y = -elevFrac * 5.6
    },
  }
}

// This extension is level with the island platform. The long bay between
// the last two supports leaves West Main Street clear below.
function addRiverWalk(kit: Architecture, p: Palette) {
  const s = p.s
  const pier = -19
  const roadStart = -4.85, end = -96
  const length = roadStart-end
  const centre = (roadStart+end)/2
  kit.box(s.planks, pier, -.065, centre, 4.14, .13, length)
  kit.box(s.steel, pier, -.24, centre, 4.2, .24, length)
  kit.box(s.planks, pier, -.065, -103.75, 13.6, .13, 15.5)
  kit.box(s.steel, pier, -.29, -103.75, 13.71, .33, 15.62)
  for (const side of [-1,1]) {
    const inner = pier + side*2
    const outer = pier + side*6.65
    addGlassCableRail(kit,p,inner,-4.72,inner,end,1.06,true,true,false)
    addGlassCableRail(kit,p,inner,end,outer,end,1.06,true,true,false)
    addGlassCableRail(kit,p,outer,end,outer,-111.35,1.06,true,true,false)
    kit.box(s.steel, inner, -.3, centre, .18,.52,length)
    kit.box(s.timberDark,inner-side*.121,.004,centre,.164,.018,length)
    kit.box(s.timberDark,outer-side*.121,.004,-103.75,.164,.018,15.42)
    kit.contactStrip(inner-side*.19,.014,centre,.38,length,side<0 ? Math.PI : 0)
    for (const z of [-10,-22,-34,-46,-58,-71,-90]) {
      kit.rod(s.concrete,[pier+side*1.48,-6.8,z],[pier+side*1.48,-.32,z],.35)
      kit.box(s.steel, pier+side*1.48, -.47,z,.9,.52,1.4)
      if (side === 1) kit.box(s.metal,pier,-.002,z,4.05,.006,.11)
      if (z!==-90 && z!==-71) addBollardLight(kit,p,inner-side*.16,0,z)
    }
  }
  for (const dx of [-5.6,0,5.6]) {
    for (const z of [-97,-103.8,-110.5]) {
      kit.rod(s.concrete,[pier+dx,-9,z],[pier+dx,-.45,z],.39)
      kit.rod(s.steel,[pier+dx,-2,z],[pier+dx,-.43,z],.43)
    }
  }
  addGlassCableRail(kit,p,pier-6.65,-111.35,pier+6.65,-111.35,1.06,true,true,false,false)
  const board = sign(768,148,ctx => {
    ctx.fillStyle = '#173948'
    ctx.fillRect(0,0,768,148)
    ctx.fillStyle = '#f0b843'
    ctx.fillRect(0,0,12,148)
    ctx.fillStyle = '#f6f4ed'
    ctx.font = `bold 52px ${FONT}`
    ctx.fillText('East River',35,68)
    ctx.font = `500 29px ${FONT}`
    ctx.fillText('Promenade   /   Midtown view',36,117)
    drawArrow(ctx,690,72,38,'up','#f0b843')
  }, { emissive: .26 })
  kit.box(s.steel,pier-2.2,.93,-5.55,.1,1.86,.1)
  kit.box(s.steel,pier-2.2,1.82,-5.55,1.22,.25,.09)
  kit.panel(board,pier-2.2,1.82,-5.50,1.19,.23)
}

function buildRooseveltIsland(p: Palette, signs: Signs) {
  const kit = new Architecture()
  const grass = new GrassSwayer()
  const groundY = -1.7
  const footY = -3.4
  const subH = Math.abs(footY)

  // 1. Track Bays, Operations Island & Rear (+Z) Return Machinery Substructure (grounded down to y=-3.4)
  kit.box(p.s.paving, -6.18, -0.14, 0, 8.44, 0.28, 7.50)
  kit.box(p.s.concrete, -6.18, -0.28 - (subH - 0.28) * 0.5, 0, 8.44, subH - 0.28, 7.50)
  kit.box(p.s.concrete, 2.3, -subH * 0.5, 6.70, 25.4, subH, 5.90)
  kit.box(p.s.concrete, 0.12, (-1.35 + footY) * 0.5, -0.35, 4.16, -1.35 - footY, 8.20)
  kit.box(p.s.concrete, 10.78, (-1.35 + footY) * 0.5, -0.35, 4.36, -1.35 - footY, 8.20)
  for (const tx of [0, 10.8]) kit.box(C.charcoal, tx, -1.33, -0.45, 0.50, 0.04, 7.6)
  for (const wx of [-1.93, 2.17, 8.63, 12.93]) kit.box(C.safetyYellow, wx, -0.68, -0.35, 0.04, 0.11, 7.4)

  kit.box(p.s.concrete, 5.4, -subH * 0.5, -0.30, 6.4, subH, 8.10)
  kit.box(p.s.paving, 5.4, 0.004, -0.30, 6.2, 0.016, 7.90)
  kit.box(p.s.concrete, 13.98, -subH * 0.5, -0.30, 2.04, subH, 8.10)
  for (const rx of [2.38, 8.42]) {
    kit.rod(C.safetyYellow, [rx, 1.04, -4.15], [rx, 1.04, 3.55], 0.025, 8)
    kit.rod(C.safetyYellow, [rx, 0.54, -4.15], [rx, 0.54, 3.55], 0.018, 6)
    for (let rz = -4.05; rz <= 3.56; rz += 1.90) kit.rod(p.s.steel, [rx, 0, rz], [rx, 1.06, rz], 0.026, 8)
  }

  kit.box(p.s.concrete, 5.4, 0.46, 0.45, 4.1, 0.92, 4.0)
  kit.box(p.s.steel, 5.4, 0.94, 0.45, 4.2, 0.06, 4.1)
  kit.box(p.s.steel, 5.4, 2.98, 0.45, 4.4, 0.28, 4.3)
  kit.box(p.s.light, 5.4, 2.80, 0.45, 2.7, 0.05, 0.22)
  kit.panel(p.s.glass, 5.4, 1.90, -1.53, 3.9, 1.84, Math.PI)
  kit.panel(p.s.glass, 3.38, 1.90, 0.45, 3.8, 1.84, -Math.PI / 2)
  kit.panel(p.s.glass, 7.42, 1.90, 0.45, 3.8, 1.84, Math.PI / 2)
  for (const mx of [3.38, 5.4, 7.42]) kit.box(p.s.steel, mx, 1.90, -1.53, 0.10, 1.90, 0.10)

  // The island drive is behind the cars, opposite the Manhattan layout.
  kit.box(p.s.steel, 2.3, 8.95, 6.60, 25.8, 0.26, 6.26)
  kit.box(C.cladSilver, 2.3, 8.78, 6.60, 25.4, 0.10, 6.08)
  kit.box(p.s.metal, 2.3, 9.10, 6.60, 25.86, 0.04, 6.30)
  for (const tz of [3.65, 6.60, 9.48]) {
    kit.beam(p.s.steel, [-10.4, 8.54, tz], [15.0, 8.54, tz], 0.30, 0.42)
  }
  kit.box(p.s.concrete, 2.3, 1.40, 9.52, 25.4, 2.80, 0.38)
  kit.box(C.cladSilver, 2.3, 4.55, 9.52, 25.4, 3.50, 0.30)
  kit.panel(p.s.glass, 2.3, 7.40, 9.52, 24.8, 2.15, Math.PI)
  for (let mx = -10.4; mx <= 15.05; mx += 3.175) {
    kit.box(p.s.steel, mx, 4.4, 9.52, 0.24, 8.8, 0.28)
  }
  for (const sx of [-10.35, 14.96]) {
    kit.box(p.s.concrete, sx, 1.40, 6.60, 0.36, 2.80, 5.90)
    kit.box(C.cladSilver, sx, 5.75, 6.60, 0.28, 5.90, 5.90)
  }
  driveVents(kit,p,-10.53,6.6)
  kit.box(p.s.red, 2.3, 2.86, 9.28, 24.2, 0.14, 0.08)
  for (const bx of [0, 10.8]) {
    addSignPanel(kit, p, signs.islandDockWall, bx, 3.85, 9.24, 4.30, 0.80, 0.09, Math.PI)
  }
  addBullwheelAssembly(kit, p, 0, 1)
  addBullwheelAssembly(kit, p, 10.8, 1)
  kit.box(p.s.steel, 5.4, 4.92, 5.20, 19.2, 0.16, 1.10)
  kit.rod(C.safetyYellow, [-4.1, 5.98, 4.68], [14.9, 5.98, 4.68], 0.024, 8)
  kit.rod(C.safetyYellow, [-4.1, 5.50, 4.68], [14.9, 5.50, 4.68], 0.018, 6)
  for (let cx = -4.0; cx <= 14.95; cx += 2.36) {
    kit.rod(C.safetyYellow, [cx, 4.96, 4.68], [cx, 5.98, 4.68], 0.022, 6)
  }
  for (let sz = -3.8; sz <= 3.4; sz += 0.60) {
    kit.box(p.s.metal, 14.92, 1.85, sz, 0.10, 3.70, 0.18)
  }
  kit.box(p.s.steel, 14.92, 3.74, -0.2, 0.18, 0.14, 7.6)

  // Arrival pavilion.
  const pavSlope = Math.atan2(1.06, 8.70)
  const pavY = (x: number) => 4.38 + (x + 10.95) * (1.06 / 8.70)
  for (const [rx, rz, w, d] of [
    [-6.60, -3.05, 8.75, 1.72],
    [-6.60, 3.05, 8.75, 1.72],
    [-3.32, 0, 2.22, 4.44],
    [-8.88, 0, 4.18, 4.44],
  ] as [number, number, number, number][]) {
    kit.box(C.cladSilver, rx, pavY(rx), rz, w, 0.10, d, 0, 0, pavSlope)
    kit.box(p.s.steel, rx, pavY(rx) + 0.13, rz, w + 0.04, 0.16, d + (rz ? 0.08 : 0), 0, 0, pavSlope)
  }
  const skyY = pavY(-5.6)
  for (const sz of [-2.2, 2.2]) kit.box(p.s.steel, -5.6, skyY + 0.22, sz, 2.42, 0.20, 0.12, 0, 0, pavSlope)
  for (const sz of [-0.74, 0.74]) kit.box(p.s.steel, -5.6, skyY + 0.26, sz, 2.38, 0.07, 0.06, 0, 0, pavSlope)
  kit.box(p.s.glass, -5.6, skyY + 0.28, 0, 2.38, 0.03, 4.36, 0, 0, pavSlope)
  for (const rz of [-3.68, -1.86, 0, 1.86, 3.68]) {
    kit.beam(p.s.steel, [-10.85, pavY(-10.85) - 0.12, rz], [-2.28, pavY(-2.28) - 0.12, rz], 0.15, 0.24)
    if (rz !== 0) {
      const lz = rz + (rz < 0 ? 0.18 : -0.18)
      kit.beam(p.s.light, [-9.8, pavY(-9.8) - 0.18, lz], [-2.8, pavY(-2.8) - 0.18, lz], 0.055, 0.035)
      p.lamps.push([-6.3,pavY(-6.3)-.22,lz,0xffe5b8,.113,.65])
    }
  }
  addSignPanel(kit, p, signs.islandBrowFascia, -11.02, 4.24, 0, 4.40, 0.72, 0.12, -Math.PI / 2)
  for (let rx = -9.6; rx <= 14.4; rx += 2.2) {
    kit.box(p.s.metal, rx, 9.10, 6.60, 0.06, 0.06, 6.10)
  }

  kit.box(p.s.stone, -6.28, 0.09, -3.68, 8.20, 0.18, 0.22)
  kit.contactStrip(-6.28, 0.004, -3.38, 0.36, 8.0, -Math.PI / 2)
  const rMullions = [-10.35, -8.30, -6.28, -4.26, -2.28]
  for (let i = 0; i < rMullions.length; i++) {
    const mx = rMullions[i]
    const h = pavY(mx) - 0.08
    kit.box(p.s.steel, mx, h * 0.5, -3.68, 0.12, h, 0.14)
    if (i < rMullions.length - 1) {
      const nx = rMullions[i + 1]
      const topY = pavY(mx) - 0.14
      kit.panel(p.s.glass, (mx + nx) * 0.5, (topY + 0.18) * 0.5, -3.68, nx - mx - 0.10, topY - 0.18, 0)
    }
  }

  // Main Street +Z NYC glazed ceramic subway-tile feature wall (z=+3.68), bench & route board
  kit.box(p.s.concrete, -6.28, 0.44, 3.68, 8.20, 0.88, 0.24)
  kit.box(p.s.steel, -6.28, 0.90, 3.65, 8.24, 0.04, 0.28)
  for (const tx of [-9.1, -6.6, -4.1]) {
    kit.box(p.tileWall, tx, 2.26, 3.64, 2.42, 2.70, 0.14)
  }
  kit.box(p.s.red, -6.28, 3.56, 3.56, 8.0, 0.10, 0.05)
  kit.panel(p.s.glass, -6.28, 4.35, 3.68, 7.9, 1.35, Math.PI)
  for (const mx of rMullions) kit.box(p.s.steel, mx, pavY(mx) * 0.5, 3.68, 0.14, pavY(mx), 0.18)
  kit.contactStrip(-6.28, 0.004, 3.36, 0.40, 8.0, Math.PI / 2)
  addUrbanBench(kit, p, -5.2, 0, 3.30, 2.4, Math.PI)
  addSignPanel(kit, p, signs.routeBoard, -5.2, 2.02, 3.52, 1.12, 1.40, 0.07, Math.PI)

  addPlatformEdge(kit, p, -3.65, 3.65)
  addFareGateBank(
    kit,
    p,
    signs,
    -8.50,
    signs.islandCityBoundTransom,
    signs.islandExitTransom,
    [-2.78, -1.72, 1.72, 2.78],
    3.66,
    pavY(-8.50) - 0.10,
  )
  addQueueStanchions(kit, p, [-6.55, -5.10, -3.65], -3.22)
  addQueueStanchions(kit, p, [-3.65, -2.75], 3.22)
  for (const qz of [-2.85, 2.85]) kit.box(p.s.metal, -4.85, 0.002, qz, 3.8, 0.003, 0.045)

  for (const side of [-1, 1]) {
    kit.box(p.s.steel, -10.35, 2.22, side * 1.88, 0.18, 4.44, 0.16)
    kit.panel(p.s.glass, -10.35, 1.65, side * 2.78, 1.62, 3.16, -Math.PI / 2)
    kit.box(p.s.steel, -10.35, 3.30, side * 2.78, 0.12, 0.12, 1.68)
  }
  kit.box(p.s.steel, -10.35, 3.30, 0, 0.22, 0.20, 3.92)
  kit.box(C.charcoal, -10.48, 0.002, 0, 0.36, 0.004, 3.40)
  for (const gx of [-10.60, -10.48, -10.36]) kit.box(p.s.metal, gx, 0.0045, 0, 0.032, 0.003, 3.34)
  // Animated NYC station clock mounted solidly to steel transom strut at exterior west pavilion flank
  kit.box(p.s.steel, -10.35, 2.86, 2.78, 0.14, 0.90, 0.12)
  const clock = addClock(kit, p, signs.clockFace, -10.50, 2.86, 2.78)

  // Terrace and opening to the river walk.
  kit.box(p.s.paving, -16.52, -0.14, 0, 12.26, 0.28, 9.70)
  kit.box(p.s.stone, -16.52, -0.34, 0, 12.42, 0.18, 9.88)
  kit.box(p.s.concrete, -16.52, -0.43 - (subH - 0.43) * 0.5, 0, 12.22, subH - 0.43, 9.68)
  for (let gx = -21.6; gx <= -11.6; gx += 2.5) {
    kit.box(C.curbDark, gx, 0.0015, 0, 0.045, 0.003, 9.2)
  }
  for (const gz of [-3.2, -1.6, 1.6, 3.2]) {
    kit.box(C.curbDark, -16.52, 0.0015, gz, 11.8, 0.003, 0.045)
  }
  kit.box(p.s.stone, -19.0, 0.002, 0, 2.6, 0.004, 2.6, 0, Math.PI / 4)
  kit.box(p.s.metal, -19.0, 0.0035, 0, 1.85, 0.003, 0.045)
  kit.box(p.s.metal, -19.0, 0.0035, 0, 0.045, 0.003, 1.85)

  kit.box(p.s.paving, -19.7, -0.14, 5.18, 3.10, 0.28, 0.72)
  kit.box(p.s.concrete, -19.7, -0.28 - (subH - 0.28) * 0.5, 5.18, 3.04, subH - 0.28, 0.70)
  addUrbanBench(kit, p, -19.7, 0, 5.14, 2.45, Math.PI)

  addGlassCableRail(kit, p, -22.52, -4.72, -22.52, 4.72, 1.02, true, true, true, true)
  addGlassCableRail(kit, p, -22.52, -4.72, -21, -4.72, 1.02, true, true, false, true)
  addGlassCableRail(kit, p, -17, -4.72, -10.42, -4.72, 1.02, true, true, true, true)
  addRiverWalk(kit, p)
  addGlassCableRail(kit, p, -22.52, 4.72, -21.22, 4.72, 1.02, true, true, false, true)
  addGlassCableRail(kit, p, -21.22, 5.46, -18.18, 5.46, 1.02, false, true, true, true)
  for (const ax of [-21.22, -18.18]) addGlassCableRail(kit, p, ax, 4.72, ax, 5.46, 1.02, false, true, false, false)
  addGlassCableRail(kit, p, -18.18, 4.72, -17.20, 4.72, 1.02, false, true, false, true)
  addGlassCableRail(kit, p, -13.00, 4.72, -10.42, 4.72, 1.02, true, true, true, true)
  addGlassCableRail(kit, p, -10.42, -4.72, -10.42, -3.68, 1.02, false, true, false, true)
  addGlassCableRail(kit, p, -10.42, 3.68, -10.42, 4.72, 1.02, false, true, true, false)
  kit.contactStrip(-22.24, 0.004, 0, 0.36, 9.2, 0)
  kit.contactStrip(-13.7, 0.004, -4.46, 0.36, 6.4, -Math.PI / 2)

  for (const bx of [-17.35, -12.85]) addBollardLight(kit, p, bx, 0, 4.55)

  // The skyline plaque sits beside the pier entrance.
  const pqX = -14.6, pqZ = -4.74, pqTilt = 0.48
  for (const ox of [-0.46, 0.46]) {
    kit.box(p.s.steel, pqX + ox, 1.02, pqZ, 0.065, 0.065, 0.11)
    kit.beam(p.s.steel, [pqX + ox, 1.05, pqZ], [pqX + ox, 1.13, pqZ - 0.06], 0.036, 0.036)
  }
  kit.box(p.s.bronze, pqX, 1.135, pqZ - 0.06, 1.26, 0.032, 0.34, pqTilt, 0, 0)
  const plaqueMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.30), signs.islandSkylinePlaque)
  plaqueMesh.position.set(pqX, 1.135 + 0.020 * Math.cos(pqTilt), pqZ - 0.06 + 0.020 * Math.sin(pqTilt))
  plaqueMesh.rotation.set(-(Math.PI / 2 - pqTilt), 0, 0)
  plaqueMesh.receiveShadow = true

  // 5. Broad Civic Granite Steps down to Roosevelt Island Ground (+Z side, x[-17.2, -13.0], y=0 -> -1.7m)
  const stepCount = 9
  const riser = Math.abs(groundY) / stepCount
  for (let i = 0; i < stepCount; i++) {
    const topY = -(i + 1) * riser
    const sz = 4.98 + i * 0.32
    kit.box(p.s.stone, -15.10, topY - 0.10, sz, 4.18, 0.20, 0.35)
    kit.box(p.s.concrete, -15.10, (topY - 0.20 + footY) * 0.5, sz, 4.16, (topY - 0.20) - footY, 0.34)
  }
  kit.box(p.s.stone, -15.10, groundY - 0.08, 8.18, 4.86, 0.16, 1.15)
  kit.box(p.s.concrete, -15.10, (groundY - 0.16 + footY) * 0.5, 8.18, 4.82, (groundY - 0.16) - footY, 1.12)
  for (const sx of [-17.32, -12.88]) {
    for (let k = 0; k < 3; k++) {
      const cTop = -k * (Math.abs(groundY) / 3)
      const cZ = 5.30 + k * 0.96
      kit.box(p.s.stone, sx, (cTop + footY) * 0.5, cZ, 0.34, cTop - footY, 1.02)
    }
    kit.beam(p.s.metal, [sx, 0.96, 4.80], [sx, groundY + 0.96, 7.66], 0.036, 0.038)
    for (const [hz, hy] of [[4.86, 0.0], [6.24, -0.82], [7.62, groundY]] as [number, number][]) {
      kit.rod(p.s.steel, [sx, hy, hz], [sx, hy + 0.96, hz], 0.024, 8)
    }
  }
  kit.beam(p.s.metal, [-15.10, 0.94, 4.88], [-15.10, groundY + 0.94, 7.66], 0.036, 0.038)
  for (const [hz, hy] of [[4.94, 0.0], [6.28, -0.82], [7.60, groundY]] as [number, number][]) {
    kit.rod(p.s.steel, [-15.10, hy, hz], [-15.10, hy + 0.94, hz], 0.024, 8)
  }

  // NYC Plaza Wayfinding Totem beside top of Main Street steps (outside |z|<4.35, at z=+5.06)
  kit.contactPad(-12.25, 0.005, 5.06, 0.56, 0.56)
  kit.box(p.s.steel, -12.25, 1.38, 5.06, 0.14, 2.76, 0.14)
  addSignPanel(kit, p, signs.islandPlazaBlade, -12.25, 2.08, 5.00, 1.24, 0.62, 0.08, Math.PI)

  for (const px of [-15.4, -12.0]) {
    kit.box(p.s.concrete, px, (-1.18 + footY) * 0.5, -5.36, 2.40, -1.18 - footY, 1.04)
    addPlanter(kit, p, grass, px, -1.18, -5.36, 2.24, 0.92, 0.56, 200 + Math.round(Math.abs(px)))
  }
  kit.box(p.s.concrete, -11.55, (-1.10 + footY) * 0.5, 5.42, 2.15, -1.10 - footY, 1.04)
  addPlanter(kit, p, grass, -11.55, -1.10, 5.42, 1.98, 0.90, 0.56, 240)

  const group = kit.finish()
  group.name = 'roosevelt-island-tram-station'
  const swayingGrass = grass.finish()
  group.add(...clock.hands, plaqueMesh, swayingGrass.mesh)
  group.position.set(-5.4, 7.2, 957)

  return {
    group,
    update(seconds: number, stationSeconds: number) {
      updateClock(clock, stationSeconds)
      swayingGrass.update(seconds)
    },
  }
}

function riversidePark(p: Palette, blueHour: THREE.IUniform<boolean>) {
  const kit = new Architecture()
  const planting = new GrassSwayer()
  // The low waterfront recreation building fronts the path beneath the bridge.
  const signboard = sign(1024,138,ctx => {
    ctx.fillStyle = '#244c47'
    ctx.fillRect(0,0,1024,138)
    ctx.font = `600 65px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fcf1d4'
    ctx.fillText('ISLAND TENNIS CLUB',512,93)
  })
  const stone = p.s.stone, steel = p.s.steel
  const clubhouse = new THREE.ShaderMaterial({
    uniforms: { blueHour },
    vertexShader: `
      varying vec2 pane;
      varying vec3 wall;
      void main() {
        pane = uv;
        wall = position;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform bool blueHour;
      varying vec2 pane;
      varying vec3 wall;
      void main() {
        if (!blueHour) discard;
        vec3 eye = cameraPosition-wall;
        vec2 room = vec2(wall.z,wall.y) - eye.zy/max(eye.x,.1)*2.9;
        float frame = smoothstep(.00,.055,min(pane.x,1.-pane.x));
        float column = smoothstep(.015,.046,abs(fract(room.x*.24)-.5));
        float blind = .5+.5*sin(floor(wall.z+.12)*5.02);
        vec3 tint = mix(vec3(1.,.77,.51),vec3(1.,.89,.76),blind);
        float bar = 1.-smoothstep(.06,.13,abs(room.y-8.38));
        float lit = .24+.41*smoothstep(5.96,8.37,room.y)+.48*bar;
        lit *= .45+.55*column;
        if (pane.y>blind*.47+.54) lit *= .57;
        gl_FragColor = vec4(tint*lit*frame,1.);
      }`,
  })
  kit.box(0x59463c,-48.95,7.05,923.62,.23,6.82,66.4)
  kit.box(0xb5a794,-48.78,10.58,923.62,.59,.28,66.65)
  for (let i=0; i<13; i++) {
    const z=893.32+i*5.06
    const base = i === 3 ? 5.15 : 5.71
    kit.box(0x986847,-48.69,7.2,z-2.47,.45,6.64,.36)
    kit.box(0x364041,-48.75,7.69,z,.15,3.83,4.64)
    for (const dz of [-1.65,-.55,.55,1.65]) {
      const tint = i===9 || (dz>0 && i%4===0) ? 0x956a45 : i%3 ? 0x1a3036 : 0x1f282b
      kit.box(tint,-48.65,7.62,z+dz,.07,3.36,1.)
      kit.box(0x466166,-48.60,6.46,z+dz,.021,.91,1)
      kit.box(C.curbDark,-48.58,6.91,z+dz,.025,.057,1)
      kit.box(0xbca787,-48.60,9.012,z+dz,.021,.5,1)
      kit.box(0x364146,-48.58,9.095,z+dz,.03,.32,1)
      if (i%3 || i === 9) kit.panel(clubhouse,-48.56,7.86,z+dz,1,1.8,Math.PI/2)
      if (i===10) kit.box(p.s.metal,-48.46,6.9,z+dz*.78,.05,.72,.047)
      kit.panel(p.s.glass,-48.54,7.62,z+dz,1,3.36,Math.PI/2)
    }
    kit.box(steel,-48.56,8.81,z,.11,.094,4.57)
    kit.box(stone,-48.57,5.90,z,.47,.17,4.61)
    kit.box(steel,-48.56,9.58,z,.33,.14,4.63)
    if (i === 4 || i===6 || i===8 || i===10 || i===11) {
      const cloth = i>=10 ? 0x3b6759 : 0x996644
      kit.box(cloth,-47.71,9.14,z,2.1,.09,4.59,0,0,-.32)
      kit.box(cloth,-46.73,8.72,z,.08,.21,4.59)
      for (const dz of [-2,2]) kit.beam(steel,[-48.56,8,z+dz],[-46.76,8.82,z+dz],.044)
      p.lamps.push([-47.4,8.75,z,0xffbc70,.147,.98])
    }
    if (i===3 || i===6 || i===8) {
      addPlanter(kit,p,planting,-47.47,base-.13,z,1.17,3.73,.78,912+i)
    }
  }
  kit.box(stone,-46.03,5.12,940,5.88,1.04,33.68)
  kit.box(p.s.paving,-46.03,5.67,940,5.92,.075,33.77)
  addSignPanel(kit,p,signboard,-48.43,10.03,946.45,7.33,.89,.14,Math.PI/2)
  for (const [x,y,z,a] of [[-38.64,5.48,920.3,1.31],[-36.43,5.5,931.5,1.51],
    [-8.08,5.50,934.3,-1.25],[4.7,5.49,920.25,2.82],[-15.1,5.5,946.85,-1.7]]) {
    kit.box(p.s.stone,x,y-.09,z,2.95,.21,1.39,0,a)
    addUrbanBench(kit,p,x,y+.02,z,2.36,a)
  }
  for (const [x,y,z] of [[-39.1,5.47,918],[-32.3,5.5,943],[-33.1,5.5,929],
    [-13.1,5.5,938],[-9.2,5.5,927],[5,5.49,915],[-11,3.99,892],[-39.8,4.04,890.5]]) {
    addPlazaLamp(kit,p,x,y-.07,z,4.03)
  }
  for (let i=0;i<5;i++) {
    const x = 17.5, z = 928+i*1.3
    kit.contactPad(x,5.52,z,.96,.28)
    for (const end of [-.4,.4]) kit.rod(p.s.steel,[x+end,5.43,z],[x+end,6.26,z],.044)
    kit.rod(p.s.steel,[x-.426,6.26,z],[x+.426,6.26,z],.043)
  }
  addBicycle(kit,-32.66,5.52,943.3,.68,0x24617c)
  addBicycle(kit,17.41,5.49,928.46,.53,0xac5735)
  addBicycle(kit,17.68,5.49,931.02,1.33,0x2d4751)
  addBicycle(kit,17.78,5.49,933.57,1.84,0x457989)
  const group = kit.finish()
  const border = planting.finish()
  group.add(border.mesh)
  return {
    group,
    update(seconds: number) {
      border.update(seconds)
    },
  }
}

export async function createTramStops(blueHour: THREE.IUniform<boolean>) {
  const surfaces = await loadSurfaces()
  surfaces.planks = decking(surfaces,'z',0xd6d1bf)
  wornPaving(surfaces)
  const palette = makePalette(surfaces)
  const signs = makeSigns()

  const plaza: Lamp[] = [], terrace: Lamp[] = [], lamps: Lamp[] = []
  const manhattan = buildManhattan({ ...palette, lamps: plaza }, signs)
  const island = buildRooseveltIsland({ ...palette, lamps: terrace }, signs)
  const park = riversidePark({ ...palette, lamps }, blueHour)
  for (const [stop, local] of [[manhattan,plaza],[island,terrace]] as const) {
    const anchor = stop.group.position
    for (const [x,y,z,color,radius,gain] of local) {
      lamps.push([x+anchor.x,y+anchor.y,z+anchor.z,color,radius,gain])
    }
  }

  const group = new THREE.Group()
  group.name = 'nyc-tram-stops'
  group.add(manhattan.group, island.group, park.group, halos(lamps,blueHour))

  // Only the near station needs local light on passengers and brushed steel.
  const canopy = new THREE.SpotLight(0xffdfb8,0,9.5,1.25,.79)
  const platform = new THREE.SpotLight(0xffeed4,0,10,1.18,.84)
  group.add(canopy,canopy.target,platform,platform.target)

  let lastSeconds = Number.NaN
  let lastStationSeconds = Number.NaN
  function update(seconds: number, stationSeconds: number, eye: THREE.Vector3) {
    park.group.visible = eye.z > 610
    const onIsland = eye.z > 480
    const station = onIsland ? island : manhattan
    const range = Math.abs(eye.z-station.group.position.z)
    const fade = blueHour.value ? 1-THREE.MathUtils.smoothstep(range,285,445) : 0
    canopy.position.set(onIsland ? -12.1 : -11.62,3.42,0).add(station.group.position)
    platform.position.set(-5.94,onIsland ? 4.38 : 6.28,.19).add(station.group.position)
    canopy.target.position.copy(canopy.position)
    canopy.target.position.y -= 3.42
    platform.target.position.copy(platform.position)
    platform.target.position.y -= 4.4
    canopy.intensity = fade*16.5
    platform.intensity = fade*(onIsland ? 24 : 45)
    if (seconds === lastSeconds && stationSeconds === lastStationSeconds) return
    lastSeconds = seconds
    lastStationSeconds = stationSeconds
    if (eye.z < 450) manhattan.update(seconds, stationSeconds)
    if (eye.z > 505) island.update(seconds, stationSeconds)
    if (park.group.visible) park.update(seconds)
    palette.signalGreen.emissiveIntensity = seconds === 0 ? 0.85 : 0.85 + 0.14 * Math.sin(seconds * 2.2)
  }

  update(0, routes.nyc.start, manhattan.group.position)
  return { group, update, lamps, surfaces, showFare:signs.showFare,
    manhattan:manhattan.group, island:island.group, park:park.group }
}
