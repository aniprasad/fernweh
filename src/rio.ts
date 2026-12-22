import * as THREE from 'three'
import { Architecture } from './architecture'
import { sceneryFiles } from './assets'
import { soaringBirds } from './birds'
import type { Journey } from './journey'
import { rioUpper } from './lift'
import { rioBay } from './rioBay'
import { corcovado, neighborhoods } from './rioCity'
import { rioHazeGlsl, rioLand } from './rioLand'
import type { createRioStations } from './rioStops'
import { bystanders } from './walkers'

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

export async function rio(scene: THREE.Scene, passing: THREE.Group, sun: THREE.Vector3,
  progress: (amount: number) => void) {
  const time = { value: 0 }
  const [{ elevation, terrain }, blocks] = await Promise.all([
    rioLand(scene, time, sun), sceneryFiles('rio').binary('blocks.bin'),
  ])
  progress(.55)
  const bay = await rioBay(scene, time, sun, elevation)
  progress(.8)
  scene.fog = new THREE.FogExp2(0xb2c5d2, .00013)
  scene.environmentIntensity = .85
  const roofs = new THREE.Group()
  roofs.add(terminal(false), terminal(true))
  scene.add(neighborhoods(blocks, elevation, sun), corcovado(elevation), roofs)
  let stations: Awaited<ReturnType<typeof createRioStations>> | undefined
  const flock = soaringBirds(time, `${rioHazeGlsl}
    varying vec3 world;
    vec3 aerial(vec3 color) { return rioAerial(color, world); }
  `, 'vulture')
  flock.birds.material.uniforms.sunDir = { value: sun }
  scene.add(flock.birds)
  const passengers = bystanders([
    [-1.14,.02,-1.8,-2,4], [-1.19,.02,-.96,-1.2,12], [.12,.02,2.2,-.35,29],
    [.95,.02,-1.62,1.87,16], [1.12,.02,1.45,1.42,23], [1.14,.02,.71,1.17,11],
    [.24,.02,-.24,.57,8], [-.67,.02,1.46,-1.39,19],
  ])
  passing.add(passengers.group)
  progress(1)
  return {
    async loadStations() {
      if (stations) return
      const { createRioStations } = await import('./rioStops')
      stations = await createRioStations(sun, terrain)
      scene.add(stations.group)
    },
    update(seconds: number, trip: Journey, eye: THREE.Vector3) {
      roofs.visible = trip.quick
      if (stations) {
        stations.group.visible = !trip.quick
        if (!trip.quick) stations.update(seconds, trip, eye)
      }
      time.value = seconds
      passengers.update(seconds)
      flock.update(seconds)
      bay.update()
    },
  }
}
