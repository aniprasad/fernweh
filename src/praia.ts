import * as THREE from 'three'
import { Architecture, sign, type Surfaces } from './architecture'
import { rioLower } from './lift'
import { createTrafficFleet, type TrafficLane } from './traffic'

type Point = [x: number, z: number]
const { bottom, heading } = rioLower
const left = -216, top = -20, width = 400, depth = 300
const cream = 0xece1c7

// IPP Logradouros, in the boarding frame of Estação I. The distant city
// layer omits square perimeters (Prç); here they pass directly under the car.
const perimeter: Point[] = [
  [38,141],[17,157],[-51,187],[-90,207],[-103,196],[-106,192],[-112,128],[-123,104],
  [-126,95],[-125,85],[-120,76],[-114,72],[-99,69],[4,89],[17,96],[28,105],[39,105],[50,115],[53,129],
]
function road(points: Point[], loop = false) {
  return new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x,0,z)),loop)
}

// Drape markings on the actual rendered triangles. Raycast just this small
// patch at build time so the wheels don't float on a second height grid.
function ground(terrain: THREE.BufferGeometry, map: THREE.Texture) {
  const input = terrain.getAttribute('position')
  const index = terrain.getIndex()
  if (!index) throw new Error('Missing Praia Vermelha terrain faces.')
  const positions: number[] = [], uv: number[] = []
  const c = Math.cos(heading), s = Math.sin(heading)
  for (let i=0; i<index.count; i+=3) {
    for (let j=0; j<3; j++) {
      const v = index.getX(i+j)
      const dx = input.getX(v)-bottom.x, dz = input.getZ(v)-bottom.z
      const x = c*dx-s*dz, z = s*dx+c*dz
      if (!j && (x < left-36 || x > left+width+36 || z < top-36 || z > top+depth+36)) break
      positions.push(x,input.getY(v),z)
      uv.push((x-left)/width,(z-top)/depth)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo,new THREE.MeshLambertMaterial({
    map, alphaTest: .48, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }))
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  function height(x: number, z: number) {
    ray.ray.origin.set(x,100,z)
    const hit = ray.intersectObject(mesh,false)[0]
    if (!hit) throw new Error(`Missing ground beneath Praia Vermelha at ${x}, ${z}.`)
    return hit.point.y
  }
  return { mesh, height }
}

function campus(s: Surfaces, span: number, depth: number, paint: number) {
  const k = new Architecture()
  k.box(paint,0,16,0,span,26,depth)
  k.box(s.concrete,0,6,0,span+.6,8,depth+.6)
  k.box(0xe5dac3,0,29.13,0,span+.9,.52,depth+.9)
  k.box(0x887f70,0,29.46,0,span-1,.16,depth-1)
  for (const side of [-1,1]) {
    const z = depth/2*side, x = span/2*side
    k.box(0x9e7048,0,29.92,z,span,.76,.46)
    k.box(0x9e7048,x,29.92,0,.46,.76,depth)
    for (let i=0; i<5; i++) {
      const y = 11.83+i*3.68
      k.box(0x705943,0,y-1.33,z,span,.3,.51)
      k.box(0xb3a48b,x,y-1.33,0,.51,.32,depth)
      for (let j=1; j<span/3; j++) {
        const u = j*3-span/2
        k.box((i+j)%5 ? 0x314244 : 0x505d61,u,y,z,1.77,2.38,.07)
        k.box(0xd2c4ab,u,y,z+.05*side,.075,2.42,.09)
        k.box(0xf0e2cc,u,y+1.21,z,2.19,.16,.69)
        k.box(0xdfd1b6,u,y-1.13,z,1.97,.13,.41)
      }
      for (let j=1; j<depth/3; j++) {
        const v = j*3-depth/2
        k.box(0x263c40,x,y,v,.08,2.33,1.8)
        k.box(0xdcc9ab,x,y+1.21,v,.77,.14,2.36)
        k.box(0xdcc9ab,x,y,v,.22,2.42,.085)
      }
    }
    for (let j=0; j<=span/6; j++) k.box(0xd8c3a5,j*6-span/2,19.27,z,.36,18.91,.6)
    for (let j=0; j<=depth/6; j++) k.box(0xd8c3a5,x,19.27,j*6-depth/2,.51,18.91,.38)
    k.box(cream,0,10,z,span+1,.32,1.17)
    k.box(0x463f39,0,8.27,z+.32*side,span-.56,2.97,.12)
    for (let j=0; j<=span/3; j++) k.box(0xab9b83,j*3-span/2,8.13,z+.31*side,.66,3.92,.49)
    k.box(s.concrete,side*span*.32,30.81,0,6.9,2.7,7.33)
    k.box(0x635a51,side*span*.32,32.3,0,7.2,.37,7.68)
  }
  for (let j=0;j<4;j++) {
    k.box(0x595b5b,0,30.1,j*3.5-5.4,8.8,1.3,2.7)
    for (let u=-3;u<=3;u+=3) k.rod(0x303638,[u,30.75,j*3.5-5.4],[u,30.84,j*3.5-5.4],1.15,12)
  }
  return k.finish()
}

function square(k: Architecture) {
  k.box(0x857861,-47,4.66,125,51,2.74,18.8)
  k.box(cream,-47,6.08,125,51.7,.21,19.4)
  k.box(0x487d78,-47,6.2,125,49.3,.055,17.1)
  for (let i=0;i<5;i++) k.box(0xaea697,-27,6.3+i*.25,125,12-i,.26,12-i)
  k.box(0x70685c,-27,9.2,125,6.2,3.6,6.2)
  k.box(0xb6a588,-27,14.4,125,3.67,8.07,3.67)
  for (const side of [-1,1]) {
    k.box(0x786956,-27,15.3,125+side*1.88,2.27,5.72,.11)
    k.box(0x253f37,-27+side*3.4,10,125,1.2,3.72,2.8)
    k.beam(0x263f37,[-27,19,125],[-27+side*1.82,20.11,125],.85)
  }
  k.box(0x2e4236,-27,19.11,125,1.7,2.96,1.52)
}

// Feathered fronds draped over curved ribbons. A single foliage batch covers
// the square, including the row of palms that rises past the cabin door.
function palms(k: Architecture, ctx: CanvasRenderingContext2D, height: (x: number,z: number) => number) {
  const leaves = sign(256,512, g => {
    g.fillStyle = '#ffffff'
    g.fillRect(126,0,5,512)
    for (let i=0;i<48;i++) {
      const t = i/48
      for (const side of [-1,1]) {
        const y = t*459, x = 128+side*(18+104*Math.sin(Math.PI*t)**.58)
        g.beginPath()
        g.moveTo(128,y)
        g.quadraticCurveTo(x,y+22,x,y+44)
        g.lineTo(128,y+6)
        g.fill()
      }
    }
  }, { emissive: 0, roughness: .89, metalness: 0 })
  leaves.side = THREE.DoubleSide
  leaves.vertexColors = true
  const points: number[] = [], colors: number[] = [], uv: number[] = [], idx: number[] = []
  function palm(x: number, z: number) {
    const y = height(x,z), phase = x*5+z*2
    const h = 10.9 + 2.12*Math.sin(phase), u = x+1.42*Math.cos(z), v = z+.95*Math.sin(x)
    k.rod(0x87715b,[x,y-.8,z],[u,y+h,v],.253,7)
    k.rod(0x5d7237,[u,y+h-.83,v],[u,y+h+.12,v],.38,8)
    ctx.strokeStyle = '#22261167'
    ctx.lineWidth = .5
    ctx.beginPath(); ctx.moveTo(x,z); ctx.lineTo(u-1.78*h,v+.24*h); ctx.stroke()
    const shade = ctx.createRadialGradient(u-1.78*h,v+.24*h,0,u-1.78*h,v+.24*h,5.75)
    shade.addColorStop(0,'#192217b8')
    shade.addColorStop(1,'#1f251b00')
    ctx.fillStyle = shade
    ctx.fillRect(u-1.78*h-6,v+.24*h-6,12,12)
    for (let i=0;i<19;i++) {
      const a = phase+i*2.4, dx = Math.cos(a), dz = Math.sin(a)
      const color = new THREE.Color([0x648032,0x435c27,0x536628,0x253f20][i%4])
      for (let j=0;j<=5;j++) {
        const t = j/5, r = t*(2.95+i*.11)
        const up = y+h+t*(4.63-i*.18)-t*t*3.64
        const b = points.length/3
        for (const side of [-1,1]) {
          points.push(u+r*dx+.92*side*dz,up,v+r*dz-.92*side*dx)
          const light = .47 + t*.58 + .22*Math.sin(j*31+phase)
          colors.push(color.r*light,color.g*light,color.b*light)
          uv.push((1+side)/2,t)
        }
        if (j) idx.push(b-2,b-1,b,b-1,b+1,b)
      }
    }
  }
  for (let i=0; i<13; i++) {
    const x = 7-i*8.4
    palm(x,98-x*.18)
    palm(x,151-x*.414)
  }
  for (let j=0;j<7;j++) {
    palm(-27-j*10,59-j*1.13)
    palm(43+j*12,91-j*1.33)
    palm(-28-j*9,30-j*.37)
  }
  for (const z of [55,66,79,90]) palm(18,z)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo,leaves)
}

function lane(path: THREE.CatmullRomCurve3, height: (x: number,z: number) => number,
  count: number, speed: number): TrafficLane {
  const length = path.getLength()
  const points = path.getSpacedPoints(Math.ceil(length/1.7))
  for (const [i,p] of points.entries()) {
    if (speed) {
      const tangent = path.getTangentAt(i/(points.length-1))
      p.x -= 2*tangent.z
      p.z += 2*tangent.x
    }
    p.y = height(p.x,p.z)+.035
  }
  return {
    length, count, speed, allowBus: false, allowVan: true,
    flowPulse: .21, waveCount: 2, shadowLift: .048, fadeStart: 0, fadeEnd: 0,
    sample(distance, lateral, out) {
      const t = distance/length*(points.length-1), i = Math.min(points.length-2,Math.floor(t))
      const a = points[i], b = points[i+1]
      out.lerpVectors(a,b,t-i)
      const m = lateral/Math.hypot(b.x-a.x,b.z-a.z)
      out.x += (b.z-a.z)*m
      out.z -= (b.x-a.x)*m
    },
  }
}

export function createPraia(terrain: THREE.BufferGeometry, s: Surfaces) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1536
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not draw the Praia Vermelha square.')
  ctx.scale(canvas.width/width,canvas.height/depth)
  ctx.translate(-left,-top)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const { mesh, height } = ground(terrain,map)
  const ring = road(perimeter,true)
  const paths = [
    ring, road([[27,105],[30,82],[24,41],[1,40],[-19,40],[-32,52],[-45,79]]),
    road([[50,115],[103,109],[172,101]]),road([[53,129],[68,126],[120,119],[174,114]]),
    road([[-90,207],[-106,219],[-123,247]]),road([[-151,51],[-114,72]]),
  ]
  const plaza = new Path2D()
  for (const p of ring.getPoints(256)) plaza.lineTo(p.x,p.z)
  ctx.fillStyle = '#647337'
  ctx.fill(plaza)
  ctx.save()
  ctx.clip(plaza)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#c1b497'
  for (const [x,z] of [[31,105],[-121,90],[-94,203],[31,144],[-121,125]]) {
    ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(-34,125);ctx.stroke()
  }
  ctx.fillStyle = '#b8b099'
  ctx.fillRect(-82,110,67,30)
  ctx.beginPath();ctx.arc(-27,125,19,0,2*Math.PI);ctx.fill()
  ctx.strokeStyle = '#776952'
  ctx.lineWidth = .91
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = '#66743f'
  ctx.fillRect(-36,30,67,46)
  ctx.fillRect(30,36,22,66)
  ctx.fillStyle = '#a99c89'
  ctx.fillRect(-38,2,80,35)
  ctx.fillRect(-113,30,80,38)
  ctx.fillRect(40,13,63,81)
  ctx.fillStyle = '#888478'
  ctx.fillRect(-26,28,47,7)
  ctx.fillStyle = '#ccc6b3'
  for (let x=-21; x<20; x+=6.8) ctx.fillRect(x,28,.21,5.7)
  ctx.fillStyle = '#6e8052'
  for (const x of [-10,5]) ctx.fillRect(x,53,11,22)
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const [color,size] of [['#a69e89',17],['#dbcaab',10.9],['#4c4b46',10.15],['#565653',7.6],['#f7dfa1',.22]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    if (size < 1) ctx.setLineDash([3.8,4])
    for (const path of paths) {
      ctx.beginPath()
      for (const p of path.getPoints(192)) ctx.lineTo(p.x,p.z)
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.fillStyle = '#e5dfd1'
  for (let j=0;j<11;j++) {
    ctx.fillRect(-7,35.6+j*.82,4,.46)
    ctx.fillRect(12.9+j*.84,118,.41,4.2)
  }
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = '#2823196e'
  ctx.fillRect(-61,121,35,7)
  ctx.fillRect(-7,5,22,5)
  ctx.fillRect(5,39,6,2)
  const k = new Architecture()
  square(k)
  const fronds = palms(k,ctx,height)
  const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
  const data = pixels.data
  let seed = 1912
  for (let i=0; i<data.length; i+=4) {
    if (!data[i+3]) continue
    seed = Math.imul(seed,1664525) + 1013904223
    const grain = ((seed >>> 24) - 128) * (data[i+1]>data[i] ? .29 : .12)
    data[i] += grain
    data[i+1] += grain
    data[i+2] += grain
  }
  ctx.putImageData(pixels,0,0)
  const campusEast = campus(s,72,48,0xe5c591)
  campusEast.position.set(-78,0,8)
  campusEast.rotation.y = -.34
  const campusWest = campus(s,54,30,0xe1d3b4)
  campusWest.position.set(74,0,52)
  campusWest.rotation.y = -1.47
  const fleet = createTrafficFleet([
    lane(ring,height,17,6.6),lane(road([[-22,31],[18,31]]),height,5,0),
  ],1912,new THREE.Sphere(new THREE.Vector3(-40,8,120),185))
  const group = k.finish()
  group.add(mesh,fronds,campusEast,campusWest,fleet.group)
  group.name = 'Praça General Tibúrcio'
  group.position.set(bottom.x,0,bottom.z)
  group.rotation.y = heading
  const localEye = new THREE.Vector3()
  return {
    group,
    update(time: number, eye: THREE.Vector3) {
      group.worldToLocal(localEye.copy(eye))
      fleet.group.visible = localEye.lengthSq() < 540 ** 2
      if (fleet.group.visible) fleet.update(time,localEye)
    },
  }
}
