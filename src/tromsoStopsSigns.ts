import * as THREE from 'three'
import { makeCanvas, sign } from './architecture'

const enamel = '#18272d', ivory = '#fff5df', red = '#c03639'

function lettering(text: string, sub: string, width = 1024) {
  return sign(width, 192, ctx => {
    ctx.fillStyle = enamel
    ctx.fillRect(0, 0, width, 192)
    ctx.fillStyle = red
    ctx.fillRect(0, 0, 18, 192)
    ctx.fillStyle = ivory
    ctx.font = '600 103px Arial, sans-serif'
    ctx.fillText(text, 56, 128, width * .61)
    ctx.font = 'bold 42px Arial, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(sub, width - 48, 115, width * .257)
    ctx.fillStyle = '#8d9798'
    for (const x of [30, width - 17]) {
      for (const y of [17, 175]) {
        ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 2 * Math.PI); ctx.fill()
      }
    }
  }, { emissive: .29, roughness: .58 })
}

function linePoster() {
  return sign(1120, 760, ctx => {
    ctx.fillStyle = '#d7dcd5'
    ctx.fillRect(0, 0, 1120, 760)
    ctx.fillStyle = '#e49773'
    ctx.beginPath(); ctx.arc(795, 353, 125, 0, Math.PI * 2); ctx.fill()
    for (const [i, color] of ['#b2c3c9', '#8195a0', '#556e7a'].entries()) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (let x = 0; x <= 1120; x += 4) {
        const y = 358 + i * 51 + 39 * Math.sin(.023 * x + i) + 27 * Math.cos(.041 * x - i) + 4 * Math.sin(x)
        ctx.lineTo(x, y)
      }
      ctx.lineTo(1120, 571); ctx.lineTo(0, 571); ctx.fill()
    }
    ctx.fillStyle = '#40788b'
    ctx.fillRect(0, 490, 1120, 270)
    ctx.fillStyle = '#26434b'
    ctx.beginPath()
    ctx.moveTo(0, 644); ctx.lineTo(244, 551); ctx.lineTo(454, 544)
    ctx.lineTo(656, 448); ctx.lineTo(876, 281); ctx.lineTo(1120, 239)
    ctx.lineTo(1120, 760); ctx.lineTo(0, 760); ctx.fill()
    ctx.strokeStyle = enamel
    ctx.lineWidth = 5
    ctx.beginPath(); ctx.moveTo(237, 512); ctx.quadraticCurveTo(581, 386, 908, 202); ctx.stroke()
    for (const [x, y] of [[237, 512], [908, 202]]) {
      ctx.fillStyle = ivory
      ctx.beginPath(); ctx.arc(x, y, 15, 0, 2 * Math.PI); ctx.fill(); ctx.stroke()
    }
    ctx.fillStyle = red
    ctx.fillRect(562, 383, 54, 39)
    ctx.fillStyle = enamel
    ctx.fillRect(566, 388, 46, 22)
    ctx.fillRect(587, 363, 4, 20)
    ctx.font = 'bold 35px Arial'
    ctx.fillText('Storsteinen', 812, 117)
    ctx.font = '28px Arial'
    ctx.fillText('421 moh.', 813, 156)
    ctx.font = 'bold 70px Arial'
    ctx.fillText('Fra fjord til fjell', 59, 115)
    ctx.font = 'bold 24px Arial'
    ctx.fillText('FJELLHEISEN     /     TROMSØ     /     SIDEN 1961', 62, 165)
    ctx.fillStyle = ivory
    ctx.font = 'bold 35px Arial'
    ctx.fillText('Tromsdalen', 174, 615)
    ctx.font = '26px Arial'
    ctx.fillText('Solliveien', 175, 652)
    ctx.fillText('Reisetid    4 min', 847, 698)
  }, { metalness: 0, roughness: .78, emissive: .12 })
}

function menu() {
  return sign(608, 720, ctx => {
    ctx.fillStyle = '#242926'
    ctx.fillRect(0, 0, 608, 720)
    ctx.fillStyle = '#edc696'
    ctx.font = 'italic 68px Georgia, serif'
    ctx.fillText('Fjellstua', 57, 103)
    ctx.fillRect(58, 145, 490, 2)
    ctx.font = '42px Georgia, serif'
    ctx.fillStyle = ivory
    for (const [i, item] of ['Kaffe', 'Varm kakao', 'Te med honning', 'Kanelbolle', 'Vaffel med brunost', 'Dagens suppe'].entries()) {
      ctx.fillText(item, 60, 229 + i * 72 + (i < 3 ? 0 : 39))
    }
  }, { emissive: .09, roughness: .98, metalness: 0 })
}

function chart(map: HTMLImageElement) {
  return sign(1408,800,ctx => {
    ctx.fillStyle = ivory
    ctx.fillRect(0,0,1408,800)
    ctx.drawImage(map,20,20,760,760)
    const point = (x: number,z: number) => [20+(x+5520)*760/7300,20+(z+4880)*760/7300] as const
    ctx.fillStyle = enamel
    ctx.font = 'italic 36px Georgia'
    ctx.fillText('Tromsøya',276,298)
    ctx.font = 'italic 27px Georgia'
    ctx.fillText('Tromsdalen',616,449,151)
    ctx.fillStyle = ivory
    ctx.save()
    ctx.translate(348,706)
    ctx.rotate(-1.058)
    ctx.font = 'italic 27px Georgia'
    ctx.fillText('Tromsøysundet',0,0,181)
    ctx.restore()
    ctx.textAlign = 'center'
    ctx.font = 'bold 25px Arial'
    ctx.fillText('N',59,61)
    ctx.beginPath()
    ctx.moveTo(59,71); ctx.lineTo(47,119); ctx.lineTo(59,108); ctx.lineTo(71,119); ctx.fill()
    ctx.beginPath()
    ctx.moveTo(...point(-1136,-1697)); ctx.lineTo(...point(-390,-1280)); ctx.lineTo(...point(-274,-1142))
    ctx.lineWidth = 6
    ctx.strokeStyle = ivory
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(...point(-196,-273)); ctx.lineTo(...point(188,262))
    ctx.strokeStyle = red
    ctx.stroke()
    ctx.fillStyle = red
    ctx.beginPath(); ctx.arc(...point(188,262),12,0,2*Math.PI); ctx.fill()
    ctx.textAlign = 'left'
    ctx.font = 'bold 26px Arial'
    ctx.fillText('Du er her',629,596)
    ctx.fillStyle = enamel
    ctx.font = 'bold 80px Georgia'
    ctx.fillText('Tromsø',838,137)
    ctx.font = 'bold 24px Arial'
    ctx.fillText('STORSTEINEN    /    421 MOH.',842,198)
    ctx.fillStyle = red
    ctx.fillRect(842,233,489,4)
    const sites = [
      ['Polaria',-1631,-471], ['Tromsø domkirke',-1397,-1054],
      ['Tromsøbrua',-563,-1374], ['Ishavskatedralen',-202,-1050],
    ] as const
    sites.forEach(([name,x,z],i) => {
      const y = 306+i*86
      for (const [u,v] of [point(x,z), [863,y]]) {
        ctx.fillStyle = enamel
        ctx.beginPath(); ctx.arc(u,v,19,0,2*Math.PI); ctx.fill()
        ctx.fillStyle = ivory
        ctx.font = 'bold 25px Arial'
        ctx.textAlign = 'center'
        ctx.fillText(String(i+1),u,v+9)
      }
      ctx.fillStyle = enamel
      ctx.font = '36px Arial'
      ctx.textAlign = 'left'
      ctx.fillText(name,912,y+12)
    })
    ctx.font = '25px Arial'
    ctx.fillText('Kartgrunnlag ©Kartverket',841,738)
  }, { emissive:.21,roughness:.84,metalness:0 })
}

function stationClock() {
  const [canvas, ctx] = makeCanvas(320, 320)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshBasicMaterial({ map, alphaTest: .5 })
  ctx.translate(160, 160)
  let minute = -1
  return {
    material,
    update(seconds: number) {
      const now = Math.floor(seconds / 60)
      if (now === minute) return
      minute = now
      ctx.fillStyle = '#eee3ce'
      ctx.beginPath(); ctx.arc(0, 0, 158, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = enamel
      for (let j = 0; j < 60; j++) {
        ctx.rotate(Math.PI / 30)
        if (j % 5) ctx.fillRect(-1, -145, 2, 9)
        else ctx.fillRect(-6, -145, 12, 26)
      }
      for (const [turns, width, length] of [[now / 720, 14, 84], [now / 60, 9, 121]]) {
        ctx.save()
        ctx.rotate(turns * Math.PI * 2)
        ctx.fillRect(-width / 2, -length, width, length + 18)
        ctx.restore()
      }
      ctx.fillStyle = red
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill()
      map.needsUpdate = true
    },
  }
}

export function signs(map: HTMLImageElement) {
  return {
    base: lettering('Fjellheisen', 'T R O M S Ø', 1140),
    peak: lettering('Storsteinen', '421 moh.'),
    valley: lettering('Tromsdalen', 'Solliveien'),
    tickets: lettering('Billetter', 'Tickets', 834),
    cafe: lettering('Fjellstua', 'K A F É', 834),
    terrace: lettering('Utsiktsterrasse', 'Utgang', 1188),
    poster: linePoster(),
    chart: chart(map),
    menu: menu(),
    clock: stationClock(),
  }
}

export type Signs = ReturnType<typeof signs>
