import * as THREE from 'three'
import type { Journey, Station } from './journey'

const trackOffset = 5.4
export const hangerHeight = 7.2
export const cableSpacing = .38

// Federal Office of Transport route 71.057, relative to LV95 (2637700, 1162100).
// The support height and unloaded sag are visual estimates, not surveying data.
const station = new THREE.Vector3(-707, 1282.5, 320)
const support = new THREE.Vector3(488, 2041, -301)
const terminus = new THREE.Vector3(770, 2229.5, -452)
const firstSpan = Math.hypot(support.x - station.x, support.z - station.z)
const run = firstSpan + Math.hypot(terminus.x - support.x, terminus.z - support.z)
const heading = Math.atan2(support.x - station.x, support.z - station.z)
const right = new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading))
const trackRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, heading, 0))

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

export function placeCar({ car, bogie }: Cabin, trip: Journey, passenger: boolean, sway: boolean) {
  // The full journey uses the south platform. Keep the original lane and
  // left-hand passing shot on the one-minute ride.
  const lane = trip.quick === passenger ? 1 : -1
  const fraction = passenger ? trip.fraction : 1 - trip.fraction
  const pitchOnTrack = track(car.position, fraction, lane * trackOffset)
  const amplitude = sway ? trip.speed : 0
  const seconds = trip.seconds
  const roll = amplitude * (.0038 * Math.sin(seconds * 1.14 + lane) + .0017 * Math.sin(seconds * .54))
  const pitch = amplitude * .0019 * Math.cos(seconds * .89)
  car.rotation.set(pitch, heading, roll, 'YXZ')
  // Pivot about the suspension, keeping the roller assembly on the cable.
  car.position.y += hangerHeight
  car.translateY(-hangerHeight)
  bogie.quaternion.copy(car.quaternion).invert().multiply(trackRotation)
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

export function createLift() {
  const lift = new THREE.Group()
  lift.add(pylon())
  const steel = new THREE.MeshStandardMaterial({ color: 0x343835, roughness: .56, metalness: .55 })
  for (const lane of [-trackOffset, trackOffset]) {
    for (const offset of [-cableSpacing, 0, cableSpacing]) {
      const points = Array.from({ length: 97 }, (_, i) => {
        const point = new THREE.Vector3()
        track(point, i / 96, lane + offset)
        point.y += hangerHeight - (offset === 0 ? .15 : 0)
        return point
      })
      const curve = new THREE.CatmullRomCurve3(points)
      lift.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 144, offset === 0 ? .022 : .038, 6), steel))
    }
  }
  return lift
}
