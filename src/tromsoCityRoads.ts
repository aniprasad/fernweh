import * as THREE from 'three'
import { Bulbs, seedAt, Town, winter, type Path } from './tromsoCityParts'

type Section = { x: number, y: number, z: number, c: number, s: number, deck: boolean }
type Lane = { rows: Section[], step: number, speed: number, lane: number, spacing: number }
const { clamp, lerp, smoothstep } = THREE.MathUtils

function offset(p: Section, across: number, up = 0) {
  return new THREE.Vector3(p.x-p.s*across, p.y+up, p.z+p.c*across)
}

// The high point is not halfway across the sound. The surface survey climbs
// from 20.8 m to 40.2 m over the first 379 m, then falls to 5.8 m on Tromsøya.
function deckHeight(distance: number) {
  const x = Math.abs(distance-379)
  return 40.22-.0535*(Math.max(0,x-32)+Math.min(x,32)**2/64)
}

function alignment(town: Town, path: Path) {
  const { points, kind } = path
  const chainage = [0]
  for (let i=1; i<points.length; i++) {
    chainage.push(chainage[i-1]+points[i].distanceTo(points[i-1]))
  }
  const length = chainage[chainage.length-1]
  function station(x: number, z: number) {
    const i = points.findIndex(p => Math.abs(p.x-x) < .65 && Math.abs(p.z-z) < .65)
    return i < 0 ? -10000 : chainage[i]
  }
  const start = kind === 3 ? station(-274.47,-1142.17) : -10000
  const end = kind === 3 ? station(-1136.23,-1697.48) : -10000
  const ramp = kind === 3 ? station(-380,-680) : -10000
  const river = kind === 2 ? station(384,-1481) : -10000
  const crossing = kind === 1 && station(558,-1253) > 0 ? station(529,-1209) : -10000
  if (kind === 3 && (start < 0 || end <= start)) throw new Error('Invalid bridge alignment')
  function raw(u: number) {
    let lo = 0, hi = points.length-1
    while (hi-lo > 1) {
      const mid = (lo+hi) >> 1
      if (u >= chainage[mid]) lo = mid
      else hi = mid
    }
    const f = clamp((u-chainage[lo])/(chainage[hi]-chainage[lo]),0,1)
    return points[lo].clone().lerp(points[hi],f)
  }
  function at(u: number): Section {
    const main = u >= start-7 && u <= end+4
    const span = main ? 13 : kind >= 2 ? 5 : 2.1
    const a = raw(u-span), b = raw(u+span), p = raw(u)
    const mix = Math.min(1,u/span,(length-u)/span)*.25
    p.multiplyScalar(1-2*mix).addScaledVector(a,mix).addScaledVector(b,mix)
    const dir = b.sub(a).normalize()
    let y = town.height(p.x,p.z)
    let deck = false
    if (kind === 4) {
      y = 6+41*Math.sin(Math.PI*u/length)
      deck = true
    } else if (u > start-19 && u < end+11) {
      y = lerp(y,deckHeight(u-start),smoothstep(u,start-19,start)*(1-smoothstep(u,end,end+11)))
      deck = main
    } else if (Math.abs(u-ramp-38) < 39) {
      y = 10.46+.014*(u-ramp)
      deck = true
    } else if (Math.abs(u-river-25) < 26 || Math.abs(u-crossing-26) < 27) {
      y = kind === 1 ? 4.75 : 3.17
      deck = true
    }
    return { x: p.x, y: y+.095, z: p.z, c: dir.x, s: dir.z, deck }
  }
  return { length, start, end, ramp, at }
}

function bridge(town: Town, path: ReturnType<typeof alignment>, remote: boolean) {
  const { at, length } = path
  const start = remote ? 0 : path.start
  const end = remote ? length : path.end
  const count = Math.ceil((end-start)/(remote ? 42 : 8))
  const half = remote ? 5 : 6.24
  let a = at(start)
  for (let i=1; i<=count; i++) {
    const b = at(lerp(start,end,i/count))
    for (const side of [-1,1]) {
      const v = side*half
      town.panel([offset(a,v,.13),offset(b,v,.13),offset(b,v,-1.48),offset(a,v,-1.48)],0x918982,.116)
      if (remote) continue
      town.beam(offset(a,v,.15),offset(b,v,.15),.29,.46,0xd4dae3)
      town.beam(offset(a,v,1.51),offset(b,v,1.51),.095,.12,0x56585a)
      const p = offset(b,v,.84)
      town.box(p.x,p.y,p.z,.097,1.47,.092,0,0x56585a)
    }
    town.panel([offset(a,-half,-1.48),offset(a,half,-1.48),offset(b,half,-1.48),offset(b,-half,-1.48)],0x393945)
    a = b
  }
  function pier(u: number, fender = false) {
    const p = at(start+u)
    const angle = Math.atan2(p.s,p.c)
    const from = fender ? 2.1 : -1.1
    const w = remote ? 2.8 : fender ? 1.55 : 1.08
    for (const across of remote ? [0] : [-3.56,3.56]) {
      const foot = offset(p,across)
      town.box(foot.x,(p.y-1.39+from)*.5,foot.z,w,p.y-1.39-from,remote ? 5.6 : w,angle,0xb0b0b5,.045)
    }
    if (!remote) {
      town.box(p.x,p.y-1.86,p.z,w+.37,1.03,9.4,angle,0x999c9f)
      town.box(p.x,4.39,p.z,w*.79,.69,7.1,angle,0x656978)
    }
    if (fender) {
      town.box(p.x,.41,p.z,13.4,3.54,18,angle,0x5d5856)
      town.box(p.x,2.26,p.z,13.55,.37,18.4,angle,0xdedbd6)
      for (const side of [-1,1]) {
        const q = offset(p,side*8.3)
        town.box(q.x,3.8,q.z,.26,3.3,.26,angle,0x595966)
        town.harborLight(q.x,5.46,q.z,u < 379 ? 0x7affb3 : 0xff4727,.35,1.27)
      }
    }
  }
  if (remote) {
    for (let i=1; i<17; i++) pier(i*length/17)
  } else {
    // Leave the 80 m navigation span unobstructed.
    for (let i=1; i<=20; i++) pier(339*i/20,i === 20)
    for (let i=0; i<37; i++) pier(419+(end-start-419)*i/37,i === 0)
  }
}

function roadside(town: Town, rows: Section[], junctions: THREE.Vector3[]) {
  for (let i=4; i<rows.length-4; i+=8) {
    const p = rows[i], r = seedAt(p.z,p.x)
    const d = Math.hypot(p.x+196,p.z+273)
    if (d < 54 || d > 318 || p.deck || r < .27) continue
    const side = r > .6 ? 1 : -1
    const angle = Math.atan2(p.s,p.c)
    const q = offset(p,side*4.44)
    if (junctions.some(cross => Math.hypot(cross.x-q.x,cross.z-q.z) < 13)) continue
    const y = town.height(q.x,q.z)
    if (Math.abs(p.y-y) > 1.1) continue
    if (r > .43 && r < .77) {
      const slope = Math.atan2(rows[i+1].y-rows[i-1].y,5.74)
      const paint = r > .68 ? 0x853525 : r < .54 ? 0x546070 : 0xbbbfc7
      town.box(q.x,y+.43,q.z,4.36,.76,1.84,angle,paint,0,slope)
      town.box(q.x,y+1.02,q.z,2.79,.65,1.66,angle,0x273444,0,slope)
      town.box(q.x,y+1.38,q.z,2.73,.13,1.72,angle,0xdde2e8,0,slope)
    } else {
      const a = offset(rows[i-2],side*4.1), b = offset(rows[i+2],side*4.1)
      a.y = town.height(a.x,a.z)
      b.y = town.height(b.x,b.z)
      for (let j=0; j<=4; j++) {
        const post = a.clone().lerp(b,j*.25)
        town.box(post.x,post.y+.28,post.z,.124,1.19,.124,angle,0x63564b)
      }
      a.y += .63; b.y += .63
      town.beam(a,b,.141,.124,0x665b52)
      a.y += .28; b.y += .28
      town.beam(a,b,.106,.21,0xd9dfe4)
    }
  }
}

class Plough {
  private xyz: number[] = []
  private paint: number[] = []
  private index: number[] = []

  add(town: Town, p: Section, half: number, phase: number, main: boolean, connected: boolean) {
    const i = this.xyz.length/3
    for (const side of [-1,0,1]) {
      const q = offset(p,side*half)
      if (side && !p.deck) q.y = town.height(q.x,q.z)+.108
      this.xyz.push(q.x,q.y,q.z)
      this.paint.push(side,phase,Number(main),Number(p.deck))
    }
    if (connected) this.index.push(i-3,i-2,i, i-2,i+1,i, i-2,i-1,i+1, i-1,i+2,i+1)
  }

  install(town: Town) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3))
    geo.setAttribute('road',new THREE.Float32BufferAttribute(this.paint,4))
    geo.setIndex(this.index)
    town.add('Snowbanks, wheel tracks and bridge deck', new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...town.light }, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: `
        attribute vec4 road;
        varying vec4 lane;
        varying vec3 world;
        void main() {
          world = position;
          lane = road;
          gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        ${winter}
        varying vec4 lane;
        varying vec3 world;
        void main() {
          float across = abs(lane.x), mainRoad = lane.z;
          float road = across*(1.+.38*lane.w);
          float tyre = abs(abs(road-.44)-.16);
          float track = 1.-smoothstep(.017,.115,tyre);
          float ridge = smoothstep(.765,.972,across);
          float aa = max(.009,fwidth(road)*.5);
          float stripe = (1.-smoothstep(.019-aa,.019+aa,road))*min(1.,.037/aa);
          float dash = smoothstep(.27,.33,fract(lane.y*3.));
          float ice = mix(.53,.333,mainRoad)-.118*track;
          vec3 asphalt = mix(vec3(ice),vec3(.88,.899,.94),ridge);
          asphalt += mainRoad*stripe*dash*vec3(.5,.37,.104);
          asphalt += mainRoad*vec3(.24)*(1.-smoothstep(.018-aa,.018+aa,abs(road-.86)))*min(1.,.036/aa);
          float beam = exp(-12.*pow(abs(fract(lane.y+.5)-.5),2.));
          vec3 sodium = mix(vec3(1.,.567,.201),vec3(1.,.806,.513),lane.w);
          vec3 light = sodium*(.073+.52*beam+.076*lane.w)*lamps*(.74+.26*mainRoad);
          float approach = smoothstep(31.,51.,length(world.xz+vec2(196.,273.)));
          light *= approach;
          asphalt = mix(vec3(.79,.85,.926),asphalt,approach);
          gl_FragColor = vec4(polarAir(asphalt*skylight(vec3(0.,1.,0.))+light,world),1.);
        }`,
    })))
  }
}

function traffic(town: Town, lanes: Lane[]) {
  const cars = lanes.flatMap(route => {
    const length = route.step*(route.rows.length-1)
    const n = Math.floor(length/route.spacing)
    return Array.from({length: n}, (_,i) => {
      const seed = seedAt(route.rows[0].x+i,route.lane)
      const lengthwise = (i+.15+.7*seed)*length/n
      const bus = route.spacing < 140 && seed > .953
      return { route, length, lengthwise, seed, size: bus ? 10.9 : 4.04+seed*.84, bus }
    })
  })
  const shape = new THREE.BoxGeometry(1,1,1,1,3,1)
  const mesh = new THREE.InstancedMesh(shape,new THREE.ShaderMaterial({
    uniforms: { ...town.light },
    vertexShader: `
      varying vec3 paint, world;
      varying float glass;
      void main() {
        vec3 p = position;
        bool bus = length(instanceMatrix[0].xyz)>8.;
        if (p.y > .0 && !bus) p.xz *= mix(vec2(1.),vec2(.61,.79),p.y+.37);
        if (p.y > .0 && !bus) p.x -= .046;
        paint = instanceColor;
        glass = p.y;
        world = (instanceMatrix*vec4(p,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      ${winter}
      varying vec3 paint, world;
      varying float glass;
      void main() {
        vec3 color = mix(paint,vec3(.078,.132,.196),step(-.03,glass)*step(glass,.39));
        color *= .5+.5*smoothstep(-.48,-.25,glass);
        gl_FragColor = vec4(polarAir(color*skylight(vec3(0.,1.,0.)),world),1.);
      }`,
  }),cars.length)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const paint = new THREE.Color()
  const colors = [0xefefec,0x474f60,0x772a23,0x22364d,0xd2d3cf,0x363944,0x1d2124,0x98a2a9]
  const bulbs = new Bulbs()
  cars.forEach(({seed,bus},i) => {
    const tint = bus ? 0xc9362a : colors[Math.floor(seed*colors.length)]
    mesh.setColorAt(i,paint.setHex(tint,THREE.LinearSRGBColorSpace))
    for (let j=0; j<2; j++) bulbs.add(0,0,0,seed < .54 ? 0xffe4bb : 0xd9efff,.17,1.03)
    for (let j=0; j<2; j++) bulbs.add(0,0,0,0xff4725,.13,.8)
  })
  town.add('Commuters and buses',mesh)
  const lights = bulbs.install(town,'Headlights and tail lamps').setUsage(THREE.DynamicDrawUsage)
  const part = new THREE.Object3D()
  const clock = town.light.time
  return (eye: THREE.Vector3) => {
    const t = clock.value
    for (let i=0; i<cars.length; i++) {
      const { route, length, lengthwise, size, bus } = cars[i]
      const forward = Math.sign(route.lane)
      const phase = THREE.MathUtils.euclideanModulo(lengthwise+t*route.speed,length)
      const position = (forward > 0 ? phase : length-phase)/route.step
      const j = Math.min(route.rows.length-2,Math.floor(position)), f = position-j
      const a = route.rows[j], b = route.rows[j+1]
      const c = lerp(a.c,b.c,f), s = lerp(a.s,b.s,f)
      const x = lerp(a.x,b.x,f)-s*route.lane, z = lerp(a.z,b.z,f)+c*route.lane
      const y = lerp(a.y,b.y,f), h = bus ? 2.81 : 1.39
      part.position.set(x,y+h*.5+.1,z)
      part.rotation.set(0,Math.atan2(-s*forward,c*forward),Math.atan2((b.y-a.y)*forward,route.step),'YXZ')
      part.scale.set(size,h,bus ? 2.44 : 1.86)
      part.updateMatrix()
      mesh.setMatrixAt(i,part.matrix)
      const facing = forward*((eye.x-x)*c+(eye.z-z)*s)/Math.max(1,Math.hypot(eye.x-x,eye.z-z))
      const end = smoothstep(Math.min(phase,length-phase),0,13)
      for (let j=0; j<4; j++) {
        const front = j < 2
        const u = forward*(front ? 1 : -1)*(size*.5+.09)
        const v = (j%2 ? -.68 : .68)*(bus ? 1.34 : 1)
        const gain = smoothstep(front ? facing : -facing,-.23,.61)
        lights.setXYZW(i*4+j,x+u*c-v*s,y+.68+u*(b.y-a.y)/route.step,z+u*s+v*c,
          end*gain*(front ? .235 : .151))
      }
    }
    lights.needsUpdate = mesh.instanceMatrix.needsUpdate = true
  }
}

export function streets(town: Town, paths: Path[]) {
  const lanes: Lane[] = []
  const plough = new Plough()
  const junctions: THREE.Vector3[] = []
  const visited = new Set<number>()
  for (const path of paths) {
    for (const p of path.points) {
      if (Math.hypot(p.x+196,p.z+273) > 355) continue
      const key = Math.round(p.x)*2048+Math.round(p.z)
      if (visited.has(key)) junctions.push(p)
      visited.add(key)
    }
  }
  for (const path of paths) {
    const { points, kind } = path
    if (kind > 4) continue
    const main = kind >= 2
    const line = alignment(town,path)
    if (kind === 3 || kind === 4) bridge(town,line,kind === 4)
    const seed = seedAt(points[0].x,points[0].z)
    const side = seed > .49 ? 1 : -1
    const spacing = kind === 3 ? 34.6 : main ? 37.1 : 36+seed*13
    const phase = seed*spacing
    const width = (p: Section) => p.deck && kind === 3 ? 6.24 : main ? 4.85 : kind ? 3.04 : 2.28
    for (let u=phase; u<line.length; u+=spacing) {
      const p = line.at(u)
      const distance = Math.hypot(p.x+196,p.z+273)
      if (distance < 35 || distance > 12400 || p.y < .24 || p.y > 225) continue
      const r = seedAt(p.x,p.z)
      const high = main ? 8.4 : 5.64
      const along = side*(width(p)-(main ? 1.41 : .46))
      const pole = offset(p,side*(width(p)-(p.deck ? .14 : -.21)))
      const bulb = offset(p,along,high)
      const led = (p.deck && kind === 3) || (kind === 1 && seed < .27)
      const color = led ? 0xffe2b1 : r < .12 ? 0xffd7a1 : seed > .68 ? 0xffb359 : 0xff953a
      if (distance < 760 || p.deck || (main && distance < 1880)) {
        const angle = Math.atan2(p.s,p.c)
        const base = p.deck ? p.y : town.height(pole.x,pole.z)-.27
        town.box(pole.x,(base+bulb.y)*.5,pole.z,.127,Math.max(.2,bulb.y-base),.129,angle,0x55515a)
        town.beam(offset(p,side*width(p),high-.43),bulb,.103,.09,0x656269)
        town.box(bulb.x,bulb.y,bulb.z,.34,.156,.68,angle,color,1.07)
      }
      const power = (main ? 1.18 : .68)*(.63+.58*r)
      if (p.deck && kind === 3) town.harborLight(bulb.x,bulb.y,bulb.z,color,.48,power)
      else town.bulbs.add(bulb.x,bulb.y,bulb.z,color,main ? .48 : .32,power)
    }
    const step = main ? 4.3 : 2.87
    let rows: Section[] = []
    function close() {
      if (kind === 1) roadside(town,rows,junctions)
      if (rows.length*step > (main ? 190 : 338)) {
        for (const direction of [-1,1]) lanes.push({
          rows, step, lane: direction*(main ? 1.59 : 1.24),
          speed: (kind === 3 ? 10.84 : main ? 14.87 : 7.23)+direction*.41,
          spacing: kind === 3 ? 76 : main ? 104 : 313,
        })
      }
      rows = []
    }
    if (kind !== 3 && kind !== 4 &&
      !points.some(p => Math.hypot(p.x+196,p.z+273)<(main ? 3370 : 860))) continue
    for (let u=0; u<=line.length; u+=step) {
      const p = line.at(u), d = Math.hypot(p.x+196,p.z+273)
      const nearby = d > 31 && d < (main ? 3060 : 640)
      if ((!nearby && kind !== 4) || p.y < .18) {
        if (rows.length) close()
        continue
      }
      // Shorter grade separations at the E8 river crossing and the 862
      // flyover are above the bare-earth samples too.
      const prev = rows[rows.length-1]
      if (prev?.deck && p.deck && (kind === 2 || (kind === 3 && u < line.start-50))) {
        for (const side of [-1,1]) {
          const edge = side*width(p)
          town.panel([offset(prev,edge),offset(p,edge),offset(p,edge,-1.15),offset(prev,edge,-1.15)],0x7f8288)
        }
        const base = town.height(p.x,p.z)-.26
        const t = u-line.ramp
        const support = kind === 3 ? Math.min(Math.abs(t-11),Math.abs(t-65)) < step*.5 : rows.length%5 === 0
        if (support && p.y > base+1.4) {
          town.box(p.x,(p.y+base-1)*.5,p.z,1.25,p.y-base-1,6.41,Math.atan2(p.s,p.c),0x9a9b9e)
        }
      }
      plough.add(town,p,width(p),(u-phase)/spacing,main,rows.length > 0)
      rows.push(p)
    }
    if (kind !== 4) close()
  }
  plough.install(town)
  return traffic(town,lanes)
}
