import * as THREE from 'three'
import type { Journey, Station } from './journey'

const trackOffset = 5.4
export const hangerHeight = 7.2
export const cableSpacing = .38
const swingRate = Math.sqrt(9.81 / hangerHeight)

// Federal Office of Transport route 71.057, relative to LV95 (2637700, 1162100).
// The support height and unloaded sag are visual estimates, not surveying data.
const station = new THREE.Vector3(-707, 1282.5, 320)
const support = new THREE.Vector3(488, 2041, -301)
const terminus = new THREE.Vector3(770, 2229.5, -452)
const firstSpan = Math.hypot(support.x - station.x, support.z - station.z)
const run = firstSpan + Math.hypot(terminus.x - support.x, terminus.z - support.z)
// Distance from Tramway Plaza, floor elevation, local street elevation,
// and estimated sag of the span ending here. Heights are in metres.
const river = [
  [0, 25.6, 20, 0], [136, 46, 17.7, 2.6], [488, 73.2, 6.2, 8.8],
  [883, 31, 3, 10.6], [957, 7.2, 5.5, .85],
]
const riverRun = river[river.length - 1][0]
export const supports = {
  wengen: [firstSpan / run],
  nyc: river.slice(1, -1).map(([z]) => z / riverRun),
  rio: [],
  tromso: [],
}
const heading = Math.atan2(support.x - station.x, support.z - station.z)
const right = new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading))

function riverTrack(point: THREE.Vector3, fraction: number, lane: number) {
  const z = fraction * riverRun
  let span = 1
  while (span < river.length - 1 && z > river[span][0]) span++
  const [start, low] = river[span - 1]
  const [end, high, , sag] = river[span]
  const t = (z - start) / (end - start)
  point.set(lane, low + (high-low)*t - 4*sag*t*(1-t), z)
  return Math.atan2(high - low - 4*sag*(1-2*t), end - start)
}

export function track(point: THREE.Vector3, fraction: number, lane: number) {
  const along = fraction * run
  const lower = along <= firstSpan
  const span = lower ? firstSpan : run - firstSpan
  const t = (lower ? along : along - firstSpan) / span
  const start = lower ? station : support
  const end = lower ? support : terminus
  const sag = lower ? 42 : 4
  point.lerpVectors(start, end, t).addScaledVector(right, lane)
  point.y -= 4 * t * (1 - t) * sag
  return Math.atan2(end.y - start.y - 4 * (1 - 2*t) * sag, span)
}

export function placeStation(group: THREE.Group, location: Station) {
  track(group.position, location === 'Wengen' ? 0 : 1, -trackOffset)
  group.rotation.y = heading
}

type Cabin = { car: THREE.Group, bogie: THREE.Group }

function cableLine(sample: typeof track, heading: number, segments: number, offset = trackOffset) {
  return { sample, heading, segments, offset, rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, heading, 0)) }
}

function span(from: THREE.Vector3, to: THREE.Vector3, sag: number, offset = trackOffset) {
  const heading = Math.atan2(to.x - from.x, to.z - from.z)
  const right = new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading))
  const run = Math.hypot(to.x - from.x, to.z - from.z)
  function sample(point: THREE.Vector3, fraction: number, lane: number) {
    point.lerpVectors(from, to, fraction).addScaledVector(right, lane)
    point.y -= 4 * fraction * (1 - fraction) * sag
    return Math.atan2(to.y - from.y - 4 * sag * (1 - 2 * fraction), run)
  }
  const berth = (station: THREE.Vector3) => station.clone().addScaledVector(right, -offset)
  return { ...cableLine(sample, heading, 64, offset), from, to, right, bottom: berth(from), top: berth(to) }
}

// IPP roof groups in metres east and south of 22.95 S, 43.16 W. Urca has
// two separate terminals, with different floor levels and cable bearings.
export const rioLower = span(new THREE.Vector3(-721, 17, 639), new THREE.Vector3(-521, 220, 194), 13)
export const rioUpper = span(new THREE.Vector3(-356, 216, 119), new THREE.Vector3(353, 393, -52), 27)

// Kartverket N50 cable axis, extended into the two halls. East and south
// of UTM 33N (654880, 7730620); sag and distance between cabins estimated.
export const fjellheisen = span(new THREE.Vector3(-196.4, 50, -272.6), new THREE.Vector3(188.44, 421, 261.95), 14, 3.6)

const lines = {
  wengen: cableLine(track, heading, 96),
  nyc: cableLine(riverTrack, 0, 320),
  rio: rioUpper,
  praia: rioLower,
  tromso: fjellheisen,
}

// The other line stays docked while the passenger walks across Morro da Urca.
export function parkAtUrca({ car, bogie }: Cabin, upper: boolean) {
  const line = upper ? rioUpper : rioLower
  const pitch = line.sample(car.position, upper ? 0 : 1, -trackOffset)
  car.rotation.y = line.heading
  bogie.rotation.x = -pitch
}

export function placeCar({ car, bogie }: Cabin, trip: Journey, passenger: boolean, sway: boolean) {
  const passengerLane = trip.quick && (trip.route === 'wengen' || trip.route === 'nyc') ? 1 : -1
  const lane = passenger ? passengerLane : -passengerLane
  const fraction = passenger ? trip.fraction : trip.oppositeFraction
  const line = trip.route === 'rio' && !trip.upperLine ? rioLower : lines[trip.route]
  const pitchOnTrack = line.sample(car.position, fraction, lane * line.offset)
  const amplitude = sway ? trip.speed : 0
  const seconds = trip.seconds
  const roll = amplitude * (.0038 * Math.sin(seconds * 1.14 + lane) + .0017 * Math.sin(seconds * .54))
  let pitch = amplitude * .0019 * Math.cos(seconds * .89)
  // The suspended body lags the carriage under power and leads it on braking.
  // Use journey time so pausing or photographing never advances the swing.
  const pull = sway ? trip.pull * (passenger ? 1 : -1) : 0
  if (pull) {
    const t = Math.min(seconds, trip.duration - seconds)
    const settle = (1 - Math.cos(t * swingRate)) * Math.exp(-.38 * t)
    pitch += pull * (.012 * pull * pull + .019 * settle)
  }
  car.rotation.set(pitch, line.heading, roll, 'YXZ')
  // Pivot about the suspension, keeping the roller assembly on the cable.
  car.position.y += hangerHeight
  car.translateY(-hangerHeight)
  bogie.quaternion.copy(car.quaternion).invert()
  bogie.quaternion.multiply(line.rotation)
  bogie.rotateX(-pitchOnTrack)
}

function pylon() {
  const structure = new THREE.Group()
  structure.position.copy(support)
  structure.rotation.y = heading
  const steel = new THREE.MeshStandardMaterial({ color: 0x848b89, metalness: .62, roughness: .51 })
  const elements: THREE.Matrix4[] = []
  const tint: THREE.Color[] = []
  const beam = new THREE.Object3D()
  function connect(start: THREE.Vector3, end: THREE.Vector3, size: number, color = 0xffffff) {
    beam.position.lerpVectors(start, end, .5)
    beam.lookAt(end)
    beam.scale.set(size, size, start.distanceTo(end))
    beam.updateMatrix()
    elements.push(beam.matrix.clone())
    tint.push(new THREE.Color(color))
  }

  function corner(level: number, side: number) {
    const half = 3.3 - level * .19
    return new THREE.Vector3(side < 2 ? -half : half, -46 + level * 5.6, side % 3 ? -half : half)
  }
  for (let level = 1; level < 9; level++) {
    for (let side = 0; side < 4; side++) {
      const a = corner(level, side)
      const b = corner(level, (side + 1) % 4)
      connect(a, corner(level + 1, side), .32)
      connect(a, b, .17)
      connect(a, corner(level + 1, (side + 1) % 4), .15)
      connect(b, corner(level + 1, side), .15)
      if (level >= 2) {
        const center = a.clone().lerp(corner(level + 1, (side + 1) % 4), .5)
        connect(center, center.clone().add(new THREE.Vector3(0,.31,0)), .29, 0xabb3b3)
      }
    }
  }
  // The four footings meet different levels of the surveyed hillside.
  for (const side of [0, 1, 2, 3]) {
    const point = corner(2, side)
    const top = side % 3 ? -34 : -31.4
    connect(point.clone().setY(top - 4), point.clone().setY(top), 1.24, 0xcccbc1)
    connect(point.clone().setY(top), point.clone().setY(top + .15), .94, 0x929b98)
  }
  for (const x of [-.29,.29]) connect(new THREE.Vector3(x,-33,0),new THREE.Vector3(x,5.6,0),.065)
  for (let y = -33; y < 4.65; y += .32) {
    connect(new THREE.Vector3(-.3,y,0),new THREE.Vector3(.3,y,0),.043)
  }
  for (const z of [-1.15, 1.15]) {
    connect(new THREE.Vector3(-3.3, 4.4, z), new THREE.Vector3(3.3, 4.4, z), .58)
    for (const y of [4.75, 5.22, 5.72]) {
      connect(new THREE.Vector3(-3.2,y,z), new THREE.Vector3(3.2,y,z), .055)
    }
    for (let x = -3.2; x <= 3.2; x += 1.28) {
      connect(new THREE.Vector3(x, 4.6, z),new THREE.Vector3(x, 5.75, z), .058)
    }
  }
  for (const side of [-1, 1]) {
    const joint = new THREE.Vector3(side * 3.18, 4.4, 0)
    connect(new THREE.Vector3(joint.x,4.4,-1.2), new THREE.Vector3(joint.x,4.4,1.2), .57)
    connect(new THREE.Vector3(side * 1.8, -1.5, 0), joint, .45)
    const top = new THREE.Vector3(joint.x, hangerHeight - .33, 0)
    connect(joint, top, .5)
    connect(top.clone().setY(5.35),top.clone().setY(5.7),.525,0xf29014)
    connect(top, new THREE.Vector3(side * (trackOffset + cableSpacing), top.y, 0), .42)
  }
  const frame = new THREE.InstancedMesh(new THREE.BoxGeometry(), steel, elements.length)
  elements.forEach((matrix, i) => {
    frame.setMatrixAt(i, matrix)
    frame.setColorAt(i, tint[i])
  })
  frame.castShadow = frame.receiveShadow = true
  structure.add(frame)
  return structure
}

function tramTowers() {
  const beam = new THREE.Object3D()
  const pieces: THREE.Matrix4[] = []
  const colors: THREE.Color[] = []
  const steel = 0x798481, brace = 0x536462
  type End = [number, number, number]
  function member(a: End, b: End, width: number, color = steel, depth = width) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b)
    beam.position.lerpVectors(start, end, .5)
    beam.lookAt(end)
    beam.scale.set(width, depth, start.distanceTo(end))
    beam.updateMatrix()
    pieces.push(beam.matrix.clone())
    colors.push(new THREE.Color(color))
  }
  for (const [z, floor, ground] of river.slice(1,-1)) {
    const high = floor + hangerHeight - .34
    const bays = Math.ceil((high - ground) / 5)
    if (z < 500) {
      member([0,ground-.66,z],[0,ground+.49,z],7.35,0x928c81,9.96)
      for (const side of [-1,1]) {
        for (const h of [.63,1.58]) {
          member([side*3.48,ground+h,z-4.72],[side*3.48,ground+h,z+4.72],.074,brace)
          member([-3.48,ground+h,z+side*4.72],[3.48,ground+h,z+side*4.72],.074,brace)
        }
        for (let i = -4; i <= 4; i++) {
          const x = side*3.48, dz = z+i*1.18
          member([x,ground+.45,dz],[x,ground+1.62,dz],.068,brace)
          if (Math.abs(i) < 4) member([i*.87,ground+.45,z+side*4.72],[i*.87,ground+1.62,z+side*4.72],.068,brace)
        }
      }
    }
    function corner(level: number, side: number): End {
      const t = level / bays
      return [(side < 2 ? -1 : 1) * (2.32 - t * .92), THREE.MathUtils.lerp(ground + .8, high - 2.4, t),
        z + (side % 3 ? -1 : 1) * (3.45 - t * 1.83)]
    }
    for (let side = 0; side < 4; side++) {
      const adjacent = (side + 1) % 4
      const foot = corner(0, side)
      member([foot[0], ground - 3, foot[2]], foot, 1.54, 0xc8bca4)
      for (let i = 0; i < bays; i++) {
        const a = corner(i, side), b = corner(i, adjacent)
        const c = corner(i + 1, side), d = corner(i + 1, adjacent)
        member(a, b, .19, brace)
        member(a, c, .42)
        member(a, d, .134, brace)
        member(b, c, .134, brace)
      }
      const cap = corner(bays, side)
      member(cap, [cap[0], high, cap[2]], .41)
      member(cap, [Math.sign(cap[0])*3.08, high - .55, cap[2]], .26)
    }
    for (const side of [-1,1]) {
      const x = side * trackOffset
      const kz = z+1.62*side
      member([side*.263,ground+.7,z],[side*.263,high-.38,z],.073,brace)
      member([-3.22,high-.55,kz],[3.22,high-.55,kz], .45)
      member([x,high,z],[0,high,z], .54)
      member([side*1.45,high-3.6,z],[side*3.13,high,z], .37)
      member([side*2.8,high-.52,z-1.9],[side*2.8,high-.52,z+1.9], .81, brace, .12)
      for (const dz of [-1.55,0,1.55]) {
        member([side*3.11,high-.46,z+dz],[side*3.11,high+.64,z+dz], .06, 0xdf9834)
      }
      member([side*3.11,high+.64,z-1.55],[side*3.11,high+.64,z+1.55],.08,0xe9b054)
    }
    for (let y = ground+.9; y < high-.38; y += .36) {
      member([-.27,y,z],[.27,y,z],.043,brace)
    }
  }
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: .64, metalness: .38 }), pieces.length)
  pieces.forEach((matrix, i) => {
    towers.setMatrixAt(i, matrix)
    towers.setColorAt(i, colors[i])
  })
  towers.castShadow = towers.receiveShadow = true
  return towers
}

export function createLift(route: keyof typeof lines) {
  const lift = new THREE.Group()
  if (route === 'nyc') lift.add(tramTowers())
  if (route === 'wengen') lift.add(pylon())
  const steel = new THREE.MeshStandardMaterial({ color: 0x343835, roughness: .56, metalness: .55 })
  const { sample, segments, offset: spacing } = lines[route]
  for (const lane of [-spacing, spacing]) {
    for (const offset of [-cableSpacing, 0, cableSpacing]) {
      const points = Array.from({ length: segments + 1 }, (_, i) => {
        const point = new THREE.Vector3()
        sample(point, i / segments, lane + offset)
        point.y += hangerHeight - (offset === 0 ? .15 : 0)
        return point
      })
      const curve = new THREE.CatmullRomCurve3(points)
      lift.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(144, segments), offset === 0 ? .022 : .038, 6), steel))
    }
  }
  return lift
}
