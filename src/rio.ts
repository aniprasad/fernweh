import * as THREE from 'three'
import { Architecture } from './architecture'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import { boatyard } from './boatyard'
import type { Journey } from './journey'
import { halos } from './lamps'
import { rioUpper } from './lift'
import { rioBay } from './rioBay'
import { corcovado, neighborhoods } from './rioCity'
import { rioLand } from './rioLand'
import type { LightRig } from './ride'
import { rioLighting, rioHazeGlsl } from './rioLight'
import type { createRioStations } from './rioStops'
import { bystanders } from './walkers'

// From the upper line you can look down on departures from Santos Dumont.
// A small, unbranded silhouette banking out over the bay, not live traffic.
function overflight() {
  const { face, geometry } = boatyard()
  const white = 0xf6f3e7, blue = 0x1f6178
  const sections = [[-18,.23,1.58],[-11,1.64,.14],[-6,1.86,0],[13,1.86,0],[16.53,1.08,-.24],[18,.08,-.59]]
  const ring = (i: number,j: number) => {
    const [z,r,y] = sections[i], a = Math.PI*j/6
    return new THREE.Vector3(Math.sin(a)*r,y+Math.cos(a)*r,z)
  }
  for (let i=1;i<sections.length;i++) {
    for (let j=0;j<12;j++) {
      const a = ring(i-1,j), b = ring(i-1,j+1), c = ring(i,j+1), d = ring(i,j)
      const paint = (j===2 || j===9) && i<5 ? 0x314656 : j>=4 && j<=7 ? 0x738598 : white
      face(a,b,c,paint)
      face(a,c,d,paint)
    }
  }
  const body = new Architecture()
  for (const side of [-1,1]) {
    const wing = (root: number, width: number, span: number, sweep: number, y: number) => {
      const a = new THREE.Vector3(0,y,root), b = new THREE.Vector3(0,y,root+width)
      const c = new THREE.Vector3(side*span,y+1.4,root-sweep)
      const d = new THREE.Vector3(side*span,y+1.4,root-sweep+1.57)
      face(a,b,c,white)
      face(c,b,d,white)
    }
    wing(-4.6,8.4,17,4.81,-.64)
    wing(-17,4,6.26,1.3,1.28)
    body.rod(blue,[side*5,-1.61,.2],[side*5,-1.61,4.31],1.15)
    body.rod(0x24292b,[side*5,-1.61,4.32],[side*5,-1.61,4.51],1.07)
  }
  face(new THREE.Vector3(0,.7,-11),new THREE.Vector3(0,7.8,-18),new THREE.Vector3(0,1.4,-18),blue)
  const jet = body.finish()
  jet.name = 'Santos Dumont · Guanabara'
  const power = { value: 0 }
  jet.add(new THREE.Mesh(geometry(),new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})),
    halos([[0,-1,16,0xffedc8,.73,1.6],[-17,.76,-8.6,0xff5337,.52],[17,.76,-8.6,0x39d098,.52]],power))
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-258,12,-3930), new THREE.Vector3(-95,109,-2730),
    new THREE.Vector3(280,191,-1775), new THREE.Vector3(1250,319,-1160),
    new THREE.Vector3(4200,740,-840), new THREE.Vector3(12900,1630,-1320),
  ])
  const duration = path.getLength()/83
  const heading = new THREE.Vector3()
  return {
    jet,
    update(t: number) {
      const age = (t+8)%320
      jet.visible = age<duration
      if (!jet.visible) return
      const u = age/duration
      path.getPointAt(u,jet.position)
      path.getTangentAt(u,heading)
      const bank = THREE.MathUtils.smoothstep(age,10,24)*(1-THREE.MathUtils.smoothstep(age,25,43))
      jet.rotation.set(-Math.asin(heading.y),Math.atan2(heading.x,heading.z),-.39*bank,'YXZ')
      power.value = THREE.MathUtils.smoothstep(age,0,2)*(1-THREE.MathUtils.smoothstep(u,.53,1))
      jet.scale.setScalar(THREE.MathUtils.smoothstep(age,0,1)*(1-THREE.MathUtils.smoothstep(u,.76,1)))
    },
  }
}

// Lightweight silhouettes for the menu and the midspan preview.
function terminal(upper: boolean) {
  const kit = new Architecture()
  const stone = 0xb7ad98, shadow = 0x303638, white = 0xfff4dd
  const depth = upper ? 17 : 23
  kit.box(0x746e60, 0, -7.5, -3, 21, 14, depth)
  kit.box(stone, 0, -.57, -1, 24, 1.1, depth + 2)
  kit.box(shadow, 0, 4.6, -depth/2, 21.2, 9.3, 1.4)
  kit.box(0x394044, 0, 9.13, 0, 23.2, .35, depth+2)
  kit.box(white, 0, 9.57, 0, 24.1, .64, depth+2.7)
  for (let i = -8; i <= 8; i++) kit.box(0xc7c6b9, i*1.34, 9.92, -.25, .135, .12, depth + 1.6)
  for (const s of [-1,1]) {
    kit.box(stone, s*10.56, 4.5, -.4, 1.07, 9, depth)
    kit.box(0x837f74, s*5.4, 7.2, -depth*.18, 1.52, 1.46, depth*.61)
    kit.box(white, s*1.71, 4.5, depth*.29, .64, 9, .74)
    kit.box(0x365051, s*11.7, 5.55, -2, 1.4, 6.3, depth*.75)
    kit.box(stone, s*13.2, -.68, -.5, 3.1, 1.14, depth + 3)
    kit.box(0x5e5a52, s*11.1, -7, 3, 1.04, 14, 1.17)
    for (let k = -8; k < 8; k++) kit.box(white, s*12.5, 5.9, k*.85, .16, 6.2, .14)
    for (let k = -9; k <= 9; k += 2) kit.box(white, s*14.7, .53, k, .13, 1.23, .13)
    for (const y of [.47,1.07]) kit.box(white, s*14.7, y, 0, .11, .105, 19)
    for (const z of [0,depth*.42]) {
      kit.box(0x625d52, s*5.4,7.85,z, 6.5, .63, .68)
      kit.beam(0x576267, [s*9.9,5.1,z], [s*7.3,8.5,z], .28)
      kit.beam(0x576267, [s*1.8,5.1,z], [s*4.2,8.5,z], .28)
    }
    for (const x of [2.5,8.3]) {
      kit.box(0xeab045,s*x,.03,0,.19,.06,depth+.8)
      kit.box(0x313433,s*x,.99,1,.11,.1,depth-2)
      for (let i = -3; i <= 4; i++) kit.box(0x313433,s*x,.5,i*1.8,.09,1,.09)
    }
  }
  const end = -depth/2 - 11
  kit.box(0x877c69, 2, -6.4, end, 34, 12.2, 21)
  kit.box(0xe4cfab, 2, -.12, end, 36, .62, 22)
  kit.box(0x385555, 6, 2.1, end, 16, 4, 9)
  kit.box(white, 6, 4.2, end, 18, .48, 11)
  for (let x = -2; x <= 14; x += 2) kit.box(stone, x, 2.1, end, .19, 4, 9.4)
  for (let j = 0; j < 3; j++) {
    const x = j*5-13, z = end - 4
    kit.rod(0xd9ddd5, [x,0,z], [x,2.7,z], .06)
    kit.box(j === 1 ? 0xd68442 : white, x, 2.7, z, 3.7,.14,3.7)
  }
  const terrace = upper ? 4.5 : 8.8
  const side = upper ? 1 : -1
  const width = upper ? 38 : 49
  const x0 = side * (upper ? 28 : 20)
  kit.box(0x766f60, x0, terrace-1.4, -46, width-1, 2.2, 26)
  for (let x = 1; x < width; x += 7) {
    const col = x0 + x - width/2
    for (const z of [-34,-56]) {
      kit.box(stone, col, terrace-15, z, 1.12, 29, 1.27)
      if (x+7 < width) kit.beam(0x6e706c, [col,terrace-9,z], [col+7,terrace-2,z],.44)
    }
  }
  kit.box(0xd4c4a7, x0, terrace-.3, -46, width, .64, 27)
  kit.box(0x384747, x0, terrace+1.6, -52, width-8, 3.5, 13)
  kit.box(0xe9e1c9, x0, terrace+3.63, -52, width-5, .55, 16)
  for (let i = 0; i <= 20; i++) {
    const x = x0 + width*(i/20 - .5)
    kit.box(white,x,terrace+.54,-32.6,.1,1.1,.11)
    if (i>2 && i<18) kit.box(stone,x,terrace+1.72,-45.4,.24,3.5,.24)
  }
  kit.box(white,x0,terrace+1.1,-32.6,width,.12,.11)
  for (let i = -2; i <= 2; i++) {
    const x = x0 + i*5.6
    kit.rod(0x7e7058,[x,terrace,-38],[x,terrace+2.7,-38],.08)
    kit.rod(i%2 ? 0xfff0d3 : 0xcc6238,[x,terrace+2.5,-38],[x,terrace+2.79,-38],2.16)
  }
  kit.rod(0xb1bdbe,[x0,terrace+3,-53],[x0,terrace+16,-53],.136)
  kit.rod(0x616766,[x0-1.6,terrace+12,-53],[x0+1.6,terrace+12,-53],.16)
  // A narrow, stepped parapet and the railings catch the sun on the ridge.
  for (let j=0; j<6; j++) {
    const x = -side*(16+j*3.1)
    const z = -8-j*2.9
    const level = .52*j
    kit.box(0x9e967e,x,level-1.24,z,4.4,2.6,9)
    kit.box(white,x,level+.99,z+4.46,4.4,.12,.12)
    for (const dx of [-1.8, 0, 1.8]) kit.box(0x465251,x+dx,level+.52,z+4.46,.095,1.05,.095)
    kit.box(0x8b826e,x,level-24,z+3.1,.78,46,1)
  }
  const hall = kit.finish()
  hall.name = upper ? 'Pão de Açúcar' : 'Morro da Urca'
  hall.position.copy(upper ? rioUpper.to : rioUpper.from)
  hall.rotation.y = rioUpper.heading + (upper ? Math.PI : 0)
  return hall
}

export async function rio(scene: THREE.Scene, passing: THREE.Group, rig: LightRig,
  progress: (amount: number) => void) {
  const time = { value: 0 }
  const lighting = rioLighting(scene,rig,time)
  const light = lighting.uniforms
  const files = sceneryFiles('rio')
  const [{ elevation, terrain, canopyHeight, ground }, blocks, lamps] = await Promise.all([
    rioLand(scene, time, light), files.binary('blocks.bin'), files.binary('lamps.bin'),
  ])
  progress(.55)
  const bay = await rioBay(scene, time, light, elevation)
  progress(.8)
  scene.fog = new THREE.FogExp2(0xb2c5d2, .00013)
  scene.environmentIntensity = .85
  const roofs = new THREE.Group()
  roofs.add(terminal(false), terminal(true))
  scene.add(neighborhoods(blocks, lamps, elevation, light), corcovado(elevation,light), roofs)
  let stations: Awaited<ReturnType<typeof createRioStations>> | undefined
  const flock = soaringBirds(time, `${rioHazeGlsl}
    varying vec3 world;
    vec3 aerial(vec3 color) { return rioAerial(color, world); }
  `, 'vulture')
  Object.assign(flock.birds.material.uniforms,light)
  const flight = overflight()
  scene.add(flock.birds,flight.jet)
  const passengers = bystanders([
    [-1.14,.02,-1.8,-2,4], [-1.19,.02,-.96,-1.2,12], [.12,.02,2.2,-.35,29],
    [.95,.02,-1.62,1.87,16], [1.12,.02,1.45,1.42,23], [1.14,.02,.71,1.17,11],
    [.24,.02,-.24,.57,8], [-.67,.02,1.46,-1.39,19],
  ])
  passing.add(passengers.group)
  progress(1)
  return {
    reflect: bay.reflect,
    dispose: bay.dispose,
    async loadStations() {
      if (stations) return
      const { createRioStations } = await import('./rioStops')
      stations = await createRioStations(light, terrain, canopyHeight, ground)
      passing.add(stations.riders.group)
      scene.add(stations.group)
    },
    update(seconds: number, trip: Journey, eye: THREE.Vector3) {
      lighting.update(trip)
      roofs.visible = trip.quick
      if (stations) {
        stations.group.visible = !trip.quick
        stations.riders.group.visible = !trip.quick
        if (!trip.quick) {
          stations.update(seconds, trip, eye)
          stations.riders.update(seconds,eye)
        }
      }
      time.value = seconds
      passengers.group.visible = trip.quick
      if (trip.quick) passengers.update(seconds)
      flock.update(seconds)
      flight.update(seconds)
      bay.update()
    },
  }
}
