import * as THREE from 'three'
import { Architecture, loadSurfaces, sign, type Surfaces } from './architecture'
import { createPassengerCar } from './cabin'
import { routes, type Journey } from './journey'
import { createLift, parkAtUrca, rioLower, rioUpper } from './lift'
import { createPraia } from './praia'
import { stationClock, stationLights } from './rioFixtures'
import type { RioLight } from './rioLight'
import { summitRise, urcaDeck } from './rioWalk'
import { bystanders, trail, type BystanderSite } from './walkers'

type Site = [x: number, y: number, z: number]
const green = 0x135749, dark = 0x183932, cream = 0xf1ebd7, brass = 0xf6b842
const slate = 0x384845, silver = 0xb9c3ba, wood = 0x975b34
const halfTurn = Math.PI, quarterTurn = Math.PI / 2
const { from: praia, via: urca, to: peak } = routes.rio

function board(title: string, subtitle: string, number = '') {
  return sign(1024, 232, ctx => {
    ctx.fillStyle = '#073e35'
    ctx.fillRect(0, 0, 1024, 232)
    ctx.fillStyle = '#f9b63c'
    ctx.fillRect(0, 222, 1024, 10)
    ctx.beginPath()
    ctx.arc(111, 109, 71, 0, 2 * Math.PI)
    ctx.fill()
    ctx.fillStyle = '#143d34'
    ctx.textAlign = 'center'
    if (number) {
      ctx.font = 'bold 75px Inter, Arial'
      ctx.fillText(number, 111, 136)
    } else {
      ctx.strokeStyle = '#143d34'
      ctx.lineWidth = 14
      ctx.beginPath()
      ctx.moveTo(111, 66)
      ctx.lineTo(111, 149)
      ctx.moveTo(72, 107)
      ctx.lineTo(111, 65)
      ctx.lineTo(150, 107)
      ctx.stroke()
    }
    ctx.textAlign = 'left'
    ctx.fillStyle = '#fff6dd'
    ctx.font = 'bold 81px Inter, Arial'
    ctx.fillText(title, 221, 115, 773)
    ctx.fillStyle = '#c2e2cc'
    ctx.font = '500 35px Inter, Arial'
    ctx.fillText(subtitle, 225, 174, 757)
  }, { emissive: .33, metalness: .04 })
}

function lineMap() {
  return sign(1536,560,ctx => {
    ctx.fillStyle = '#ecdfbc'
    ctx.fillRect(0,0,1536,560)
    ctx.fillStyle = '#153d35'
    ctx.font = 'bold 52px Inter, Arial'
    ctx.fillText('Morro da Urca',54,78)
    ctx.font = '500 26px Inter, Arial'
    ctx.fillText('CONEXÃO   /   220 m',56,123)
    ctx.fillStyle = '#e8923d'
    ctx.beginPath()
    ctx.arc(1031,175,104,0,Math.PI*2)
    ctx.fill()
    ctx.fillStyle = '#9cbaab'
    ctx.beginPath()
    ctx.moveTo(0,420)
    for (let x=0;x<=1536;x+=4) ctx.lineTo(x,335+51*Math.sin(.011*x)+7*Math.sin(.067*x))
    ctx.lineTo(1536,460); ctx.lineTo(0,460); ctx.fill()
    ctx.fillStyle = '#297b79'
    ctx.fillRect(0,351,1536,132)
    ctx.fillStyle = '#174d3c'
    ctx.beginPath()
    ctx.moveTo(0,393)
    ctx.bezierCurveTo(380,430,412,427,541,276)
    ctx.bezierCurveTo(607,194,736,209,833,276)
    ctx.bezierCurveTo(1054,425,1064,378,1176,170)
    ctx.bezierCurveTo(1228,75,1337,72,1398,233)
    ctx.quadraticCurveTo(1445,375,1536,396)
    ctx.lineTo(1536,490); ctx.lineTo(0,490); ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = '#0b302e'
    ctx.beginPath()
    ctx.moveTo(223,344);ctx.quadraticCurveTo(430,300,627,194)
    ctx.lineTo(785,194);ctx.quadraticCurveTo(1100,155,1280,71)
    ctx.stroke()
    ctx.fillStyle = '#ffc441'
    ctx.font = 'bold 25px Inter, Arial'
    ctx.textAlign = 'center'
    for (const [x,y,label] of [[223,344,praia],[705,194,urca],[1280,71,peak]] as const) {
      ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fill();ctx.stroke()
      ctx.fillStyle = '#fff4dd'
      ctx.fillText(label,x,453)
      ctx.fillStyle = '#ffc441'
    }
  }, { emissive: .22, roughness: .8, metalness: 0 })
}

// A tileable calçada portuguesa. Each small stone follows the wave rather
// than stamping the motif over a regular square grid.
function mosaic() {
  const pavement = sign(512, 512, ctx => {
    ctx.fillStyle = '#867d6e'
    ctx.fillRect(0, 0, 512, 512)
    const wave = (x: number) => Math.sin(x * Math.PI / 256) * 56
    for (let row = -6; row < 38; row++) {
      for (let col = -1; col <= 32; col++) {
        const x = 16 * col + (row % 2 ? 8 : 0)
        const y = 16 * row
        const tint = Math.round((Math.sin(col * 42 + row * 57) + 1) * 10)
        const v = (row + 32) % 16 < 6 ? 39 + tint : 194 + tint
        ctx.fillStyle = `rgb(${v + 7},${v + 5},${v - 3})`
        ctx.beginPath()
        ctx.moveTo(x, y + wave(x))
        ctx.lineTo(x + 15, y + wave(x + 15))
        ctx.lineTo(x + 15, y + 15 + wave(x + 15))
        ctx.lineTo(x, y + 15 + wave(x))
        ctx.fill()
      }
    }
  }, { emissive: 0, metalness: 0, roughness: .88 })
  const map = pavement.map!
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(5, 5)
  pavement.bumpMap = map
  pavement.bumpScale = .008
  return pavement
}

function rail(k: Architecture, a: Site, b: Site) {
  const [x, y, z] = a
  const dx = b[0] - x, dy = b[1] - y, dz = b[2] - z
  const bays = Math.ceil(Math.hypot(dx, dz) / 1.65)
  for (let i = 0; i <= bays; i++) {
    const t = i / bays, px = x + dx * t, py = y + dy * t, pz = z + dz * t
    k.box(slate, px, py + .55, pz, .052, 1.1, .052)
    k.box(silver, px, py + .036, pz, .135, .076, .135)
  }
  for (const h of [.17, .38, .59, .8, 1.03]) {
    k.beam(silver, [x,y+h,z], [b[0],b[1]+h,b[2]], h > 1 ? .037 : .014)
  }
  k.rod(dark, [x,y+1.105,z], [b[0],b[1]+1.105,b[2]], .045)
}

function bench(k: Architecture, x: number, y: number, z: number) {
  for (const s of [-1,1]) {
    k.box(slate, x, y+.2, z+s*.89, .46, .4, .08)
    k.box(slate, x+.24, y+.61, z+s*.89, .06, .69, .085)
  }
  for (let i = 0; i < 5; i++) {
    k.box(i%2 ? wood : 0xaa6a3c, x-.24+i*.105, y+.43, z, .095, .055, 2.35)
    if (i < 3) k.box(wood, x+.23, y+.61+i*.12, z, .055, .101, 2.35)
  }
  k.contactPad(x,y+.006,z,1.32,3.3)
}

// Bent, folded leaves for the close planters, where the hillside tree
// sprites would turn visibly with the passenger's head.
function planters(k: Architecture, sites: Site[]) {
  const points: number[] = [], colors: number[] = [], indices: number[] = []
  for (const [x, y, z] of sites) {
    k.rod(0x9e5032, [x,y,z], [x,y+.59,z], .48, 16)
    k.rod(0xbc6c47, [x,y+.52,z], [x,y+.63,z], .525, 16)
    k.rod(0x3b3826, [x,y+.63,z], [x,y+.64,z], .45, 16)
    k.contactPad(x,y+.01,z,1.85,1.85)
    for (let i = 0; i < 33; i++) {
      const angle = x + z + i * 2.4, dx = Math.sin(angle), dz = Math.cos(angle)
      const spread = .35 + .75 * (i/33)
      const h = 1.13 + .27*Math.cos(33*angle) - spread*.41
      const tint = new THREE.Color([0x44762a,0x235035,0x638a2d,0x27633f,0x74993f][i%5])
      for (let j = 0; j <= 7; j++) {
        const t = j / 7, bend = .14 + t * spread, w = .145 * Math.sin(t * Math.PI)
        const u = x + dx * bend, v = z + dz * bend, up = y + .62 + h * (2*t - (spread+.4)*t*t)
        const base = points.length / 3
        for (const s of [-1,0,1]) {
          points.push(u + dz * s * w, up + (s ? 0 : w * .52), v - dx * s * w)
          const light = (.31 + t * .75) * (s ? 1 : 1.35)
          colors.push(tint.r * light, tint.g * light, tint.b * light)
        }
        if (j) for (const b of [base, base+1]) indices.push(b-3,b-2,b,b-2,b+1,b)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const leaves = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  leaves.castShadow = leaves.receiveShadow = true
  return leaves
}

function gate(k: Architecture, s: Surfaces, number: number, next: string, exit: string) {
  const primary = board(next, `EMBARQUE    /    TRECHO ${number <= 2 ? 1 : 2}`)
  const reverse = board(exit, number === 1 ? 'SAÍDA    /    AV. PASTEUR' : 'DESEMBARQUE    /    SAÍDA')
  k.box(dark, -8.5, 2.91, 0, .16, .94, 4.15)
  k.panel(primary, -8.59, 2.91, 0, 4.04, .91, -quarterTurn)
  k.panel(reverse, -8.41, 2.91, 0, 4.04, .91, quarterTurn)
  for (const side of [-1,1]) {
    const z = 1.56 * side
    k.box(green, -8.5, 1.78, 2.15*side, .24, 3.56, .22)
    k.box(s.metal, -8.9, .49, z, 2.05, .98, .38)
    k.box(s.steel, -8.9, 1.002, z, 2.1, .072, .386)
    k.box(dark, -9.59, 1.07, z, .43, .08, .27, 0, 0, .12)
    k.box(0x69e2ad, -9.99, .78, z, .03, .076, .235)
    k.box(s.glass, -8.83, 1.28, z, 1.06, .48, .03)
    k.box(s.light, -8.5, 3.44, z, 2.3, .032, .065)
    k.contactPad(-8.91, .007, z, 3.4, 1.12)
    for (const dx of [-11.3, -6.83]) k.rod(s.metal,[dx,0,z],[dx,.98,z],.04)
    k.rod(s.metal,[-11.3,.97,z],[-6.83,.97,z],.041)
    for (let i = 0; i < 9; i++) {
      k.box(brass, -2.37-i*.58,.006,side*.69,.32,.008,.052)
    }
  }
}

function hall(shell: Architecture, k: Architecture, s: Surfaces, number: number) {
  const high = number % 2 === 0
  const end = high ? 1 : -1
  const name = number === 1 ? praia : number === 4 ? peak : urca
  const next = number === 2 ? praia : number === 3 ? peak : urca
  const exit = number === 1 ? praia : number === 4 ? 'Mirante' : 'Praça dos Bondes'
  const title = board(name, `ESTAÇÃO ${number}    /    RIO DE JANEIRO`, `0${number}`)
  gate(k, s, number, next, exit)

  // Independent platform slabs leave an open well below each moving car.
  shell.box(s.concrete, -6.83,-.37,0, 9.72,.71,10.2)
  shell.box(s.paving, -6.83,-.042,0, 9.72,.084,10.2)
  shell.box(s.concrete, 5.4,-.33,0, 6.26,.65,10.2)
  shell.box(s.concrete, 14.71,-.33,0, 3.42,.65,10.2)
  for (const [x,span] of [[-6.83,9.36],[5.4,5.86],[14.71,3.17]]) {
    shell.box(s.concrete,x,-6.6,0,span,12,9.51)
    k.box(slate,x,-1.71,-end*4.77,span-.67,1.46,.16)
    for (let i=0; i<7; i++) k.box(silver,x,-2.34+i*.2,-end*4.86,span-.67,.078,.12,.36)
    k.box(slate,x,-.49,-end*5.11,span+.08,.18,.13)
    for (const side of [-1,1]) k.box(0x9d907f,x+side*(span/2-.16),-5,-end*4.84,.34,8.67,.46)
  }
  shell.box(0x494941,5.4,2.92,5.07*end,22.3,12.3,1.1)
  shell.box(green,5.4,9.93,0,23.4,.58,12.1)
  shell.box(cream,5.4,10.34,0,23.82,.38,12.38)
  for (let i = 0; i < 28; i++) shell.box(silver, -6+i*.85,10.56,0,.084,.085,12.34)
  for (const z of [-5.3,5.3]) {
    for (const x of [-4.38,5.4,15.18]) {
      if (end*z < 0 && x === 5.4) continue
      shell.box(cream,x,4.83,z,.51,9.66,.54)
      for (const side of [-1,1]) {
        shell.beam(cream, [x,6.34,z], [x+side*2.32,9.67,z], .27,.35)
      }
    }
  }
  shell.box(green, 5.4, 2.15, 0, 5.15, 4.27, 7.98)
  shell.box(0x304346, 5.4, 1.97, 0, 5.41, 1.91, 8.12)
  shell.box(cream, 5.4, 3.19, 0, 5.8, .38, 8.55)
  for (let j = -5; j <= 5; j++) k.box(silver,2.66,1.97,j*.79,.14,1.91,.06)
  k.panel(title,2.65,1.93,0,4.59,1.04,-quarterTurn)
  k.panel(title,0,1.93,end*4.49,4.6,1.04,high ? halfTurn : 0)
  shell.box(cream, 5.4, 8.78, -end*6, 5.8,1.78,.35)
  shell.panel(title,5.4,8.77,-end*6.19,5.64,1.28,high ? halfTurn : 0)
  for (let j=0;j<6;j++) k.box(silver,2.76+j*1.055,1.94,-end*4.1,.086,1.96,.12)
  for (const x of [4.51,6.29]) {
    k.box(cream,x,1.84,-end*4.11,1.64,.045,.061)
    k.box(s.light,x,2.77,-end*4.11,1.64,.06,.08)
  }
  for (const x of [3.06,7.74]) {
    k.box(slate,x,6.21,-end*4.54,.27,6.9,.23)
    rail(k,[x,0,-4.72],[x,0,4.72])
  }
  rail(k,[3.06,0,-end*4.72],[7.74,0,-end*4.72])
  for (let j=0;j<9;j++) {
    const x = -4.43+j*2.38
    k.box(slate,x,4.77,end*4.45,.16,9.48,.18)
  }
  for (const x of [-4.37,5.4,15.19]) {
    shell.box(cream,x,8.84,0,.54,1.21,11.84)
    for (const z of [-4.5,4.5]) k.beam(slate,[x,4.38,z],[x,8.5,.1*z],.22)
  }

  for (const centre of [0,10.8]) {
    for (const x of [centre-.38,centre+.38]) {
      k.rod(s.steel,[x,7.2,0],[x,7.2,end*4.65],.043)
      k.rod(slate,[x-.28,6.39,end*3.88],[x+.28,6.39,end*3.88],.82,24)
      k.rod(brass,[x-.3,6.39,end*3.88],[x+.3,6.39,end*3.88],.66,24)
      k.rod(s.steel,[x-.36,6.39,end*3.88],[x+.36,6.39,end*3.88],.27,12)
    }
    for (const side of [-1,1]) {
      k.box(brass,centre+side*2.42,.006,0,.13,.009,9.84)
      k.box(slate,centre+side*2.27,5.23,0,.23,.32,9.74)
      for (const z of [-4,-2,0,2,4]) {
        k.beam(slate, [centre+side*2.32,5.19,z], [centre+side*3.56,8.38,z], .11,.14)
      }
    }
  }
  // Low sun screen above the boarding gates, distinct from the machinery roof.
  shell.box(cream,-7.57,3.92,0,9.51,.27,10.7)
  for (let i = 0; i < 30; i++) k.box(i%3 ? wood : 0xb57948,-12.16+i*.31,3.69,0,.112,.21,10.37)
  for (const z of [-4.9,4.9]) {
    shell.box(green,-11.33,1.91,z,.34,3.82,.34)
    k.box(s.steel,-7.55,3.55,z,9.3,.16,.12)
    k.box(s.light,-6.55,3.45,z*.65,5.54,.065,.061)
    rail(k,[-11.42,0,z],[-2.25,0,z])
    rail(k,[-2.25,0,z],[-2.25,0,Math.sign(z)*1.06])
    rail(k,[-6.65,0,z],[-6.65,0,Math.sign(z)*1.64])
    k.box(s.glass,-2.24,.55,z*.6,.024,.89,3.67)
    for (let j = 0; j < 5; j++) {
      k.rod(s.metal,[-2.54,0,Math.sign(z)*(1.14+j*.72)],[-2.54,.02,Math.sign(z)*(1.14+j*.72)],.071)
    }
  }
  k.box(brass,-2.13,.005,0,.085,.008,9.9)
  k.box(s.metal,-2.044,.003,0,.154,.008,1.72)
  k.contactStrip(-2.05,.008,0,1.1,5.65,halfTurn)
}

function entrance(shell: Architecture, k: Architecture, s: Surfaces) {
  shell.box(s.concrete,-17.46,-3.1,0,11.54,6.1,12.12)
  shell.box(mosaic(),-17.46,-.066,0,11.54,.132,12.12)
  const welcome = board(praia, 'AVENIDA PASTEUR    /    URCA', '01')
  shell.box(s.stone,-23.02,1.95,0,.38,3.9,12.02)
  for (let j=-18;j<=18;j++) k.box(s.timberDark,-22.76,1.95,j*.31,.11,3.81,.115)
  k.box(dark,-22.64,2.15,0,.14,1.25,5.26)
  k.panel(welcome,-22.55,2.15,0,5.2,1.18,quarterTurn)
  for (const z of [-2,-.65,.65,2]) k.box(s.light,-22.51,2.89,z,.08,.047,1.12)
  const open = sign(384,144,ctx => {
    ctx.fillStyle = '#18302b'
    ctx.fillRect(0,0,384,144)
    ctx.fillStyle = '#80f1b5'
    ctx.font = 'bold 52px Inter, Arial'
    ctx.fillText('ABERTO',120,92)
    ctx.beginPath(); ctx.arc(65,71,21,0,Math.PI*2); ctx.fill()
  }, { emissive: .65 })
  const timetable = lineMap()
  const pane = s.glass.clone()
  pane.opacity = .126
  pane.color.setHex(0x8aafaa)
  const brochure = sign(288,384,ctx => {
    ctx.fillStyle = '#f2ecd4'; ctx.fillRect(0,0,288,384)
    ctx.fillStyle = '#f1ac34'; ctx.beginPath(); ctx.arc(146,161,101,0,2*Math.PI);ctx.fill()
    ctx.fillStyle = '#11473d'; ctx.beginPath()
    ctx.moveTo(0,261);ctx.bezierCurveTo(172,282,121,-14,231,174)
    ctx.lineTo(288,234); ctx.lineTo(288,287); ctx.lineTo(0,287); ctx.fill()
    ctx.font = 'bold 34px Inter, Arial'; ctx.fillText('Pão de Açúcar',20,343,248)
  })
  for (const side of [-1,1]) {
    const z = side*5.85
    rail(k,[-22.87,0,z],[-11.62,0,z])
    shell.box(s.concrete,-16.29,2.64,z,.48,5.28,.48)
    shell.box(s.concrete,-22.79,2.64,z,.48,5.28,.48)
    shell.box(green,-16.92,5.21,z,12.7,.31,.32)
    k.box(s.steel,-16.38,4.95,side*5,12.62,.19,.11)
    k.box(s.light,-16.38,4.83,side*5,11.26,.058,.082)
    const facing = side<0 ? 0 : halfTurn
    k.box(s.timber,-13.72,.455,side*4.35,3.83,.91,.65)
    k.box(s.timberDark,-13.72,.94,side*4.18,3.92,.124,.72)
    k.box(s.steel,-13.72,.875,side*3.96,3.84,.09,.084)
    for (let i=0;i<24;i++) k.box(wood,-15.58+i*.16,.44,side*4.01,.061,.82,.071)
    k.box(0x7c9688,-13.72,1.67,side*5.74,3.83,3.34,.16)
    k.box(s.timberDark,-13.72,3.2,side*4.78,4.1,.22,2.17)
    k.box(s.light,-13.72,2.99,side*4.87,3.4,.047,.085)
    k.panel(timetable,-13.7,2.1,side*5.63,2.86,1.04,facing)
    k.box(pane,-13.72,1.73,side*4.08,3.82,1.24,.012)
    for (const x of [-15.63,-11.81]) k.box(green,x,1.57,side*4.87,.13,3.14,1.73)
    for (const [i,x] of [-14.86,-13.72,-12.58].entries()) {
      k.box(s.metal,x,1.021,side*3.97,.4,.034,.29)
      k.box(slate,x+.21,1.12,side*4.25,.051,.28,.08)
      k.box(0x17292a,x+.21,1.26,side*4.27,.37,.25,.04,-side*.12)
      k.box(0x7c9c96,x+.21,1.26,side*4.297,.32,.2,.01,-side*.12)
      k.rod(s.metal,[x-.32,1.47,4.02*side],[x-.32,1.47,4.12*side],.063,12)
      if (i===1 || (side<0 && i===0)) k.panel(open,x,2.18,side*3.99,.54,.20,facing)
      else k.panel(brochure,x,1.73,side*4.04,.39,.52,facing)
    }
    k.panel(brochure,-15.71,1.68,side*4.84,.88,1.18,-quarterTurn)
    k.contactPad(-13.8,.01,side*4.13,5.54,1.49)
    k.box(green,-13.72,2.78,side*4.02,3.83,.86,.17)
    k.panel(board(side < 0 ? 'Bilheteria' : 'Informações', side < 0 ? 'INGRESSOS' : 'ATENDIMENTO',side < 0 ? 'B' : 'i'),
      -13.72,2.78,side*3.92,3.67,.83,facing)
    for (let i = 0; i < 4; i++) k.box(cream,-15.38+1.11*i,1.79,side*4.01,.051,1.63,.09)
  }
  for (let j = 0; j < 28; j++) {
    k.box(cream,-22.86+j*.395,5.26,0,.22,.32,12.05,0,0,.28)
  }
  shell.box(s.plaster, -7, -2.73,-8.31,27,6.55,5.16)
  shell.box(0xe7d8b6,-7,.71,-8.31,28,.48,5.56)
  shell.box(green,-16.5,3.63,-6.52,12,.24,1.58)
  for (let i=0;i<32;i++) k.box(cream,-21.87+i*.36,2.21,-6.55,.14,2.88,.74,0,.54)
  shell.box(s.concrete,-16.93,-4.51,7.2,14.34,7.94,2.28)
  shell.box(0x294342,-16.93,-4.74,8.35,13.84,5.91,.22)
  shell.box(cream,-16.93,-1.88,9.96,16.18,.37,4.18)
  shell.box(green,-16.93,-1.65,12.01,16.18,.76,.19)
  shell.panel(welcome,-16.93,-1.62,12.13,4.33,.98)
  for (let i=0;i<=10;i++) k.box(cream,-23.78+i*1.37,-4.76,8.59,.084,6,.14)
  for (let i=0;i<17;i++) shell.box(s.concrete,-16.93,-7.6-i*.17,9.1+i*.45,13.93,1.64,.47)
  for (const x of [-23.53,-17.01,-10.69]) {
    k.rod(s.metal,[x,-5.77,9],[x,-8.46,16.25],.051)
    shell.box(cream,x,-4.59,11.26,.27,5.63,.27)
  }
}

function bridge(shell: Architecture, k: Architecture, s: Surfaces, upper: boolean) {
  const frame = urcaDeck.from(upper)
  const edge = (z: number) => frame.toCar(4.02, frame.along(4.02, z))[0]
  const outer = Math.min(edge(-1.74), edge(1.74))
  const length = -11.69 - outer
  shell.box(s.planks, outer+length/2,-.163,0,length,.32,3.48)
  for (const z of [-1.65,1.65]) {
    rail(k, [-11.57,0,z], [edge(z),0,z])
    for (const x of [-13.3,-18.25,-23.2]) {
      shell.box(cream,x,-8.38,z, .27,23.26,.27)
      if (x > -23) k.beam(green,[x,2.11,z],[x,3.17,z*.42],.133)
    }
    k.box(green,-17.46,3.24,z,12.7,.25,.17)
    shell.box(slate,outer+length/2,-.51,z,length,.41,.22)
  }
  for (let i=0;i<33;i++) k.box(wood,-23.6+i*.37,3.44,0,.122,.19,3.92)
  const name = upper ? peak : praia
  k.box(dark,-23.43,2.84,0,.15,.73,3.28)
  k.panel(board(name, upper ? 'TRECHO 2    /    SUBIDA' : 'TRECHO 1    /    DESCIDA'),
    -23.52,2.84,0,3.17,.72,-quarterTurn)
  k.panel(board('Morro da Urca','MIRANTE    /    CONEXÃO'),-23.34,2.84,0,3.17,.72,quarterTurn)
}

function summit(shell: Architecture, k: Architecture, s: Surfaces) {
  // A short pitched timber walk climbs from the cabin to the 396 m deck.
  shell.beam(s.planks,[-11,-.15,0],[-35,2.85,0],3.52,.3)
  shell.box(s.planks,-39.48,2.82,-6.7,9.96,.36,23)
  for (const z of [-1.64,1.64]) {
    rail(k,[-11,0,z],[-35,3,z])
    shell.beam(slate,[-11,-.52,z],[-35,2.48,z],.28,.46)
    for (let x=-15; x>-35; x-=4) shell.box(cream,x,summitRise(x)-6,z,.45,11.4,.46)
    rail(k,[-34.62,3,z],[-34.62,3,z<0 ? -18 : 4.63])
  }
  for (const z of [-18,4.63]) rail(k,[-44.25,3,z],[-34.62,3,z])
  rail(k,[-44.25,3,-18],[-44.25,3,4.63])
  for (const x of [-43.6, -35.4]) {
    for (let z=-17.6; z<=4; z+=5.4) {
      shell.box(0xb8ac91,x,-8.26,z,.66,21.8,.65)
      shell.beam(slate,[x,-3.5,z],[x,2.34,z+4.26],.29)
    }
  }
  const top = board(peak, 'MIRANTE    /    396 m', '04')
  k.panel(top,-36.61,4.78,3.74,3.4,.77,halfTurn)
  for (const x of [-38.1,-35.1]) k.rod(slate,[x,3,3.81],[x,5.17,3.81],.05)
  for (const z of [-12,-8,-4]) bench(k,-34.98,3,z)
  shell.box(0xae9c7c,-22,.41,14,31,4.1,14)
  shell.box(0x274542,-22,4.35,14,29,3.9,13)
  shell.box(cream,-22,6.56,14,32,.52,16)
  for (let j=0;j<18;j++) k.box(wood,-36+j*1.65,4.34,7.31,.18,4,.34)
  for (let j=0;j<12;j++) k.box(cream,-11.6-j*1.96,2.46+j*.052,5.65,.15,3.1,.15)
}

// A wooden, open-sided 1912-style cabin on display, not a third live line.
function historicCar(k: Architecture, s: Surfaces) {
  const x = 7.2, z = 35
  k.box(0x524c3d,x,.19,z,3.53,.35,6.17)
  k.box(s.timberDark,x,.56,z,2.64,.25,5.03)
  k.box(s.timberDark,x,3,z,2.91,.22,5.26)
  k.box(0xe5ac5a,x,2.923,z,2.95,.036,5.3)
  for (const dz of [-1.34,0,1.34]) {
    k.box(s.timber,x,1.13,z+dz,2.35,.09,.41)
    for (const side of [-1,1]) k.box(s.steel,x+.91*side,.9,z+dz,.061,.46,.32)
  }
  for (let i=0;i<18;i++) k.box(i%2 ? 0xa65b2c : wood,x,3.14,z-2.43+i*.286,2.94,.085,.27)
  for (const side of [-1,1]) {
    const col = x+side*1.23
    for (let j=0;j<8;j++) {
      const bay = z-2.38+j*.68
      k.box(s.timberDark,col,1.79,bay,.082,2.42,.094)
      k.box(s.bronze,col,1.41,bay,.102,.18,.116)
      k.box(0xc08b4c,col,2.78,bay,.105,.19,.124)
      if (j < 7) {
        for (let n=0;n<5;n++) k.box(s.timber,col,.73+n*.117,bay+.34,.085,.106,.63)
        k.box(s.timberDark,col,2.74,bay+.34,.076,.23,.629)
        for (let n=0; n<4; n++) k.box(wood,col+.046*side,2.66+n*.055,bay+.34,.042,.03,.54)
        k.box(0x344d42,col,1.44,bay+.34,.12,.14,.69)
        k.rod(0xb78646,[col,1.65,bay],[col,1.65,bay+.68],.022)
        k.rod(s.bronze,[col,2.37,bay],[col,2.37,bay+.68],.014)
      }
      k.rod(s.steel,[x,4.99,z-6.3],[x,4.99,z+6.3],.032)
      for (const dz of [-6.25,6.25]) k.rod(s.steel,[x,4.94,z+dz],[x,5.56,z+dz],.068)
      k.contactPad(x,.01,z,5.6,8.16)
    }
    k.box(0x723b1e,x,1.05,z+side*2.39,2.45,.77,.106)
    k.box(wood,x+side*.91,1.07,z,.41,.112,4.63)
    k.beam(slate,[x+side*.98,3.12,z],[x,4.62,z],.12,.14)
    for (const dz of [-1.6,1.6]) k.beam(slate,[x,4.62,z],[x+side,3.15,z+dz],.061)
    k.rod(0x494641,[x-.082,4.73,z+side*.51],[x+.082,4.73,z+side*.51],.29,16)
    k.rod(silver,[x-.11,4.73,z+side*.51],[x+.11,4.73,z+side*.51],.09)
  }
  k.box(0x205240,x,4.44,z,.24,.19,1.78)
  const plaque = sign(768,404,ctx => {
    ctx.fillStyle = '#eee2be'; ctx.fillRect(0,0,768,404)
    ctx.fillStyle = '#133e38'
    ctx.font = 'bold 58px Inter, Arial'; ctx.fillText('Praça dos Bondes',44,86)
    ctx.fillRect(44,117,674,4)
    ctx.font = 'bold 132px Georgia'; ctx.fillText('1912',41,267)
    ctx.font = '500 32px Inter, Arial'; ctx.fillText('PRIMEIRA GERAÇÃO',47,344)
  })
  k.box(dark,4.95,1.72,z-2.63,.15,1.24,2.25)
  k.panel(plaque,4.86,1.72,z-2.63,2.11,1.11,-quarterTurn)
  for (const dz of [-3.45,-1.81]) k.rod(slate,[4.95,0,z+dz],[4.95,1.4,z+dz],.046)
}

function pavilion(shell: Architecture, k: Architecture, s: Surfaces) {
  shell.box(s.concrete,11.2,-1.72,36,14.4,3.4,36)
  shell.box(s.planks,11.2,-.1,36,14.4,.2,36)
  shell.box(0x213e3b,14.4,2.6,36,7,5.3,35)
  shell.box(s.stone,10.12,.15,36,2.67,1.63,35)
  shell.box(s.concrete,11.4,5.74,36,17.1,.48,37)
  shell.box(green,2.81,5.74,36,.26,.52,37.4)
  k.box(wood,2.78,5.45,36,.19,.155,37.4)
  k.box(s.timberDark,5.1,5.27,36,.38,.43,36.8)
  for (let j=0;j<=9;j++) {
    if (j !== 4) shell.box(cream,5.1,2.77,18.8+j*3.82,.22,5.53,.22)
    k.box(0xb39567,10.77,2.63,18.92+j*3.8,.24,5.29,.13)
    k.box(s.light,8,5.33,18.92+j*3.8,3.3,.085,.11)
  }
  historicCar(k,s)
  const mural = sign(1536,424,ctx => {
    ctx.fillStyle = '#244f48'
    ctx.fillRect(0,0,1536,424)
    ctx.fillStyle = '#c8bb8a'
    ctx.font = 'bold 43px Inter, Arial';ctx.fillText('A HISTÓRIA DO BONDINHO',58,83)
    ctx.fillRect(58,138,1420,3)
    for (const [i,[date,label]] of [['1912',urca],['1913',peak],['1972','Nova geração'],['2008','Novas cabines']].entries()) {
      const x = 66+i*369
      ctx.beginPath();ctx.arc(x+7,139,11,0,Math.PI*2);ctx.fill()
      ctx.font = '96px Georgia';ctx.fillText(date,x,284)
      ctx.font = '34px Inter, Arial';ctx.fillText(label,x,355)
    }
  },{emissive:.15})
  k.panel(mural,10.55,3.59,35,11.66,3.22,-quarterTurn)
  k.box(s.timberDark,10.6,3.58,35,.08,3.31,11.8)
  for (const z of [29,35,41]) {
    k.box(s.steel,7,5.09,z,4,.082,.11)
    for (const x of [5.3,6.3,7.3,8.3]) {
      k.rod(s.steel,[x,5.12,z],[x+.14,4.78,z],.11)
      k.rod(s.light,[x+.14,4.78,z],[x+.16,4.746,z],.092)
    }
  }
  const cafe = sign(960,232,ctx => {
    ctx.fillStyle = '#183933';ctx.fillRect(0,0,960,232)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffdc99'
    ctx.font = 'italic bold 103px Georgia';ctx.fillText('Café da Urca',480,119)
    ctx.fillStyle = '#f8eacd'
    ctx.font = '500 31px Inter, Arial';ctx.fillText('CAFÉ    /    SUCOS    /    PÃO DE QUEIJO',480,189)
  }, { emissive: .39 })
  k.box(s.timberDark,10.47,3.49,24,.15,1.26,5.04)
  k.panel(cafe,10.38,3.49,24,4.9,1.18,-quarterTurn)
  k.box(s.timberDark,8.82,.62,24,1.86,1.24,7.8)
  k.box(0xe4c9a2,8.82,1.24,24,2.1,.14,8.11)
  for (let j=0;j<9;j++) {
    k.rod(j%3 ? cream : green,[8.51,1.31,21.8+j*.54],[8.51,1.5,21.8+j*.54],.071)
    k.box(wood,7.88,.64,20.43+j*.88,.069,1.1,.054)
    k.rod(j%2 ? 0x984a26 : cream,[10.42,1.94,21+j*.25],[10.42,2.3,21+j*.25],.092)
  }
  for (const y of [1.88,2.39]) k.box(s.timber,10.49,y,24,.51,.08,7.16)
  k.box(s.metal,8.71,1.54,26.26,.76,.47,1.11)
  k.box(green,8.26,1.56,26.26,.25,.5,1.17)
  k.box(s.bronze,8.1,1.59,26.26,.04,.038,1.04)
  for (const z of [26,26.44]) {
    k.rod(s.steel,[8.51,1.77,z],[8.51,2.08,z],.14,12)
    k.rod(s.timberDark,[8.51,2.08,z],[8.51,2.34,z],.174,12)
  }
  k.box(s.glass,8.5,1.59,22.51,1.05,.52,2.31)
  k.box(s.timber,8.5,1.33,22.51,1.05,.064,2.31)
  for (let i=0;i<14;i++) {
    const x = 8.24+(i%2)*.35, z = 21.62+Math.floor(i/2)*.297
    k.rod(i%3 ? 0xcd8e48 : 0xa35921,[x,1.36,z],[x,1.44,z],.114)
  }
  for (const z of [21.36,23.66]) k.box(s.bronze,8,1.58,z,.044,.58,.04)
  for (const z of [21,24,27]) {
    k.rod(s.steel,[8,3.56,z],[8,5.6,z],.023)
    k.rod(0x9e6233,[8,3.33,z],[8,3.65,z],.34,16)
    k.rod(s.light,[8,3.31,z],[8,3.33,z],.28,16)
  }
  for (const z of [44,49]) {
    k.rod(slate,[7.7,0,z],[7.7,3.27,z],.042)
    k.rod(wood,[7.7,.85,z],[7.7,.93,z],.87,18)
    for (const side of [-1,1]) {
      const x = 7.7+side*1.23
      k.box(wood,x,.51,z,.48,.065,.52)
      k.box(wood,x+side*.23,.84,z,.071,.52,.48)
      for (const leg of [-1,1]) k.box(s.steel,x,.26,z+leg*.21,.41,.49,.042)
    }
    k.rod(z===44 ? cream : 0xc76a42,[7.7,2.85,z],[7.7,2.96,z],1.96,12)
    for (let i=0;i<12;i++) {
      const a = i * Math.PI / 6
      k.rod(s.metal,[7.7,2.43,z],[7.7+1.82*Math.cos(a),2.84,z+1.82*Math.sin(a)],.014)
    }
  }
}

// Tensioned canvas along the promenade. Fixed corners, scalloped edges
// and a little belly in each panel cast changing shadows across the planks.
function shades(k: Architecture, s: Surfaces) {
  const points: number[] = [], indices: number[] = [], colors: number[] = []
  const masts = [
    [-6.16,4.32,12], [3.69,5.36,18], [-6.16,4.03,26], [3.69,4.61,31],
    [-6.16,4.12,106], [3.67,5.27,112], [-6.16,4.05,121], [3.67,4.92,128],
  ].map(([x,h,z]) => {
    const y = urcaDeck.height(z)-urcaDeck.start.y
    k.rod(s.steel,[x,y,z],[x,y+h+.12,z],.075)
    k.rod(s.metal,[x,y,z],[x,y+.38,z],.131)
    k.rod(s.bronze,[x,y+h-.12,z],[x,y+h+.093,z],.097)
    return new THREE.Vector3(x,y+h,z)
  })
  function panel(a: THREE.Vector3,b: THREE.Vector3,c: THREE.Vector3) {
    const mid = a.clone().add(b).add(c).multiplyScalar(1/3)
    const steps = 10
    function vertex(u: number,v: number) {
      const w = 1-u-v
      const p = a.clone().multiplyScalar(u).addScaledVector(b,v).addScaledVector(c,w)
      p.lerp(mid,.08+.41*(u*v+v*w+w*u))
      p.y -= 9*u*v*w
      return p
    }
    for (const corner of [a,b,c]) {
      const pin = corner.clone().lerp(mid,.08)
      k.rod(s.metal,corner.toArray(),pin.toArray(),.022)
    }
    for (let row=0;row<=steps;row++) {
      const side = steps-row
      for (let i=0;i<=side;i++) {
        const base = points.length/3
        points.push(...vertex(row/steps,i/steps).toArray())
        const thread = row===0 || i===0 || i===side ? .63 : .975+.025*Math.cos(row*2.1)
        colors.push(thread,thread,thread)
        if (i<side) {
          indices.push(base,base+1,base+side+1)
          if (i+1<side) indices.push(base+1,base+side+2,base+side+1)
        }
      }
    }
  }
  for (const first of [0,1,4,5]) panel(masts[first],masts[first+1],masts[first+2])
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  shape.setIndex(indices)
  shape.computeVertexNormals()
  const sail = new THREE.Mesh(shape,new THREE.MeshStandardMaterial({
    color: 0xf1debc, roughness: .94, side: THREE.DoubleSide, vertexColors: true,
  }))
  sail.castShadow = sail.receiveShadow = true
  return sail
}

function promenade(shell: Architecture, k: Architecture, s: Surfaces) {
  const { length, lookout, height } = urcaDeck
  const first = -9.65, last = length+9.65
  const low = lookout-8.7, high = lookout+8.7
  const left = -6.55, right = 4.02
  const y = (z: number) => height(z)-urcaDeck.start.y
  const west = urcaDeck.from(false), east = urcaDeck.from(true)
  for (const [a,b] of [[first,86],[86,140],[140,last]]) {
    const h0 = y(a), h1 = y(b), middle = (left+right)/2
    shell.beam(s.planks,[middle,h0-.15,a],[middle,h1-.15,b],right-left,.3)
    for (const x of [left+.38,right-.38]) shell.beam(slate,[x,h0-.56,a],[x,h1-.56,b],.28,.54)
    for (const x of [1.47,1.58]) k.beam(cream,[x,h0+.006,a],[x,h1+.006,b],.034,.011)
    if (a === first) {
      rail(k,[left,0,a],[left,0,low])
      rail(k,[left,0,high],[left,0,b])
      rail(k,[right,0,a],[right,0,west.along(right,-1.65)])
      rail(k,[right,0,west.along(right,1.65)],[right,0,b])
    } else {
      rail(k,[left,h0,a],[left,h1,b])
      if (b === last) {
        rail(k,[right,h0,a],[right,h1,east.along(right,-1.65)])
        rail(k,[right,h1,east.along(right,1.65)],[right,h1,b])
      } else rail(k,[right,h0,a],[right,h1,b])
    }
  }
  for (const z of [first,last]) rail(k,[left,y(z),z],[right,y(z),z])
  for (let z = first+1; z < last; z += 6.75) {
    shell.box(0x8e8572,-5.96,y(z)-12.2,z,.72,24,.75)
    shell.beam(slate,[-5.96,y(z)-4,z],[.6,y(z)-.38,z],.22)
    shell.box(slate,2.97,y(z)-10.2,z,.52,20,.52)
    if (z+6.75 < last) shell.beam(slate,[-5.96,y(z)-5,z],[-5.96,y(z+6.75)-.52,z+6.75],.2)
  }
  shell.box(s.planks,-10.86,-.19,lookout,8.62,.38,17.4)
  for (const z of [low, high]) {
    rail(k,[left,0,z],[-15.02,0,z])
    shell.box(0x99876b,-14.1,-12.5,z,.84,24.58,.8)
    shell.beam(slate,[-14.1,-6.61,z],[left,-.43,z],.39)
  }
  rail(k,[-15.02,0,low],[-15.02,0,high])

  pavilion(shell,k,s)
  // This board faces the lookout so the way back reads from either berth.
  shell.box(s.stone,6.86,-3.55,lookout,4.77,7,22.2)
  k.box(wood,5.31,2.01,lookout,.41,3.89,9.58)
  k.box(dark,5,2.17,lookout,.24,3.31,8.96)
  k.panel(lineMap(),4.85,2.17,lookout,8.54,3.11,-quarterTurn)
  for (let i=0;i<32;i++) k.box(wood,5.38,4.04,lookout-5.27+i*.34,3.28,.17,.135)
  for (const z of [lookout-4.84,lookout+4.84]) {
    k.box(green,4.46,2,z,.23,4,.22)
    k.box(green,5.38,3.89,z,3.25,.18,.23)
    k.box(cream,5.03,1.96,z,.24,3.9,.44)
  }
  const outbound = board(peak, 'ESTAÇÃO 03    /    TRECHO 2')
  const back = board(praia, 'ESTAÇÃO 02    /    TRECHO 1')
  for (const z of [9,60,132]) {
    const base = y(z)
    for (const side of [-1,1]) {
      const x = -1.18+side*5.1
      shell.box(cream,x,base+1.81,z,.21,3.62,.21)
      k.beam(green,[x,base+2.12,z],[x-side*1.52,base+3.46,z],.19)
    }
    k.box(green,-1.18,base+3.53,z,10.77,.26,.26)
    k.box(dark,0,base+2.94,z,3.95,.94,.15)
    k.panel(outbound,0,base+2.94,z-.09,3.9,.88,halfTurn)
    k.panel(back,0,base+2.94,z+.09,3.9,.88)
  }
  for (const z of [14,55,64,145]) bench(k,3.69,y(z),z)
  for (let j=0;j<6;j++) {
    const z = 95 + 6.3*j
    const h = y(z)
    shell.box(0xa49374,10.5,h-8.3,z,13,17,6.38)
    shell.box(0x325b4f,11.3,h+2,z,10.5,4.16,6.3)
    shell.box(cream,10.7,h+4.24,z,13,.26,6.33)
    for (let i=0;i<8;i++) k.box(wood,5.97,h+2.1,z-2.8+i*.8,.31,4,.12,0,.37)
  }
}

export async function createRioStations(light: RioLight, terrain: THREE.BufferGeometry, canopyHeight: THREE.Texture) {
  const s = await loadSurfaces()
  const group = new THREE.Group()
  const square = createPraia(terrain,s,light,canopyHeight)
  const clock = stationClock()
  const stops = [
    [rioLower, rioLower.bottom, praia], [rioLower, rioLower.top, urca],
    [rioUpper, rioUpper.bottom, urca], [rioUpper, rioUpper.top, peak],
  ] as const
  const platforms = stops.map(([line, at, name], i) => {
    const shell = new Architecture(), k = new Architecture()
    hall(shell,k,s,i+1)
    const illuminate = stationLights(k,s,light,i+1)
    k.box(s.steel,-11.79,2.87,-2.46,.145,.575,2.01)
    k.panel(clock.material,-11.87,2.87,-2.46,1.91,.54,-quarterTurn)
    k.panel(clock.material,-11.71,2.87,-2.46,1.91,.54,quarterTurn)
    for (const z of [-3.2,-1.72]) k.rod(s.steel,[-11.8,2.97,z],[-11.8,3.81,z],.031)
    const plants: Site[] = [[-10.45,0,3.62],[-10.45,0,-3.62]]
    const visitors: BystanderSite[] = [[-5.21,0,3.62,2.14,6+i],[-4.4,0,3.74,-2,22+i],[-8.55,0,-2.95,.35,32+i]]
    if (name === praia) {
      entrance(shell,k,s)
      plants.push([-18.67,0,5.13],[-21.46,0,-4.86],[-16.37,0,-4.8])
      visitors.push([-13.5,0,-3.04,3.1,4],[-14.42,0,-3.23,-2.83,13],[-16.64,0,4.82,.86,27])
      visitors.push([-13.68,0,-4.79,.13,101],[-14.84,0,-4.86,-.09,36],[-13.66,0,4.79,3.14,5])
    } else if (name === peak) {
      summit(shell,k,s)
      plants.push([-35.25,3,-16.71],[-35.28,3,2.86],[-43.88,3,3.91])
      visitors.push([-43.76,3,-12.9,-1.1,5],[-43.62,3,-11.76,-1.9,44],[-35.24,3,-15.11,.98,9])
    } else bridge(shell,k,s,line === rioUpper)
    const people = bystanders(visitors,true)
    const leaves = planters(k,plants)
    const detail = k.finish()
    detail.add(leaves)
    const station = shell.finish()
    station.add(detail)
    illuminate(station)
    detail.add(people.group)
    station.name = `${i+1} · ${name}`
    station.rotation.y = line.heading
    station.position.copy(at)
    group.add(station)
    return { detail, at, people }
  })
  const shell = new Architecture(), k = new Architecture()
  promenade(shell,k,s)
  const sail = shades(k,s)
  const illuminate = stationLights(k,s,light,0)
  const plants: Site[] = [7,16,29,42,53,63,85,93,109,131,143].map(z => [3.61,urcaDeck.height(z)-urcaDeck.start.y,z])
  plants.push([-14,0,67.1], [-14,0,82.9])
  const leaves = planters(k,plants)
  const visitors = bystanders([
    [6.6,0,24,1.25,2], [6.69,0,25,1.82,4], [7.18,0,43,.35,16],
    [10.09,0,24,-1.6,101], [7.4,0,47.8,.18,60], [6.6,0,47.4,1.08,36],
    [-6.13,0,40,-1.29,23], [-6.22,0,41.16,-1.88,18], [-14.53,0,80,-1.7,31],
  ],true)
  const walkers = [
    trail([[5.86,0,19.4],[6.11,0,25],[5.71,0,30.5]],.83,3,[0xd68749,0xa1acb5],[-.2,.87]),
    trail([[-3.71,0,4.4],[-3.41,0,20],[-3.48,0,41],[-4.23,0,63.5]],1.13,16,[0x905148,0xc6b99c],[.56,-.69]),
    trail([[-3.4,0,86],[-3.57,-1.33,104],[-4.12,-2.66,122],[-3.82,-4,140]],.94,26,
      [0x2a6261,0xcc9d50],[.56,-.69]),
  ]
  const terrace = shell.finish()
  const detail = k.finish()
  detail.add(leaves)
  terrace.add(detail,sail)
  illuminate(terrace)
  detail.add(visitors.group,...walkers.map(pair=>pair.group))
  terrace.position.copy(urcaDeck.start)
  terrace.rotation.y = urcaDeck.heading
  terrace.name = 'Morro da Urca · Praça dos Bondes'
  const waiting = createPassengerCar('rio',light.lampPower,light.sunDir.value)
  if (waiting.lighting) waiting.car.remove(waiting.lighting.lamp)
  waiting.setDoorOpening({ phase: 'station', doorPlug: 1, doorSlide: 1 })
  group.add(terrace,createLift('praia'),waiting.car,square.group)
  return {
    group,
    update(time: number, trip: Journey, eye: THREE.Vector3) {
      clock.update(trip.stationSeconds)
      square.update(time,eye)
      parkAtUrca(waiting,!trip.upperLine)
      waiting.lighting?.setLevel(light.lampPower.value)
      waiting.car.visible = eye.distanceToSquared(waiting.car.position) < 215 ** 2
      for (const stop of platforms) {
        stop.detail.visible = eye.distanceToSquared(stop.at) < 175 ** 2
        if (stop.detail.visible) stop.people.update(time)
      }
      detail.visible = eye.distanceToSquared(urcaDeck.start) < 275 ** 2
      if (detail.visible) {
        visitors.update(time)
        for (const pair of walkers) pair.update(time)
      }
    },
  }
}
