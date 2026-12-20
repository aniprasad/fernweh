import * as THREE from 'three'

export const duration = 60
export const crossing = duration / 2
const travelTime = 300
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

function track(point: THREE.Vector3, fraction: number, lane: number) {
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

export function placeCar(car: THREE.Group, seconds: number, direction: 1 | -1, sway: boolean, bogie?: THREE.Group) {
  const fraction = .5 + direction * (seconds - crossing) / travelTime
  const pitchOnTrack = track(car.position, fraction, direction * trackOffset)
  const roll = sway ? .0038 * Math.sin(seconds * 1.14 + direction) + .0017 * Math.sin(seconds * .54) : 0
  const pitch = sway ? .0019 * Math.cos(seconds * .89) : 0
  car.rotation.set(pitch, heading, roll, 'YXZ')
  // Pivot about the suspension, keeping the roller assembly on the cable.
  car.position.y += hangerHeight
  car.translateY(-hangerHeight)
  if (bogie) {
    bogie.quaternion.copy(car.quaternion).invert().multiply(trackRotation)
    bogie.rotateX(-pitchOnTrack)
  }
}

function pylon() {
  const structure = new THREE.Group()
  structure.position.copy(support)
  structure.rotation.y = heading
  const steel = new THREE.MeshStandardMaterial({ color: 0x657073, metalness: .48, roughness: .62 })
  const elements: THREE.Matrix4[] = []
  const beam = new THREE.Object3D()
  function connect(start: THREE.Vector3, end: THREE.Vector3, size: number) {
    beam.position.lerpVectors(start, end, .5)
    beam.lookAt(end)
    beam.scale.set(size, size, start.distanceTo(end))
    beam.updateMatrix()
    elements.push(beam.matrix.clone())
  }

  function corner(level: number, side: number) {
    const half = 3.3 - level * .19
    return new THREE.Vector3(side < 2 ? -half : half, -46 + level * 5.6, side % 3 ? -half : half)
  }
  for (let level = 0; level < 9; level++) {
    for (let side = 0; side < 4; side++) {
      const a = corner(level, side)
      const b = corner(level, (side + 1) % 4)
      connect(a, corner(level + 1, side), .32)
      connect(a, b, .17)
      connect(a, corner(level + 1, (side + 1) % 4), .15)
      connect(b, corner(level + 1, side), .15)
    }
  }
  connect(new THREE.Vector3(-7, 4.4, 0), new THREE.Vector3(7, 4.4, 0), 1.1)
  for (const side of [-1, 1]) {
    const joint = new THREE.Vector3(side * trackOffset, 4.4, 0)
    connect(new THREE.Vector3(side * 2, -1.5, 0), joint, .45)
    connect(joint, new THREE.Vector3(joint.x, hangerHeight, 0), 1.2)
  }
  const frame = new THREE.InstancedMesh(new THREE.BoxGeometry(), steel, elements.length)
  elements.forEach((matrix, i) => frame.setMatrixAt(i, matrix))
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
