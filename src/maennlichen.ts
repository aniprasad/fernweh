import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Architecture, decking, type Surfaces, sign } from './architecture'
import { placeStation } from './lift'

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
  kit.box(s.timber, mx, 1.032, mz, len + 0.06, 0.065, 0.123, 0, yaw)
  kit.box(s.steel, mx, 0.986, mz, len + 0.04, 0.032, 0.073, 0, yaw)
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

function terraceSoil(map: THREE.Texture) {
  const soil = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: .012, roughness: .97, envMapIntensity: .52 })
  soil.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 ground = texture2D(map,vMapUv).rgb;
      vec2 metres = vMapUv*2.;
      float edge = min(metres.y,2.15-metres.y);
      float earth = smoothstep(.29,.83,ground.b+.21*sin(metres.x*2.1+sin(metres.y*4.)));
      vec3 moss = vec3(.069,.111,.031)*(.37+1.31*ground.r);
      vec3 gravel = vec3(.122,.098,.066)*(.27+1.46*ground.g);
      diffuseColor.rgb *= mix(moss,gravel,earth)*mix(.47,1.,smoothstep(0.,.16,edge));
    `)
  }
  const geo = new THREE.PlaneGeometry(13.8,2.15).rotateX(-Math.PI/2)
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i,uv.getX(i)*6.9,uv.getY(i)*1.075)
  const mesh = new THREE.Mesh(geo,soil)
  mesh.position.set(-17.4,-.31,3.48)
  mesh.receiveShadow = true
  return mesh
}

function buildAlpineRocks(map: THREE.Texture): THREE.Mesh {
  const rand = seeded(2230)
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
  const outcrops = placements.length
  for (let i = 0; i < 154; i++) {
    const [x,,z] = placements[i%outcrops]
    const r = .023+.084*rand()**2
    const cx = THREE.MathUtils.clamp(x+1.64*(rand()-.5),-24.18,-10.65)
    const cz = THREE.MathUtils.clamp(z+1.70*(rand()-.5),2.57,4.34)
    placements.push([cx,-.315,cz,r,r*(.43+.32*rand()),r*(.61+.37*rand())])
  }
  const parts: THREE.BufferGeometry[] = []
  for (const [cx, cy, cz, sx, sy, sz] of placements) {
    const g = new THREE.IcosahedronGeometry(1, sx < .15 ? 0 : 1)
    const pos = g.getAttribute('position')
    const p1 = rand() * TAU; const p2 = rand() * TAU
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i); const vy = pos.getY(i); const vz = pos.getZ(i)
      const facet = 1 + 0.18 * Math.sin(vx * 3.7 + p1) * Math.cos(vz * 3.3 + p2) + 0.10 * Math.cos(vy * 4.2 + p1)
      const flatTop = vy > 0.45 ? 0.88 : 1.0
      pos.setXYZ(i, vx * sx * facet, vy * sy * facet * (vy < 0 ? 0.45 : flatTop), vz * sz * facet)
    }
    g.rotateY(rand() * TAU); g.translate(cx, cy, cz); g.computeVertexNormals()
    const norm = g.getAttribute('normal'), uv = g.getAttribute('uv')
    const colors = []
    const tint = .78+.30*rand()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      const top = Math.abs(norm.getY(i)) > .62
      const side = !top && Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i))
      uv.setXY(i,p1+(side ? z : x)/12.66,p2+(top ? z : -y+.21*x)/12.66)
      const ao = tint*(.41+.59*THREE.MathUtils.smoothstep(y,-.32,-.31+sy*.72))
      colors.push(ao,ao*.985,ao*.91)
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    parts.push(g)
  }
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Cannot merge alpine rocks.')
  const material = new THREE.MeshStandardMaterial({
    map, normalMap: map, vertexColors: true, roughness: .91, envMapIntensity: .65,
  })
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 seam = texture2D(map,vMapUv).rgb;
      float lichen = (1.-smoothstep(.13,.38,seam.r))*smoothstep(.37,.71,seam.g);
      diffuseColor.rgb *= mix(vec3(.48),vec3(.38,.43,.21),lichen)*seam.r*seam.r;
    `).replace('#include <normal_fragment_maps>', `
      vec2 slope = (seam.gb-.5)*vec2(1.26,-1.26);
      normal = normalize(tbn*vec3(slope,sqrt(max(.18,1.-dot(slope,slope)))));
    `)
  }
  const mesh = new THREE.Mesh(merged,material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function buildAlpineFlora(herbs: THREE.Texture, time: THREE.IUniform<number>) {
  const rand = seeded(4158)
  const map = herbs.clone()
  map.colorSpace = THREE.SRGBColorSpace
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], index: number[] = []
  for (let i = 0; i < 372; i++) {
    const x = -24.1+13.4*rand(), z = 2.62+1.68*rand()
    const lush = .5+.5*Math.sin(x*1.9+2.16*Math.sin(z*4.1))
    const h = .18+.16*rand()+.13*lush
    const a = rand()*TAU
    for (let k = 0; k < 2; k++) {
      const c = Math.cos(a+k*1.69), s = Math.sin(a+k*1.69)
      const row = k === 0 && rand() < .58*lush ? .5 : 0
      const v = pos.length/3
      for (const t of [0,1]) for (const side of [-1,1]) {
        const width = h*(.51+.19*t)*side
        pos.push(x+width*c-.26*h*t*s, -.33+t*h, z+width*s+.26*h*t*c)
        uv.push(.25+k*.5+side*.244,row+.494-t*.488)
        const gain = (.59+.58*t)*(.88+.22*lush)
        colors.push(.83*gain,gain,.92*gain)
      }
      index.push(v,v+1,v+2,v+2,v+1,v+3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const foliage = new THREE.MeshStandardMaterial({
    map, vertexColors: true, alphaTest: .32, alphaToCoverage: true, roughness: .9, side: THREE.DoubleSide,
    emissiveMap: map, emissive: 0x596130, envMapIntensity: .77,
  })
  foliage.onBeforeCompile = shader => {
    shader.uniforms.breeze = time
    shader.vertexShader = 'uniform float breeze;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float gust = sin(.78*breeze+.32*position.x+.17*position.z);
      float ripple = sin(1.32*breeze+1.8*position.x-1.7*position.z);
      transformed.xz += (position.y+.33)*vec2(.034*ripple,-.106*gust-.041*ripple);
    `)
  }
  const mesh = new THREE.Mesh(geometry,foliage)
  mesh.receiveShadow = true
  return mesh
}

// Loaded with the nearby meadow so the planter shares its scans and wind clock.
export function alpineTerrace(herbs: THREE.Texture, sward: THREE.Texture, limestone: THREE.Texture, time: THREE.IUniform<number>) {
  const terrace = new THREE.Group()
  terrace.add(terraceSoil(sward), buildAlpineRocks(limestone), buildAlpineFlora(herbs,time))
  placeStation(terrace,'Männlichen')
  return terrace
}

function cliffSupports(kit: Architecture, s: Surfaces) {
  // Recess the foundations into the slope. The inclined guides follow the
  // last span on either side of each well, never crossing a car's envelope.
  for (const [x, width, top] of [[-5.3,6.2,-.22],[5.4,6.3,-.12],[14.05,2,0]]) {
    kit.box(s.concrete,x,(top-1)/2,.05,width,1+top,7.1)
    kit.box(s.steel,x,-1.04,.05,width+.14,.23,7.22)
    kit.box(s.timber,x,(top-.75)/2,-3.55,width,.75+top,.18)
    kit.box(s.red,x,-.85,-3.57,width,.14,.1)
    kit.box(s.concrete,x,-8.97,1.7,width-.42,15.94,3.8)
    kit.box(s.stone,x,-12.86,.94,width-.28,10.1,5.32)
    for (const side of [-1,1]) {
      const edge = x+side*(width/2-.27)
      kit.beam(s.steel,[edge,-7.93,-1.48],[edge,-1.04,-3.21],.39,.47)
      kit.beam(s.steel,[edge,-4.18,-2.43],[edge,-1.04,2.54],.32,.39)
      kit.beam(s.light,[edge+side*.16,-4.09,-2.29],[edge+side*.16,-1.18,2.31],.075,.075)
      if (width>3) kit.beam(s.steel,[x+side*.37,-7.93,-1.48],[edge,-1.04,-3.21],.32,.38)
    }
  }
  kit.box(s.concrete,3.35,-3.75,6.3,23.5,7.5,5.8)
  for (const x of [0,10.8]) {
    kit.box(s.stone,x,-3.8,3.34,4.5,7.6,.16)
    kit.box(s.steel,x,-.43,3.26,4.69,.86,.18)
    kit.box(s.red,x,-.29,3.16,4.64,.14,.04)
    for (const side of [-1,1]) {
      kit.beam(s.steel,[x+side*.2,-4.65,3.27],[x+side*1.88,-.83,3.27],.26,.33)
    }
  }
}

function driveGallery(kit: Architecture, s: Surfaces) {
  // Keep a band of daylight visible through the machinery as the car rises.
  kit.box(s.concrete,6.4,.48,9.1,17.3,.96,.32)
  kit.panel(s.glass,6.4,2.62,9.1,17.2,3.36,Math.PI)
  kit.box(s.timberDark,6.4,6.75,9.1,17.3,4.9,.32)
  kit.box(s.timber,6.4,.97,9.04,17.3,.12,.47)
  for (const x of [-1.05,1.05,5.4,9.75,11.85,14.02]) {
    kit.box(s.steel,x,2.62,9.1,.11,3.42,.2)
  }
  kit.box(s.steel,6.4,4.48,7.28,17.3,.34,3.57)
  kit.box(s.timber,6.4,4.25,7.33,17.24,.13,3.37)
  for (const x of [-2.17,2.38,8.42,13.18,14.82]) {
    kit.beam(s.steel,[x,1.24,8.94],[x,4.35,5.63],.21,.32)
    kit.box(s.steel,x,5.17,5.56,.07,1.1,.07)
  }
  for (const y of [5.18,5.69]) kit.rod(0xddab33,[-2.17,y,5.56],[14.82,y,5.56],.032)
  for (const x of [0,10.8]) kit.box(s.light,x,4.16,5.84,3.76,.06,.11)
}

export function createMaennlichen(s: Surfaces) {
  const kit = new Architecture()
  const signs = createSigns()
  const brass = s.bronze
  const rubber = 0x202325
  const opticalLens = 0x101d28

  // 1. Track hall, central island & drive bay (Tracks 1 & 2 clear within x +/-2.08, y=-9..8.6 for z<=+3.1)
  cliffSupports(kit, s)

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
  kit.box(s.paving, 5.4, -0.06, -0.025, 6.2, 0.12, 6.85)
  kit.box(s.concrete,5.4,.46,1.89,4.6,.92,2.22)
  kit.box(s.concrete,5.4,.46,-1.39,4.6,.92,.42)
  kit.box(s.steel,5.4,.94,-1.37,4.68,.06,.62)
  for (const side of [-1,1]) {
    kit.box(s.concrete,5.4+side*2.09,.46,-.2,.42,.92,2)
    kit.box(s.steel,5.4+side*2.03,.94,-.13,.62,.06,1.89)
  }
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
  driveGallery(kit, s)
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
  kit.box(s.timberDark,-8.38,2.24,6.29,.09,2.46,5.24)
  for (let i=0;i<13;i++) kit.box(s.timber,-8.56,2.24,3.82+i*.41,2.48,.35,.13,0,0,Math.PI/2)
  kit.box(s.steel,-8.52,3.55,6.29,.64,.18,5.6)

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
  // Put the rooflight on the sunny side of the pitch. At 08:15 its
  // light falls across the walking line rather than out past the glass.
  for (const [rx, rz, w, d] of [[-5.46,-1.4,6.66,4.12], [-5.46,3.28,6.66,.76], [-2.67,1.78,1.05,2.24], [-8.45,1.78,.62,2.24]]) {
    kit.box(s.timber, rx, hallRoofY(rx) + 0.02, rz, w, 0.12, d, 0, 0, hallSlope)
    kit.box(s.steel, rx, hallRoofY(rx) + 0.16, rz, w + 0.04, 0.14, d, 0, 0, hallSlope)
  }
  for (let i=0; i<=4; i++) {
    const x = -8.14+i*1.24
    kit.box(s.timber,x,hallRoofY(x)-.07,1.78,.125,.29,2.26)
    kit.box(s.steel,x,hallRoofY(x)+.15,1.78,.084,.18,2.27)
  }
  kit.box(s.glass,-5.66,hallRoofY(-5.66)+.18,1.78,5.02,.03,2.24,0,0,hallSlope)
  for (const rz of [-3.02, -1.28, .66, 2.9]) {
    kit.beam(s.timber, [-8.55, 4.38, rz], [-2.26, 5.27, rz], 0.16, 0.26)
    kit.beam(s.light, [-8.0, 4.32, rz], [-2.7, 5.07, rz], .053, .035)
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
  kit.box(s.timberDark,-6.42,1.97,3.426,3.57,2.19,.075)
  kit.box(s.timber,-6.46,3.15,3.12,3.79,.22,.76)
  for (const x of [-8.15,-4.59]) {
    const height = hallRoofY(x)
    kit.box(s.timber,x,height/2,3.25,height,.23,.44,0,0,Math.PI/2)
    kit.box(s.steel,x,.12,3.25,.26,.24,.46)
  }
  kit.box(s.light,-6.36,3.026,2.82,3.28,.035,.056)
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
  kit.box(s.steel, -6.08, 2.1, 3.37, 2.72, 1.42, 0.055)
  kit.box(s.metal, -6.08, 2.82, 3.35, 2.74, 0.025, 0.08)
  kit.panel(signs.wallBoard, -6.08, 2.1, 3.34, 2.6, 1.3, Math.PI)
  kit.box(s.steel, -3.35, 2.45, 2.97, 1.28, 0.62, 0.055)
  kit.panel(signs.departure, -3.35, 2.45, 2.94, 1.18, 0.52, Math.PI)

  // Lift the header clear of the ridge line seen through the open car.
  for (const dz of [-1.66, 1.66]) {
    kit.contactPad(-8.25, .004, dz, .62, .54)
    kit.box(s.timber,-8.25,2.26,dz,4.52,.34,.215,0,0,Math.PI/2)
    kit.box(s.steel,-8.25,.14,dz,.38,.28,.26)
    kit.beam(s.timber,[-8.25,2.79,dz],[-8.25,3.68,dz*.47],.21,.22)
    kit.beam(s.timber,[-8.34,2.74,dz],[-10.34,3.94,dz],.19,.22)
  }
  kit.box(s.timber,-8.25,3.68,.14,.31,.34,6.48)
  kit.panel(s.glass,-8.25,4.15,0,6.0,.64,-Math.PI/2)
  for (const dz of [-2.36, 2.36]) {
    kit.panel(s.glass, -8.25, 1.76, dz, 1.36, 3.52, -Math.PI / 2)
    // Subtle Swiss architectural glass safety manifestation bars
    for (const my of [1.05, 1.52]) kit.box(s.metal, -8.25, my, dz, 0.018, 0.024, 1.32)
  }
  for (const dz of [-2.2, 2.2]) {
    kit.box(s.metal, -8.32, 1.76, dz, 0.04, 3.52, 0.04)
    kit.box(rubber, -8.32, 1.76, dz - Math.sign(dz) * 0.026, 0.026, 3.51, 0.018)
    kit.box(s.steel, -8.32, 0.06, dz, 0.04, 0.12, 0.92)
  }
  kit.box(s.steel,-8.25,3.68,0,.39,.54,2.68)
  kit.panel(signs.exitWayfinding,-8.047,3.68,0,2.6,.48,Math.PI/2)
  kit.panel(signs.returnWayfinding,-8.453,3.68,0,2.6,.48,-Math.PI/2)

  // 3. Breezeway canopy (front Männlichen 2 230 m fascia facing -X) & timber skywalk
  kit.box(s.timber, -9.4, 4.04, 0.0, 2.25, 0.12, 4.4)
  kit.box(s.steel, -9.4, 4.18, 0.0, 2.35, 0.16, 4.52)
  kit.box(s.metal, -9.4, 4.27, 0.0, 2.39, 0.025, 4.56)
  kit.box(s.steel, -10.52, 4.3, 0.0, 0.14, 0.68, 4.22)
  kit.panel(signs.stationBrow, -10.6, 4.3, 0.0, 4.12, 0.6, -Math.PI / 2)
  kit.box(s.steel, -9.35, 3.98, 0.0, 0.16, 0.03, 2.88)
  kit.box(s.light, -9.35, 3.965, 0.0, 0.09, 0.022, 2.78)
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
  // Lengthwise planks on the bridge open onto wider transverse courses.
  const bridge = decking(s,'x',0xf3cea7)
  const lookout = decking(s,'z',0xf3ddc3)
  kit.box(bridge, walkMidX, -0.035, 0.0, 3.72, 0.07, walkLen, 0, Math.PI / 2)
  for (const side of [-1, 1]) {
    kit.box(s.timber, walkMidX, -0.035, side * 1.96, walkLen, 0.07, 0.2)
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
  kit.box(lookout, deckMidX, -0.035, 0.0, 11.12, 0.07, deckLenX - 0.44, 0, Math.PI / 2)
  for (const ex of [-36.38, -25.26]) kit.box(s.timber, ex, -0.035, 0.0, 11.56, 0.07, 0.22, 0, Math.PI / 2)
  for (const ez of [-5.67, 5.67]) kit.box(s.timber, deckMidX, -0.035, ez, deckLenX - 0.44, 0.07, 0.22)
  // Flush dark-steel expansion joint plate where timber skywalk meets cantilevered panorama deck
  kit.box(s.steel, -25.14, 0.002, 0.0, 0.095, 0.004, 3.74)
  // Soft perimeter contact strips along lookout deck railings
  kit.contactStrip(-36.17, 0.004, 0.0, 0.36, 11.2, 0)
  for (const side of [-1, 1]) {
    kit.contactStrip(deckMidX, 0.004, side * 5.47, 0.36, deckLenX - 0.2, side > 0 ? Math.PI / 2 : -Math.PI / 2)
  }
  kit.box(lookout, -24.86, -0.035, 3.75, 0.62, 0.07, 2.66)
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
  kit.box(s.concrete, -17.4, -4.68, 3.45, 14.2, 8.64, 2.45)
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
  group.add(guideMesh, poleMesh, flag)
  return { group, update }
}
