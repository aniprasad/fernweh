import * as THREE from 'three'
import { Architecture, decking, loadSurfaces, sign, type Surfaces } from './architecture'
import { createPassengerCar } from './cabin'
import { routes, type Journey } from './journey'
import { createLift, parkAtUrca, rioLower, rioUpper } from './lift'
import { createPraia } from './praia'
import { stationClock, stationLights } from './rioFixtures'
import { Garden, gardenMaterials } from './rioGarden'
import type { RioLight } from './rioLight'
import { loadRioVisitors, stroll, type Visitor } from './rioVisitors'
import { summitRise, urcaDeck } from './rioWalk'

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
function mosaic(repeatX = 5, repeatY = 5) {
  const pavement = sign(512, 512, ctx => {
    ctx.fillStyle = '#887e70'
    ctx.fillRect(0, 0, 512, 512)
    const wave = (x: number) => Math.sin(x * Math.PI / 256) * 56
    for (let row = -6; row < 38; row++) {
      for (let col = -1; col <= 32; col++) {
        const x = 16 * col + (row % 2 ? 8 : 0)
        const y = 16 * row
        const tint = Math.round((Math.sin(col * 42 + row * 57) + 1) * 17)
        const v = (row + 32) % 16 < 5 ? 47 + tint : 157 + tint
        ctx.fillStyle = `rgb(${v + 13},${v + 8},${v - 1})`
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
  map.repeat.set(repeatX,repeatY)
  pavement.bumpMap = map
  pavement.bumpScale = .008
  return pavement
}

function rail(k: Architecture, a: Site, b: Site, cap?: THREE.Material) {
  const [x, y, z] = a
  const dx = b[0] - x, dy = b[1] - y, dz = b[2] - z
  const bays = Math.ceil(Math.hypot(dx, dz) / 1.65)
  for (let i = 0; i <= bays; i++) {
    const t = i / bays, px = x + dx * t, py = y + dy * t, pz = z + dz * t
    k.box(slate, px, py + .55, pz, .052, 1.1, .052)
    k.box(0x556258, px, py + .028, pz, .144, .056, .144)
    if (cap) k.box(0x303a32,px,py+1.071,pz,.114,.071,.121)
  }
  for (const h of [.17, .38, .59, .8, 1.03]) {
    k.beam(silver, [x,y+h,z], [b[0],b[1]+h,b[2]], h > 1 ? .037 : .014)
  }
  if (cap) k.beam(cap,[x,y+1.12,z],[b[0],b[1]+1.12,b[2]],.134,.071)
  else k.rod(dark, [x,y+1.105,z], [b[0],b[1]+1.105,b[2]], .045)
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
  shell.box(decking(s,'x'), outer+length/2,-.163,0,length,.32,3.48)
  for (const z of [-1.65,1.65]) {
    rail(k, [-11.57,0,z], [edge(z),0,z])
    for (const x of [-13.3,-18.25,-23.2]) {
      shell.box(cream,x,-8.38,z, .27,23.26,.27)
      if (x > -23) k.beam(green,[x,2.11,z],[x,3.17,z*.42],.133)
      shell.beam(slate,[x,-5.24,z],[x+2.28,-.53,z],.19,.24)
      shell.beam(slate,[x,-5.24,z],[x-2.28,-.53,z],.19,.24)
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

// Service landings and the planted cut below the first arrival. Scatter
// in the same triangles as the moving view, never on a flat station plane.
function urcaBank(k: Architecture, s: Surfaces, terrain: THREE.BufferGeometry,
  foliage: Awaited<ReturnType<typeof gardenMaterials>>) {
  for (const [x,w] of [[-6.83,9.34],[5.4,6.12],[14.71,3.26]]) {
    const left = x-w*.5, right = x+w*.5
    k.box(s.steel,x,-2.91,-5.11,w,.17,.85)
    for (const h of [-1.94,-2.38]) k.rod(s.metal,[left,h,-5.49],[right,h,-5.49],.027)
    for (let p=left;p<=right;p+=1.29) {
      k.rod(s.steel,[p,-2.87,-5.48],[p,-1.93,-5.48],.036)
      k.beam(s.steel,[p,-3.67,-4.73],[p,-2.98,-5.44],.068)
    }
    for (const h of [-4.5,-6.72,-8.94]) {
      k.box(0x605d53,x,h,-4.766,w,.037,.033)
      k.rod(s.metal,[left+.42,h,-4.8],[left+.42,h,-5.12],.164)
    }
    for (let p=left+2.1;p<right;p+=2.1) k.box(0x605d53,p,-5.96,-4.756,.032,6.51,.031)
    k.rod(s.metal,[left+.42,-10.3,-5],[left+.42,-.48,-5],.107,10)
    k.box(s.steel,right-.58,-4.97,-4.91,.13,8.63,.17)
    k.box(s.stone,x,-11.74,-4.93,w,8.06,1.23)
    k.box(0x716956,x,-7.71,-5.08,w+.14,.19,1.26)
    for (const side of [-1,1]) {
      const post = x+side*(w*.5-.46)
      k.box(s.concrete,post,-8.29,-5.37,.54,10.52,.61)
      k.beam(s.steel,[post,-6.94,-5.61],[x+side*.35,-3.07,-5.42],.22,.23)
    }
    k.box(s.metal,right-.58,-4.87,-5.15,.72,1.06,.41)
    k.box(0x38423d,right-.58,-4.86,-5.37,.53,.85,.06)
    for (let i=0;i<5;i++) k.box(s.metal,right-.58,-4.64-i*.11,-5.42,.48,.053,.115,.34)
  }
  const forest = new Garden(k,foliage)
  const faces = terrain.getIndex()
  if (!faces) throw new Error('Missing Urca terrain triangles.')
  const points = terrain.getAttribute('position')
  const local = new THREE.Matrix4().makeRotationY(-rioLower.heading)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3()
  const vertex = (v: THREE.Vector3,i: number) => v.fromBufferAttribute(points,faces.getX(i)).sub(rioLower.top).applyMatrix4(local)
  let seed = 1913
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  for (let i=0;i<faces.count;i+=3) {
    vertex(a,i)
    if (a.z < -57 || a.z > 9 || a.x < -49 || a.x > 32 || a.y > 0) continue
    vertex(b,i+1);vertex(c,i+2)
    const count = Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*.43
    for (let j=0;j<count;j++) {
      const u = Math.sqrt(random()), v = u*random()
      p.copy(a).multiplyScalar(1-u).addScaledVector(b,u-v).addScaledVector(c,v)
      const {x,y,z} = p
      if (z > -5.23 || z < -43 || x < -31 || x > 21 || y > -6.5) continue
      const cable = Math.min(Math.abs(x),Math.abs(x-10.8)) < 2.94
      const patch = Math.sin(x*.44+z*.13)+Math.cos(z*.61+x*.18)+random()
      if (patch < -.15 && z < -8) continue
      const r = (cable ? .57 : 1.17)*(1+.38*patch)*(.46+random()*.57)
      if (r<.5) forest.tuft(x,y-.076,z,r)
      else if (r<1 && random()<.29) forest.shrub(x,y-.12,z,r,true)
      else forest.thicket(x,y-.13,z,r,true)
    }
  }
  const bank = forest.finish()
  bank.castShadow = false
  return bank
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
    }
    k.box(0x723b1e,x,1.05,z+side*2.39,2.45,.77,.106)
    k.box(wood,x+side*.91,1.07,z,.41,.112,4.63)
    k.beam(slate,[x+side*.98,3.12,z],[x,4.62,z],.12,.14)
    for (const dz of [-1.6,1.6]) k.beam(slate,[x,4.62,z],[x+side,3.15,z+dz],.061)
    k.rod(0x494641,[x-.082,4.73,z+side*.51],[x+.082,4.73,z+side*.51],.29,16)
    k.rod(silver,[x-.11,4.73,z+side*.51],[x+.11,4.73,z+side*.51],.09)
  }
  k.rod(s.steel,[x,4.99,z-6.3],[x,4.99,z+6.3],.032)
  for (const dz of [-6.25,6.25]) k.rod(s.steel,[x,4.94,z+dz],[x,5.56,z+dz],.068)
  k.contactPad(x,.01,z,5.6,8.16)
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

function coffee(k: Architecture, s: Surfaces, x: number, y: number, z: number) {
  k.rod(cream,[x,y,z],[x,y+.012,z],.085,14)
  k.rod(0xe3d5bf,[x,y+.012,z],[x,y+.078,z],.047,14)
  k.rod(0x391e0f,[x,y+.078,z],[x,y+.079,z],.041,14)
  k.rod(cream,[x+.051,y+.03,z],[x+.051,y+.068,z],.013)
  k.rod(s.metal,[x-.053,y+.014,z-.064],[x-.059,y+.015,z+.053],.004)
}

function cafeTables(k: Architecture, s: Surfaces) {
  for (const z of [44,49]) {
    const x = 7.18
    k.rod(s.steel,[x,0,z],[x,.7,z],.046)
    k.rod(s.steel,[x,0,z],[x,.035,z],.26,14)
    k.rod(0x70432b,[x,.694,z],[x,.757,z],.534,24)
    k.rod(0xb7804a,[x,.748,z],[x,.759,z],.514,24)
    k.contactPad(x,.009,z,2.39,1.67)
    for (const side of [-1,1]) {
      const u = x+side*(side === 1 ? .692 : .804)
      k.contactPad(u,.008,z,.96,1.03)
      for (let j=-2;j<=2;j++) {
        k.box(s.timber,u+j*.084,.423,z,.078,.039,.443)
        if (j>=0) k.box(s.timber,u+side*(.22+j*.014),.601+j*.092,z,.038,.082,.421)
      }
      for (const t of [-1,1]) {
        for (const a of [-1,1]) k.beam(slate,[u+a*.2,0,z+t*.19],[u-a*.163,.411,z+t*.19],.029)
        k.beam(slate,[u+side*.17,.406,z+t*.16],[u+side*.27,.847,z+t*.16],.029)
      }
      if (z===44) {
        coffee(k,s,x+side*.29,.76,z-.21)
        k.rod(s.glass,[x+side*.16,.76,z+.23],[x+side*.16,.92,z+.23],.034,12)
        k.rod(0xce7924,[x+side*.16,.764,z+.23],[x+side*.16,.884,z+.23],.028,12)
      }
    }
    if (z===44) k.rod(0xc08e46,[x-.02,.761,z+.26],[x-.02,.815,z+.26],.089)
    const pole = x+1.83
    k.rod(s.steel,[pole,0,z],[pole,3.17,z],.044)
    k.rod(s.steel,[pole,3.12,z],[x,3.12,z],.037)
    k.rod(wood,[x,2.37,z],[x,3.16,z],.037)
    for (let i=0;i<12;i++) {
      const angle = i*Math.PI/6, dx = Math.cos(angle), dz = Math.sin(angle)
      k.rod(s.metal,[x,2.39,z],[x+1.64*dx,2.5,z+1.64*dz],.014)
    }
  }
}

function pavilion(shell: Architecture, k: Architecture, s: Surfaces) {
  shell.box(s.concrete,11.2,-1.72,36,14.4,3.4,36)
  shell.box(s.planks,11.2,-.1,36,14.4,.2,36)
  shell.box(0x213e3b,14.4,2.6,36,7,5.3,35)
  shell.box(s.timberDark,11.4,5.46,36,16.84,.14,36.64)
  for (let i=0;i<29;i++) k.box(s.timber,3.12+i*.552,5.342,36,.057,.13,36.6)
  shell.box(s.stone,10.12,.15,41.29,2.67,1.63,24.4)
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
  k.box(s.timberDark,8.56,.45,24,1.42,.9,7.8)
  k.box(s.stone,8.56,.947,24,1.61,.087,8.11)
  k.box(s.timberDark,9.98,.048,24,1.23,.096,8.03)
  k.box(s.stone,10.59,.56,24,.62,1.07,7.83)
  k.box(s.timber,10.55,1.108,24,.76,.06,8.13)
  k.box(s.bronze,7.74,.958,24,.022,.035,8.12)
  for (let i=0;i<56;i++) k.box(i%3 ? s.timber : s.timberDark,7.82,.456,20.17+i*.14,.071,.865,.088)
  for (const z of [24.08,24.42,24.83]) coffee(k,s,9.14,.994,z)
  for (let j=0;j<18;j++) {
    const z = 20.74+j*.163
    const bottle = j%3===0 ? 0x634324 : j%5 ? 0x3c5233 : 0x884928
    const h = 2.142+.082*Math.sin(j*7)
    k.rod(bottle,[10.39,1.92,z],[10.39,h,z],.056)
    k.rod(0xd8c291,[10.39,1.98,z],[10.39,2.05,z],.057)
    k.rod(bottle,[10.39,h,z],[10.39,h+.083,z],.023)
  }
  for (const y of [1.88,2.39]) k.box(s.timber,10.49,y,24,.51,.08,7.16)
  for (const z of [20.84,21.21,21.58,21.95,22.32,25.82,26.19,26.56,26.93]) {
    for (let i=0;i<(z>25 ? 3 : 2);i++) {
      const y = 2.43+i*.091
      k.rod(i%2 ? cream : 0xb6b09a,[10.39,y,z],[10.39,y+.093,z],.066,10)
      k.rod(cream,[10.39,y+.016,z+.079],[10.39,y+.076,z+.079],.016)
    }
    k.box(s.light,10.29,1.829,z,.062,.032,.332)
  }
  k.box(s.metal,8.71,1.22,26.26,.76,.47,1.11)
  k.box(green,8.26,1.24,26.26,.25,.5,1.17)
  k.box(s.bronze,8.1,1.27,26.26,.04,.038,1.04)
  for (const z of [26,26.44]) {
    k.rod(s.steel,[8.51,1.45,z],[8.51,1.76,z],.14,12)
    k.rod(s.timberDark,[8.51,1.76,z],[8.51,2.02,z],.174,12)
  }
  k.box(s.glass,8.5,1.27,22.51,1.05,.52,2.31)
  k.box(s.timber,8.5,1.02,22.51,1.05,.064,2.31)
  k.box(s.steel,8.51,1.531,22.51,1.07,.036,2.36)
  k.box(s.light,8.04,1.506,22.51,.041,.016,2.27)
  for (const z of [21.94,23.08]) k.box(cream,8.44,1.07,z,.76,.032,1.04)
  for (let i=0;i<14;i++) {
    const x = 8.24+(i%2)*.35, z = 21.62+Math.floor(i/2)*.297
    k.rod(i%3 ? 0xc7833f : 0xb97532,[x,1.087,z],[x,1.138,z],.103,10)
    k.rod(0xe1ac61,[x,1.138,z],[x,1.175,z],.087,10)
    k.rod(0xf5c77f,[x,1.175,z],[x,1.194,z],.061,9)
  }
  for (const z of [21.36,23.66]) k.box(s.bronze,8,1.26,z,.044,.58,.04)
  for (const z of [21,24,27]) {
    k.rod(s.steel,[8,3.56,z],[8,5.6,z],.023)
    k.rod(0x9e6233,[8,3.33,z],[8,3.65,z],.34,16)
    k.rod(s.light,[8,3.31,z],[8,3.33,z],.28,16)
  }
  const menu = sign(640,804,ctx => {
    ctx.fillStyle='#202e28'
    ctx.fillRect(0,0,640,804)
    ctx.fillStyle='#f4e5bd'
    ctx.font='italic 72px Georgia'
    ctx.fillText('Da casa',55,101)
    ctx.fillRect(52,147,530,3)
    ctx.font='46px Georgia'
    for (const [i,line] of ['Café coado','Pingado','Pão de queijo','Suco de caju','Água de coco'].entries()) {
      ctx.fillText(line,55,243+i*102)
    }
  },{emissive:.14,metalness:0})
  k.box(s.timber,7.63,1.02,27.39,.13,1.37,1.12)
  k.panel(menu,7.56,1.02,27.39,1.04,1.28,-quarterTurn)
  for (const dz of [-.43,.43]) k.rod(s.timber,[7.42,0,27.39+dz],[7.63,1.32,27.39+dz],.037)
  for (let i=0;i<19;i++) k.box(s.timberDark,10.83,2.93,42.85+i*.6,.27,4.84,.062)
  cafeTables(k,s)
}

// Tensioned canvas along the promenade. Fixed corners, scalloped edges
// and a little belly in each panel cast changing shadows across the planks.
function shades(k: Architecture, s: Surfaces, breeze: THREE.IUniform<number>) {
  const points: number[] = [], indices: number[] = [], colors: number[] = [], slack: number[] = []
  const masts = [
    [-6.16,4.32,12], [3.69,5.36,16.51], [-6.16,4.03,26], [3.69,4.61,31],
    [3.67,4.39,102], [3.67,5.16,110], [3.67,4.37,118], [3.67,5.04,126],
  ].map(([x,h,z]) => {
    const y = urcaDeck.height(z)-urcaDeck.start.y
    k.rod(s.steel,[x,y,z],[x,y+h+.12,z],.075)
    k.rod(s.metal,[x,y,z],[x,y+.38,z],.131)
    k.rod(s.bronze,[x,y+h-.12,z],[x,y+h+.093,z],.097)
    return new THREE.Vector3(x,y+h,z)
  })
  // Suspend the uphill sails from the gallery, leaving the view of
  // Sugarloaf down the centre of the promenade open between the palms.
  for (const i of [4,6]) {
    const mast = masts[i]
    const tip = mast.clone().add(new THREE.Vector3(-3.38,-.79,0))
    k.beam(green,mast.toArray(),tip.toArray(),.13,.17)
    k.rod(s.steel,[mast.x,mast.y-1.97,mast.z],tip.toArray(),.054)
    masts[i] = tip
  }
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
    for (const [p,q] of [[a,b],[b,c],[c,a]]) {
      let prev = p.clone().lerp(mid,.08)
      for (let i=1;i<=steps;i++) {
        const t = i/steps
        const next = p.clone().lerp(q,t).lerp(mid,.08+.41*t*(1-t))
        k.rod(0x957b55,prev.toArray(),next.toArray(),.017,5)
        prev = next
      }
    }
    for (let row=0;row<=steps;row++) {
      const side = steps-row
      for (let i=0;i<=side;i++) {
        const base = points.length/3
        points.push(...vertex(row/steps,i/steps).toArray())
        const thread = row===0 || i===0 || i===side ? .63 : .975+.025*Math.cos(row*2.1)
        colors.push(thread,thread,thread)
        slack.push(27*row*i*(side-i)/steps**3)
        if (i<side) {
          indices.push(base,base+1,base+side+1)
          if (i+1<side) indices.push(base+1,base+side+2,base+side+1)
        }
      }
    }
  }
  for (const first of [0,1,4,5]) panel(masts[first],masts[first+1],masts[first+2])
  for (const z of [44,49]) {
    const color = new THREE.Color(z===44 ? 0xf6efd8 : 0xc55e34)
    const apex = points.length/3
    points.push(7.18,3.12,z)
    colors.push(...color.toArray())
    slack.push(0)
    for (let i=0;i<=48;i++) {
      const a = i*Math.PI/24, dx = Math.cos(a), dz = Math.sin(a)
      const sag = Math.sin(i*Math.PI/4)**2
      const top = points.length/3
      for (const [r,h,shade] of [[.88,2.87-.034*sag,1],[1.66,2.5-.064*sag,.85],
        [1.66,2.38-.089*sag,.79],[1.66,2.36-.089*sag,1.42]]) {
        points.push(7.18+r*dx,h,z+r*dz)
        colors.push(color.r*shade,color.g*shade,color.b*shade)
        slack.push(.21*sag)
      }
      if (i) {
        indices.push(apex,top,top-4)
        for (let j=top;j<top+3;j++) indices.push(j-4,j,j+1,j-4,j+1,j-3)
      }
    }
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  shape.setAttribute('slack',new THREE.Float32BufferAttribute(slack,1))
  shape.setIndex(indices)
  shape.computeVertexNormals()
  const sail = new THREE.Mesh(shape,new THREE.MeshStandardMaterial({
    color: 0xf1debc, roughness: .94, side: THREE.DoubleSide, vertexColors: true,
  }))
  sail.material.onBeforeCompile = shader => {
    shader.uniforms.breeze = breeze
    shader.vertexShader = 'attribute float slack; uniform float breeze; varying vec2 canvasPoint;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        canvasPoint = position.xz;
        transformed.y += slack*(.071*sin(.82*breeze+.77*position.x+.46*position.z)
          +.033*cos(1.6*breeze+.73*position.z));`)
    shader.fragmentShader = 'varying vec2 canvasPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float panel = dot(canvasPoint,vec2(.745,.138));
      float seam = abs(fract(panel)-.5);
      diffuseColor.rgb *= .976-.27*(1.-smoothstep(.01,.017+fwidth(panel),seam))/(1.+21.*fwidth(panel));
    `)
  }
  sail.castShadow = sail.receiveShadow = true
  return sail
}

// A level stone inlay at the turn onto the lookout. North follows the
// survey, not the direction of the promenade or the player's camera.
function windRose() {
  const stone = sign(1024,1024,ctx => {
    ctx.translate(512,512)
    ctx.rotate(urcaDeck.heading)
    ctx.fillStyle = '#5b5144'
    ctx.fillRect(-730,-730,1460,1460)
    const circle = Math.PI*2
    for (let row=1;row<=32;row++) {
      const r = row*16, count = Math.round(Math.PI*r/8)
      for (let i=0;i<count;i++) {
        const a = (i+row*.38)*circle/count, step = circle/count
        const spoke = Math.cos(a*8) > 0
        const black = row===30 || row===25 || (row>25 && row<30 && spoke)
        const tone = Math.round((black ? 56 : 163)+16*Math.cos(31*row+23*i))
        ctx.fillStyle = `rgb(${tone+12},${tone+5},${tone-8})`
        ctx.beginPath()
        ctx.arc(0,0,r-.9,a,a+step*.94)
        ctx.arc(0,0,r-15,a+step*.94,a,true)
        ctx.fill()
      }
    }
    for (let i=0;i<16;i++) {
      const length = i%2 ? 163 : i%4 ? 246 : 313
      for (const side of [-1,1]) {
        ctx.fillStyle = side===1 ? '#987849' : '#353e37'
        ctx.beginPath()
        ctx.moveTo(0,0);ctx.lineTo(0,-length);ctx.lineTo(42*side,-74);ctx.fill()
      }
      if (i%4===0) {
        ctx.fillStyle = '#3b3830'
        ctx.textAlign = 'center'
        ctx.font = 'bold 64px Georgia'
        ctx.fillText(['N','L','S','O'][i/4],0,-333)
      }
      ctx.rotate(circle/16)
    }
    for (const r of [52,389,484,506]) {
      ctx.beginPath();ctx.arc(0,0,r,0,circle)
      ctx.strokeStyle = '#907145';ctx.lineWidth = 7;ctx.stroke()
    }
  },{emissive:0,roughness:.76,metalness:.09})
  stone.bumpMap = stone.map
  stone.bumpScale = .008
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.08,80).rotateX(-quarterTurn),stone)
  rose.position.set(-9.83,.008,urcaDeck.lookout)
  rose.receiveShadow = true
  return rose
}

function promenade(shell: Architecture, k: Architecture, s: Surfaces, plants: Garden) {
  const { length, lookout, height } = urcaDeck
  const first = -9.65, last = length+9.65
  const low = lookout-8.7, high = lookout+8.7
  const left = -6.55, right = 4.02
  const y = (z: number) => height(z)-urcaDeck.start.y
  const west = urcaDeck.from(false), east = urcaDeck.from(true)
  const deck = decking(s)
  const wave = mosaic(1,1)
  wave.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vMapUv = vBumpMapUv = vec2(position.z/2.64, (position.x-1.36)/1.14);`)
  }
  for (const [a,b] of [[first,86],[86,140],[140,last]]) {
    const h0 = y(a), h1 = y(b), middle = (left+right)/2
    shell.beam(deck,[middle,h0-.15,a],[middle,h1-.15,b],right-left,.3)
    for (const x of [left+.38,right-.38]) shell.beam(slate,[x,h0-.56,a],[x,h1-.56,b],.28,.54)
    for (const x of [left+.17,right-.17]) k.beam(s.timberDark,[x,h0-.016,a],[x,h1-.016,b],.29,.05)
    k.beam(wave,[1.93,h0,a],[1.93,h1,b],1.14,.018)
    for (const x of [1.34,2.52]) k.beam(s.timberDark,[x,h0,a],[x,h1,b],.049,.023)
    if (a === first) {
      rail(k,[left,0,a],[left,0,low],s.timber)
      rail(k,[left,0,high],[left,0,b],s.timber)
      rail(k,[right,0,a],[right,0,west.along(right,-1.65)])
      rail(k,[right,0,west.along(right,1.65)],[right,0,18])
      rail(k,[right,0,54],[right,0,b])
    } else {
      rail(k,[left,h0,a],[left,h1,b],s.timber)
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
  shell.box(deck,-10.86,-.19,lookout,8.62,.38,17.4)
  for (const z of [low, high]) {
    rail(k,[left,0,z],[-15.02,0,z],s.timber)
    shell.box(0x99876b,-14.1,-12.5,z,.84,24.58,.8)
    shell.beam(slate,[-14.1,-6.61,z],[left,-.43,z],.39)
  }
  rail(k,[-15.02,0,low],[-15.02,0,high],s.timber)
  for (const z of [low+.67,high-.67]) {
    k.box(s.stone,-9.43,.213,z,4.65,.424,1.01)
    k.box(s.timber,-9.43,.439,z,4.77,.091,1.087)
    k.box(0x312819,-9.43,.488,z,4.36,.025,.78)
    k.contactPad(-9.43,.014,z,6.69,1.96)
    for (let i=0;i<8;i++) {
      plants.shrub(-11.34+.54*i,.513,z+.16*Math.sin(i*4),.6+.28*Math.cos(z+i)**2,i%3===0)
    }
    plants.tree(-8.74,.51,z,3.67+.27*Math.sin(z))
  }
  const guide = sign(1536,280,ctx => {
    ctx.fillStyle = '#393b32';ctx.fillRect(0,0,1536,280)
    ctx.fillStyle = '#d4be88'
    ctx.font = 'italic 52px Georgia';ctx.fillText('Oceano Atlântico',43,75)
    ctx.font = 'bold 28px Inter, Arial'
    ctx.fillText('MORRO DA URCA    /    220 m',1023,67)
    ctx.fillRect(41,171,1450,3)
    ctx.beginPath()
    ctx.moveTo(231,172);ctx.quadraticCurveTo(293,89,383,172)
    ctx.moveTo(854,172);ctx.bezierCurveTo(964,151,952,118,1007,137)
    ctx.bezierCurveTo(1089,61,1154,148,1310,172);ctx.fill()
    ctx.font = '34px Georgia'
    ctx.fillText('Ilha de Cotunduba',169,235)
    ctx.fillText('Praia Vermelha',613,235)
    ctx.fillText('Morro da Babilônia',1057,235)
  },{emissive:.08,roughness:.49,metalness:.32})
  k.box(s.bronze,-14.97,.815,71.97,.063,.427,2.25)
  k.panel(guide,-14.934,.815,71.97,2.21,.399,quarterTurn)

  pavilion(shell,k,s)
  shell.box(mosaic(1,14),3.81,-.003,36,2.56,.022,36)
  for (const x of [2.48,5.15]) k.box(s.timberDark,x,.005,36,.095,.022,36.01)
  for (const z of [18,54]) k.box(s.timberDark,3.82,.005,z,2.71,.023,.14)
  for (const [x,z,length,h] of [[3.58,10.84,3.63,4.98],[3.73,18.83,3.85,4.24],
    [4.11,28.89,3.05,0],[3.91,40.11,3.66,0],[3.94,52.31,3.23,4.76],
    [-6.12,20.34,3.56,3.61],[-6.12,48.37,3.17,3.38],[3.61,84.33,2.51,4.13]]) {
    k.box(s.stone,x,.235,z,.81,.47,length)
    k.box(0x453927,x,.48,z,.73,.032,length-.12)
    for (const side of [-1,1]) k.box(s.timber,x+side*.389,.485,z,.107,.068,length)
    k.contactPad(x,.012,z,1.92,length*1.42)
    if (h) plants.tree(x,.47,z,h)
    for (let i=0;i<6;i++) {
      plants.shrub(x+.16*Math.sin(i*7.6),.51,z+length*(i-2.5)*.153,.51+.28*Math.sin(z+i)**2,i%2===0)
    }
  }
  for (const z of [15.86,57.12,62]) {
    const x = 3.64
    k.box(s.timberDark,x,.23,z,.41,.46,.41)
    for (let j=0;j<9;j++) k.box(s.timber,x-.22,.23,z-.16+j*.04,.021,.43,.025)
    k.rod(slate,[x,.45,z],[x,.64,z],.215,14)
    k.rod(0x1d2223,[x,.64,z],[x,.65,z],.156,14)
  }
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
  for (const z of [7,135]) {
    const base = y(z)
    shell.box(s.timberDark,3.52,base+1.68,z,.189,3.36,.191)
    k.box(s.steel,3.52,base+.17,z,.22,.34,.23)
    k.beam(s.timberDark,[3.52,base+2.07,z],[2.49,base+3.21,z],.124)
    k.box(s.timberDark,1.71,base+3.29,z,4.14,.142,.16)
    k.box(dark,1.34,base+2.77,z,3.19,.76,.128)
    k.panel(outbound,1.34,base+2.77,z-.069,3.16,.711,halfTurn)
    k.panel(back,1.34,base+2.77,z+.069,3.16,.711)
  }
  for (const z of [14,55,64,145]) bench(k,3.69,y(z),z)
  // Step the planted loggia down the grade while its roof follows the
  // ramp. Recess the glazing behind the timber screens and columns.
  shell.beam(cream,[10.21,y(91.85)+4.52,91.85],[10.21,y(129.65)+4.52,129.65],11.8,.36)
  shell.beam(green,[4.26,y(91.85)+4.46,91.85],[4.26,y(129.65)+4.46,129.65],.23,.47)
  for (let j=0;j<6;j++) {
    const z = 95 + 6.3*j
    const h = y(z)
    shell.box(s.stone,10.5,h-8.3,z,13,17,6.3)
    shell.box(0x254643,12.17,h+2.24,z,7.4,4.53,6.3)
    shell.box(cream,5.97,h+2.13,z-3.08,.32,4.85,.3)
    shell.beam(green,[5.97,h+2.52,z-3.08],[4.42,h+4.52,z-3.08],.19)
    k.panel(s.glass,6.03,h+2.27,z,6.18,3.49,-quarterTurn)
    k.box(s.timberDark,6.08,h+3.98,z,.24,.28,6.32)
    for (const dz of [-2.04,0,2.04]) k.box(s.metal,6.02,h+2.18,z+dz,.08,3.71,.054)
    for (let i=0;i<6;i++) k.box(s.timber,5.93,h+2.12,z+(j%2 ? 1 : -1)*(.84+i*.39),.41,3.77,.086,0,.79)
    k.box(s.stone,4.99,h+.18,z,1.74,.66,6.32)
    k.box(0x483925,5,h+.522,z,1.46,.053,6.23)
    for (let i=0;i<10;i++) plants.shrub(4.9+.37*Math.sin(i*12.2),h+.54,z-2.74+i*.62,.83+.66*Math.cos(i*8+z)**2,i%3!==0)
    if (j===0 || j===5) plants.palm(4.18,h+.51,z,8.68,3.1,z+.49)
  }
}

export async function createRioStations(light: RioLight, terrain: THREE.BufferGeometry, canopyHeight: THREE.Texture,
  surface: THREE.Texture) {
  const wind = light.windTime
  const [s,foliage,visitors] = await Promise.all([
    loadSurfaces(),gardenMaterials(wind),loadRioVisitors(),
  ])
  const group = new THREE.Group()
  const square = createPraia(terrain,s,light,canopyHeight,foliage,surface,wind)
  const clock = stationClock()
  const stops = [
    [rioLower, rioLower.bottom, praia], [rioLower, rioLower.top, urca],
    [rioUpper, rioUpper.bottom, urca], [rioUpper, rioUpper.top, peak],
  ] as const
  const waitingAt: Visitor[][] = [
    [
      ['clerk','work',-14.89,0,-4.93,.07,2.9], ['polo','listen',-13.73,0,-4.94,-.11,3.3],
      ['orchid','talk',-13.71,0,-3.28,-3.09,8.36,.964], ['stripes','wait',-14.94,0,-3.31,3.08,2.64,.988],
      ['blue','talk',-13.73,0,4.96,3.08,10.43,.948], ['grey','listen',-13.84,0,3.25,-.07,11.2],
      ['denim','talk',-5.46,0,3.58,1.76,5.27], ['mint','listen',-4.22,0,3.47,-1.28,13.12,.971],
      ['navy','watch',-8.69,0,-3.49,.93,1.68,.964],
    ],
    [['singlet','wait',-3.75,0,-3.63,-1.07,3.88],['grey','phone',-8.44,0,3.65,-.34,12.1]],
    [['stripes','talk',-5.21,0,3.45,1.32,14.3],['mint','listen',-4.18,0,3.77,-1.78,11.8]],
    [
      ['blue','watch',-8.16,0,-3.34,.54,3.73],['orchid','phone',-5.02,0,3.22,2.23,5.34],
      ['navy','picture',-43.59,3,-14.71,-1.23,15.4], ['runner','bench',-35,3,-8.08,-1.57,7.1],
      ['grey','talk',-43.64,3,-3.25,-2.85,9.6,.97], ['denim','listen',-43.59,3,-4.54,-.3,23.4],
    ],
  ]
  const platforms = stops.map(([line, at, name], i) => {
    const shell = new Architecture(), k = new Architecture()
    hall(shell,k,s,i+1)
    const illuminate = stationLights(k,s,light,i+1)
    k.box(s.steel,-11.79,2.87,-2.46,.145,.575,2.01)
    k.panel(clock.material,-11.87,2.87,-2.46,1.91,.54,-quarterTurn)
    k.panel(clock.material,-11.71,2.87,-2.46,1.91,.54,quarterTurn)
    for (const z of [-3.2,-1.72]) k.rod(s.steel,[-11.8,2.97,z],[-11.8,3.81,z],.031)
    const plants: Site[] = [[-10.45,0,3.62],[-10.45,0,-3.62]]
    if (name === praia) {
      entrance(shell,k,s)
      plants.push([-18.67,0,5.13],[-21.46,0,-4.86],[-16.37,0,-4.8])
    } else if (name === peak) {
      summit(shell,k,s)
      plants.push([-35.25,3,-16.71],[-35.28,3,2.86],[-43.88,3,3.91])
    } else bridge(shell,k,s,line === rioUpper)
    const people = visitors(waitingAt[i])
    const garden = new Garden(k,foliage)
    garden.pots(plants)
    const bank = i===1 ? urcaBank(k,s,terrain,foliage) : null
    const detail = k.finish()
    detail.add(garden.finish(),people.group)
    if (bank) detail.add(bank)
    const station = shell.finish()
    station.add(detail)
    station.name = `${i+1} · ${name}`
    station.rotation.y = line.heading
    station.position.copy(at)
    illuminate(station)
    group.add(station)
    return { detail, at, people }
  })
  const shell = new Architecture(), k = new Architecture()
  const garden = new Garden(k,foliage)
  promenade(shell,k,s,garden)
  const sail = shades(k,s,wind)
  const illuminate = stationLights(k,s,light,0)
  garden.pots([[-14,0,67.1],[-14.08,0,82.68],[3.57,0,60],[3.61,-4,143],[5.87,0,38.94],[6.11,0,20.26]])
  const terraceLife = visitors([
    ['polo','work',9.62,.096,24.61,-1.57,5.18],['mint','wait',7.21,0,24.27,1.32,13.29,.977],
    ['navy','listen',6.58,0,24.94,2.05,4.42,.973],['clerk','phone',5.92,0,26.78,.91,6.3,.967],
    ['denim','table',6.376,0,44,1.571,18.23],['grey','table',7.872,0,44,-1.571,2.16,.963],
    ['stripes','picture',-6.01,0,40.56,-1.27,6.28],['orchid','listen',-6.04,0,41.76,-1.97,9.03,.973],
    stroll('runner',9,8.78,.974),stroll('blue',89,6.84,.956),
    ['singlet','watch',-14.39,0,80.21,-1.95,1.35,.981],['umber','wait',-14.46,0,79.17,-1.26,5.56],
    ['denim','picture',-6.04,-4,145.86,-.67,8.76,.969],['grey','listen',-6.03,-4,147.23,-1.62,16.34],
  ])
  const terrace = shell.finish()
  const detail = k.finish()
  detail.add(garden.finish(),terraceLife.group,windRose())
  terrace.add(detail,sail)
  terrace.position.copy(urcaDeck.start)
  terrace.rotation.y = urcaDeck.heading
  illuminate(terrace)
  terrace.name = 'Morro da Urca · Praça dos Bondes'
  const waiting = createPassengerCar('rio',light.lampPower,light.sunDir.value)
  if (waiting.lighting) waiting.car.remove(waiting.lighting.lamp)
  waiting.setDoorOpening({ phase: 'station', doorPlug: 1, doorSlide: 1 })
  group.add(terrace,createLift('praia'),waiting.car,square.group)
  const riders = visitors([
    ['navy','wait',-1.04,.02,-1.79,-2.18,11.24,.977],['grey','watch',-1.14,.02,-.81,-1.31,7.6],
    ['blue','talk',.78,.02,-1.41,.37,16.6,.963],['orchid','listen',1.01,.02,-.52,-2.93,5.2],
    ['mint','phone',-.51,.02,1.46,-1.94,5.18,.961],['umber','watch',1.02,.02,1.11,1.08,7.52],
  ])
  return {
    group, riders,
    update(time: number, trip: Journey, eye: THREE.Vector3) {
      clock.update(trip.stationSeconds)
      square.update(time,eye)
      parkAtUrca(waiting,!trip.upperLine)
      waiting.lighting?.setLevel(light.lampPower.value)
      waiting.car.visible = eye.distanceToSquared(waiting.car.position) < 215 ** 2
      for (const stop of platforms) {
        stop.detail.visible = eye.distanceToSquared(stop.at) < 175 ** 2
        if (stop.detail.visible) stop.people.update(time,eye)
      }
      detail.visible = eye.distanceToSquared(urcaDeck.start) < 275 ** 2
      if (detail.visible) terraceLife.update(time,eye)
    },
  }
}
