import * as THREE from 'three'
import { sceneryFiles } from './assets'
import type { Journey } from './journey'
import type { LightRig } from './ride'
import { tromsoCity } from './tromsoCity'
import { tromsoLand } from './tromsoLand'
import { polarSky } from './tromsoLight'
import { tromsoStops } from './tromsoStops'
import { tromsoWater } from './tromsoWater'

export async function tromso(scene: THREE.Scene, passing: THREE.Group, rig: LightRig,
  progress: (fraction: number) => void) {
  const { photo } = sceneryFiles('tromso')
  const bay = sceneryFiles('rio/bay')
  const [dusk, stars, curtains, reflection, waves, streaks, harbor] = await Promise.all([
    photo('dusk.webp'), photo('stars.webp'), photo('curtains.webp'),
    photo('reflection.webp'), bay.photo('waves.png'), bay.photo('streaks.png'), photo('city/harbor.webp', 2),
  ])
  progress(.14)
  reflection.flipY = true
  reflection.colorSpace = THREE.SRGBColorSpace
  reflection.mapping = THREE.EquirectangularReflectionMapping
  scene.environment = reflection
  const sky = polarSky(scene, rig, dusk, stars, curtains, streaks)
  const [land, stations] = await Promise.all([
    tromsoLand(scene, sky.light, harbor), tromsoStops(scene, passing, sky.light),
  ])
  progress(.7)
  const city = await tromsoCity(scene, sky.light, land.height)
  const water = tromsoWater(scene, sky.light, dusk, curtains, waves, city.shore, harbor)
  progress(1)
  return {
    reflect: water.reflect,
    dispose: water.dispose,
    loadStations: stations.loadStations,
    update(time: number, trip: Journey, eye: THREE.Vector3) {
      sky.update(trip,time)
      land.update(eye)
      city.update(eye)
      stations.update(trip,eye)
      water.update()
    },
  }
}
