import * as THREE from 'three'
import { lightPaving, type StreetLighting } from './lamps.ts'
import { avenueSignal } from './traffic.ts'
import type { createTramStops } from './tramStops'
import { loadVisitors, type Visitor } from './visitors.ts'
import { footpaths } from './walkers.ts'

type Stops = Awaited<ReturnType<typeof createTramStops>>

// The fare display is 55 cm ahead of this customer. Key only the left arm,
// preserving the underlying shifts of weight, gaze and facial motion.
export function fareCustomer(animations: THREE.AnimationClip[], show: Stops['showFare']): Visitor<'tweed'> {
  const wait = THREE.AnimationClip.findByName(animations,'m_wait')
  if (!wait) throw new Error('Missing commuter waiting motion')
  const select = 2.58, confirm = 3.86
  const poses = [
    ['UpperArm',[-.1243,.4808,-.3705,.7849],[-.1092,.5299,-.3473,.7659],[-.0061,.5216,-.194,.8308]],
    ['Forearm',[.0066,.0307,-.5534,.8323],[.0165,.077,-.4198,.9042],[.031,.1446,-.678,.72]],
    ['Hand',[-.5863,-.1223,-.0685,.7979],[-.6056,-.0381,-.2287,.7612],[-.5928,-.1516,-.1697,.7726]],
  ] as const
  const clip = wait.clone()
  clip.name = 'Select fare'
  for (const [joint,first,second,hover] of poses) {
    const name = `m_Bip01_L_${joint}.quaternion`
    const index = clip.tracks.findIndex(track=>track.name===name)
    if (index<0) throw new Error(`Missing keyframes for ${joint}`)
    const track = clip.tracks[index]
    const times = [0,1.47,2.16,select,2.7,3.01,3.49,confirm,4.02,4.33,5.14,clip.duration]
    const start = Array.from(track.values.slice(0,4)), end = Array.from(track.values.slice(-4))
    const values = [start,start,hover,first,first,hover,hover,second,second,hover,end,end]
    clip.tracks[index] = new THREE.QuaternionKeyframeTrack(name,times,values.flat())
  }
  const sample = (t: number) => show(t < select || t >= 10 ? 'fares' : t < confirm ? 'single' : 'reader')
  return ['tweed',{clip,sample},-11.83,0,-4.147,Math.PI,0,.973]
}

export function avenueCrossing() {
  return footpaths([[11.4,-5.6,13.27],[11.4,-5.6,34.24]],1.74,.22,avenueSignal)
}

// Platforms are local to their own elevated floors. The park paths are
// in surveyed street coordinates, and riders move with the opposite tram.
export async function commuters(stops: Stops, passing: THREE.Group, lighting: StreetLighting) {
  const { place, clothing, animations } = await loadVisitors('new-york',{
    rose:'f001', blazer:'f014', grey:'f019', olive:'f202',
    tweed:'m004', hoodie:'m006', oxford:'m014', check:'m016',
  })
  // The commuters' hair cards already include outward-facing triangles.
  // Drawing their reverse faces leaves dark patches against the scalp.
  clothing.side = THREE.FrontSide
  lightPaving(clothing,lighting)
  const sidewalk = footpaths([[-34,-5.44,11.18],[-14,-5.44,11.18],[10,-5.44,11.18]],1.35,8)
  const crosswalk = avenueCrossing()
  const plaza = place([
    fareCustomer(animations,stops.showFare),
    ['olive','listen',-11.17,0,3.37,1.78,7.36,.987],
    ['blazer','phone',-11.07,0,2.08,2.13,6.44],
    ['rose','bench',-19.66,0,-4.83,0,1.86,1.015],
    ['grey','bench',-4.82,.005,3.91,Math.PI,21.15,1.004],
    ['hoodie','talk',-6.04,0,-2.98,1.27,13.11,.961,0x384556],
    ['oxford','listen',-4.73,0,-2.96,-1.31,7.04],
    ['check','watch',-21.97,0,1.71,-1.68,6.67,.986],
    ['oxford','watch',-23.37,-5.59,9.18,.24,8.47],
    ['blazer','wait',-21.79,-5.44,10.06,-1.74,12.8],
    {person:'olive',walk:sidewalk[0],scale:.961},
    {person:'check',walk:sidewalk[1]},
    {person:'rose',walk:crosswalk[0]},
    {person:'hoodie',walk:crosswalk[1],pack:0x884d34},
  ])
  const island = place([
    ['blazer','bench',-5.63,.014,3.26,Math.PI,9.14],
    ['check','watch',-7.12,0,-2.71,.97,7.74,.99],
    ['olive','talk',-21.94,0,-2.48,-.23,14.63],
    ['oxford','listen',-21.76,0,-1.34,-2.51,8.26,.948],
    ['rose','phone',-19.38,0,4.21,-2.74,3.6,.974],
    ['hoodie','picture',-24.91,0,-108.05,-2.54,3.93,.978,0x263d40],
  ])
  const tram = place([
    ['tweed','watch',-1.14,.01,-1.92,-2.02,2.8],
    ['grey','phone',-.92,.01,-.74,-1.19,17.53,.974],
    ['hoodie','watch',-1.07,.01,1.22,-1.41,10.85,.963],
    ['blazer','wait',.03,.01,2.18,.33,18.23],
    ['oxford','talk',1.07,.01,1.04,2.87,10.32,.982],
    ['rose','listen',1.16,.01,-.25,.58,3.23],
    ['check','watch',.94,.01,-1.92,2.4,5.45,.966],
  ])
  const west = footpaths([
    [-42,3.3,881.3],[-42,4,890],[-42,4.66,899],[-40.2,5.10,905.8],
    [-38.5,5.35,912.7],[-36.7,5.49,919.5],[-35,5.5,926],[-34.5,5.51,937],[-34,5.51,947],
  ],1.24,4)
  const east = footpaths([
    [-13,5.5,945],[-10,5.5,935],[-7,5.5,925],[-6,5.5,922],[-3,5.5,920.8],
    [7,5.5,917],[16,5.49,915.8],
  ],1.08,22)
  const bridge = footpaths([
    [-39,5.05,904.6],[-33.6,4.85,901.9],[-25.3,4.54,897.9],
    [-16.9,4.18,893.8],[-9,3.8,890],[0,3.77,890],[17,3.75,890],
  ],1.48,34)
  const park = place([
    ['grey','bench',-36.38,5.52,931.53,1.51,8.1,1.01],
    ['rose','bench',-8.13,5.52,934.32,-1.25,17.55,1.015],
    ['hoodie','listen',-44.4,5.71,941,-2.25,19.17],
    ['olive','talk',-45.17,5.71,940.19,.59,9.33,.963],
    {person:'rose',walk:west[0],scale:.933},
    {person:'oxford',walk:west[1],pack:0x3c474c},
    {person:'hoodie',walk:east[0],scale:.963,pack:0x98563d},
    {person:'blazer',walk:east[1]},
    {person:'tweed',walk:bridge[0]},
    {person:'grey',walk:bridge[1],scale:.974},
  ])
  stops.manhattan.add(plaza.group)
  stops.island.add(island.group)
  stops.park.add(park.group)
  passing.add(tram.group)
  return (time: number, eye: THREE.Vector3, quick: boolean) => {
    plaza.group.visible = !quick && eye.z < 180
    island.group.visible = park.group.visible = !quick && eye.z > 720
    tram.group.visible = !quick && passing.position.distanceToSquared(eye)<110**2
    if (plaza.group.visible) plaza.update(time,eye)
    if (island.group.visible) {
      island.update(time,eye)
      park.update(time,eye)
    }
    if (tram.group.visible) tram.update(time,eye)
  }
}
