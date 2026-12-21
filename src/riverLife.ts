import * as THREE from 'three'
import { Architecture } from './architecture'
import { halos, type Lamp } from './lamps'
import { bystanders, trail } from './walkers'
import { waterHeight } from './tidalWater'

export function quays(buffer: ArrayBuffer, blueHour: THREE.IUniform<boolean>) {
  const banks = new Int16Array(buffer)
  if (banks.length < 6 || banks.length % 3) throw new Error('Invalid riverbank survey.')
  const kit = new Architecture()
  const observers = bystanders([
    [-12.7,2.24,859.84,-2.12,3],[-11.72,2.24,859.91,-2.98,1],
    [17.8,2.24,860.66,2.92,20],[61.5,2.24,864.07,-2.11,7],
  ])
  const iron = 0x334442
  const lamps: Lamp[] = []
  const paths: [number, number, number][][] = [[], []]
  for (const side of [1, 2]) {
    const inland = side === 1 ? -1 : 1
    for (let j = 0; j < banks.length - 3; j += 3) {
      const x = banks[j], z = banks[j+side], x1 = banks[j+3], z1 = banks[j+side+3]
      if (x1 <= x || banks[j+1] >= banks[j+2]) throw new Error('Invalid East River cross section.')
      const along = (color: number, inset: number, y: number, w: number, h: number) =>
        kit.beam(color,[x,y,z+inland*inset],[x1,y,z1+inland*inset],w,h)
      along(0x393d34, .29, .12, .72, 1.3)
      along(0x847969, .29, 1.46, .64, 1.42)
      along(0xc1b29c, .29, 2.21, .84, .22)
      kit.box(0x5f574e, x, 1.05, z, .3, 2.3, .43)
      if (Math.abs(x) > 640) continue
      for (const y of [2.82,3.36]) along(iron,.52,y,.081,.081)
      for (const t of [0,.5]) {
        kit.box(iron, x+(x1-x)*t, 2.83, z+(z1-z)*t+inland*.52, .1, 1.1, .1)
      }
      if (x%32 === 0 && !(side === 1 && x > 10 && x < 75)) {
        const curb = z+inland*4.4
        kit.box(iron,x,4.39,curb,.118,4.4,.118)
        kit.box(iron,x,6.54,curb-inland*.46,.27,.16,1.16)
        kit.box(0xffe8ae,x,6.42,curb-inland*.7,.21,.08,.52)
        lamps.push([x,6.36,curb-inland*.87,0xffc187,.213,1.15+.42*Math.sin(17*x)])
      }
      if ((side === 1 && x > -230 && x < 8) || (side === 2 && x > -22 && x < 182)) {
        paths[side-1].push([x,2.24,z+inland*2.67])
      }
    }
  }
  if (paths.some(path => path.length < 2)) throw new Error('Incomplete riverbank survey.')
  const group = kit.finish()
  group.children.forEach(child => { child.castShadow = false })
  const west = trail(paths[0],1.37,70,[0x335673,0xb37528],[-.86,-.42])
  const east = trail(paths[1],1.19,43,[0xa55234,0x355251],[-.86,-.42])
  group.add(west.group,east.group,observers.group,halos(lamps,blueHour))
  return {
    group, lamps,
    update(time: number) {
      west.update(time)
      east.update(time)
      observers.update(time)
    },
  }
}

// Each horizontal section can flare, taper or overhang the one below.
// All the painted sections share a vertex-colour batch per vessel.
function boatyard() {
  const positions: number[] = [], colors: number[] = []
  const tint = new THREE.Color()
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, paint: number) {
    positions.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z)
    tint.setHex(paint)
    for (let j = 0; j < 3; j++) colors.push(tint.r,tint.g,tint.b)
  }
  function shell(x: number, z: number, beam: number, length: number,
    outline: [along: number, halfWidth: number][],
    levels: [y: number, scale: number, shift: number, paint: number][]) {
    const rim = [...outline, ...[...outline].reverse().map(([along,w]) => [along,-w])]
    let previous: THREE.Vector3[] = []
    for (const [y, scale, shift, paint] of levels) {
      const ring = rim.map(([s,w]) => new THREE.Vector3(x+w*scale*beam*.5, y, z+shift+s*scale*length*.5))
      if (previous.length) {
        for (let i = 0; i < rim.length; i++) {
          const next = (i+1)%rim.length
          face(previous[i], ring[i], ring[next], paint)
          face(previous[i], ring[next], previous[next], paint)
        }
      }
      previous = ring
    }
    const cap = levels[levels.length-1][3]
    for (let j = 2; j < rim.length; j++) face(previous[0], previous[j], previous[j-1], cap)
  }
  function finish(blueHour: THREE.IUniform<boolean>) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    geo.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .18, roughness: .43 })
    material.onBeforeCompile = shader => {
      shader.uniforms.blueHour = blueHour
      shader.vertexShader = 'varying vec3 deck;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n deck = position;')
      shader.fragmentShader = 'uniform bool blueHour; varying vec3 deck;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          if (blueHour) {
            float bay = (abs(deck.x)>3.1 ? deck.z + .256*(deck.y-2.78) : deck.x)/1.58 + .4;
            float pane = smoothstep(.0,.064,abs(fract(bay)-.5));
            float blinds = .48+.47*fract(sin(floor(bay)*32.4+13.)*91.1);
            float saloon = smoothstep(2.77,2.84,deck.y)*(1.-smoothstep(3.92,4.04,deck.y));
            totalEmissiveRadiance += vec3(1.25,.657,.251)*pane*saloon*blinds*smoothstep(2.32,3.75,deck.y);
            float pilot = smoothstep(5.21,5.28,deck.y)*(1.-smoothstep(5.98,6.19,deck.y));
            totalEmissiveRadiance += vec3(.086,.144,.198)*pilot*pane;
          }`)
    }
    return new THREE.Mesh(geo,material)
  }
  return { shell, finish }
}

const bow: [number,number][] = [[-1,.84],[-.92,.98],[-.71,1],[.45,1],[.65,.92],[.81,.73],[.93,.42],[1,.08]]
const saloon: [number,number][] = [[-1,.93],[-.96,1],[.73,1],[.94,.83],[1,.53]]

function ferry(paint: number, blueHour: THREE.IUniform<boolean>, launch = false) {
  const kit = new Architecture()
  const { shell, finish } = boatyard()
  const white = 0xdadbd1, roof = 0xb9c4c2, navy = 0x193044, rubber = 0x182126
  const window = 0x264451, trim = 0x849492
  for (const x of launch ? [0] : [-3.02,3.02]) {
    shell(x,0,launch ? 8.32 : 2.24,24.6,bow,[
      [-.94,.77,-1,navy],[.12,.92,-.43,navy],[.26,.94,-.36,rubber],
      [.46,.97,-.25,paint],[.96,1,0,paint],[1.06,1,0,white],[1.23,1.01,0,navy],
    ])
  }
  shell(0,-.18,8.4,24.41,bow,[
    [1.16,.99,0,navy],[1.43,1,0,paint],[1.5,1.01,0,rubber],
    [1.66,1.01,0,rubber],[1.9,.99,0,white],[1.95,.985,0,trim],
  ])
  const centre = launch ? .1 : -.83
  const length = launch ? 10.3 : 17.3
  shell(0,centre,7.3,length,saloon,[
    [1.92,1,0,navy],[2.44,.99,0,white],[2.64,.99,0,paint],
    [2.78,.992,0,navy],[4.02,.946,-.34,window],[4.12,.95,-.37,navy],
    [4.21,.96,-.39,white],[4.26,1.025,-.42,white],[4.4,1.025,-.42,white],[4.49,1.006,-.43,roof],
  ])
  const bridge = launch ? 1.54 : 3.64
  const lamps: Lamp[] = [
    [0,9.26,bridge-.3,0xfff4d8,.14,1.45],
    [0,2.87,-11.9,0xffe7bc,.11],
  ]
  shell(0,bridge,5.34,4.89,saloon,[
    [4.45,.90,0,navy],[5,.91,0,white],[5.21,.93,0,paint],
    [6.16,1,.14,0x142a39],[6.24,1.015,.14,navy],[6.38,1.09,.14,white],[6.45,1.04,.14,roof],
  ])
  for (let i = -1; i <= 1; i++) {
    kit.beam(white,[i*1.24,5.21,bridge+2.28],[i*1.28,6.24,bridge+2.62],.068)
  }
  for (const side of [-1,1]) {
    const x = side*4.11
    const cabin = side*3.62
    for (let j = -.45; j < .37; j += 1.58/length) {
      const z = centre+j*length
      kit.beam(white,[cabin,2.73,z],[cabin*.96,4.13,z-.36],.095)
      kit.box(0x46616a,cabin*.98,3.12,z+.39,.052,.43,.8,.09)
    }
    for (const z of [bridge-2,bridge-.18,bridge+1.53]) {
      kit.beam(white,[side*2.46,5.18,z],[side*2.70,6.23,z+.16],.082)
    }
    for (let z = -10.7; z < 6; z+=1.65) kit.rod(white,[x,1.95,z],[x,2.84,z],.042,5)
    for (const y of [2.39,2.84]) {
      kit.beam(white,[x,y,-11.9],[x,y,5.6],.066)
      kit.beam(white,[x,y,5.6],[x*.89,y,8.2],.066)
      kit.beam(white,[x*.89,y,8.2],[x*.56,y,10.44],.066)
      kit.beam(white,[x*.56,y,10.44],[0,y,11.89],.066)
    }
    for (const [frac,z] of [[.89,8.2],[.56,10.44]]) {
      kit.rod(white,[x*frac,1.91,z],[x*frac,2.84,z],.044,5)
    }
    for (const z of [-10.5,-6.45,-2.4,1.65,5.25]) kit.box(rubber,side*4.21,1.15,z,.15,1.1,.24,.29)
    if (!launch) {
      const stack = side*2.61
      kit.box(white,stack,5.1,-7.28,.91,1.41,1.38,.15)
      kit.box(navy,stack,5.78,-7.16,1.04,.32,1.5,.15)
      kit.box(paint,stack,5.48,-7.22,.95,.24,1.43,.15)
      for (const z of [-3.85,-2.16,-.47]) {
        kit.rod(white,[stack,4.79,z-.64],[stack,4.79,z+.64],.36,8)
        kit.rod(trim,[stack,4.79,z-.08],[stack,4.79,z+.08],.38,8)
      }
    } else {
      for (const z of [-9.8,-8.4,-7]) kit.box(trim,side*2.4,2.46,z,1.24,1.08,1.24)
    }
    kit.box(side>0 ? 0x66b994 : 0xe85b47,side*2.75,6.48,bridge+.36,.15,.17,.34)
    lamps.push([side*2.8,6.5,bridge+.36,side>0 ? 0x1effa9 : 0xff3621,.165,1.6])
    for (const k of [-.39, -.12, .14, .36]) lamps.push([side*3.69,3.95,centre+k*length,0xffca85,.119,.87])
  }
  kit.rod(white,[0,1.9,11.89],[0,2.84,11.89],.048)
  kit.rod(navy,[0,6.45,bridge],[0,9.25,bridge-.3],.082)
  kit.box(white,0,7.62,bridge-.12,2.14,.21,.29)
  kit.rod(white,[1.36,6.45,bridge+.4],[1.36,7.21,bridge+.4],.41,10)
  kit.rod(white,[-1.2,6.45,bridge-.91],[-1.2,8.41,bridge-1.3],.044,6)
  if (!launch) {
    for (const side of [-1,1]) {
      const x = side*3.45
      for (let z=-9.21;z<=1.1;z+=1.46) kit.beam(white,[x,4.46,z],[x,5.56,z],.054)
      for (const y of [4.93,5.53]) {
        kit.beam(white,[x,y,-9.21],[x,y,1.1],.068)
        kit.beam(white,[0,y,-9.21],[x,y,-9.21],.068)
      }
    }
    kit.beam(white,[0,4.46,-9.21],[0,5.56,-9.21],.052)
  }
  const ship = kit.finish()
  ship.add(finish(blueHour),halos(lamps,blueHour))
  return ship
}

export function ferryService(blueHour: THREE.IUniform<boolean>) {
  const ships = [
    { body: ferry(0x2c82a5,blueHour), lane: 690, speed: 6.65, start: -960, scale: 1 },
    { body: ferry(0xa5552b,blueHour), lane: 746, speed: -7.9, start: -1240, scale: 1 },
    { body: ferry(0xd66a2c,blueHour,true), lane: 720, speed: -5.65, start: 62, scale: .46 },
  ]
  const group = new THREE.Group()
  const travellers = [
    bystanders([[.22,4.49,-8.68,3.11,9],[-.76,4.49,-8.6,-2.34,4],[1.52,4.49,-4.47,1.31,18]]),
    bystanders([[-1.54,4.49,-8.62,-2.3,13],[-.62,4.49,-8.47,-1.87,3],[1,4.49,-6.51,.28,15]]),
  ]
  for (const [i,{ body, scale }] of ships.entries()) {
    body.scale.setScalar(scale)
    if (travellers[i]) body.add(travellers[i].group)
    group.add(body)
  }
  const wakes = ships.map(({ scale }) => ({ course: new THREE.Vector4(), scale }))
  const sound = { level: 0, dx: 0, dz: 0, shift: 0 }
  return {
    group, wakes, sound,
    update(time: number, eye: THREE.Vector3) {
      sound.level = sound.dx = sound.dz = sound.shift = 0
      ships.forEach(({ body, lane, speed, start, scale },i) => {
        const x = THREE.MathUtils.euclideanModulo(time*speed+start+1700,3400)-1700
        const z = lane+.153*x
        const yaw = Math.atan2(speed,.153*speed)
        const dx = Math.sin(yaw), dz = Math.cos(yaw)
        const length = 8*scale, beam = 3.2*scale
        const bow = waterHeight(x+dx*length,z+dz*length,time)
        const stern = waterHeight(x-dx*length,z-dz*length,time)
        const port = waterHeight(x-dz*beam,z+dx*beam,time)
        const starboard = waterHeight(x+dz*beam,z-dx*beam,time)
        body.position.set(x,(bow+stern+port+starboard)*.25,z)
        body.rotation.set((stern-bow)/(length*2),yaw,(starboard-port)/(beam*2),'YXZ')
        wakes[i].course.set(x,z,dx,dz)
        // The same hull that cuts the wake supplies the bearing and
        // approaching/receding engine note, including a turn of the head.
        const range = Math.max(1,eye.distanceTo(body.position))
        const people = travellers[i]
        if (people) {
          people.group.visible = range < 340
          if (people.group.visible) people.update(time)
        }
        const level = scale * (1-THREE.MathUtils.smoothstep(range,42,319))
        const right = (x-eye.x)/range, forward = (z-eye.z)/range
        sound.level += level
        sound.dx += right*level
        sound.dz += forward*level
        sound.shift -= (right*dx+forward*dz)*Math.abs(speed)*level
      })
    },
  }
}
