import * as THREE from 'three'
import { placeStation } from './lift'

// The label is the published summit elevation. The pin sits on the visible
// crest of the packed terrain nearest the swisstopo gazetteer location.
const summits: [name: string, metres: number, east: number, altitude: number, south: number][] = [
  ['Wetterhorn', 3692, 14178, 3616.8, -3435],
  ['Schreckhorn', 4078, 14468, 4030.7, 2026],
  ['Eiger', 3967, 5733, 3967.2, 3467],
  ['Mönch', 4107, 5135, 4107.1, 5589],
  ['Tschuggen', 2521, 1445, 2520.7, 977],
  ['Jungfrau', 4158, 2493, 4158.2, 8023],
  ['Breithorn', 3780, -3959, 3681.8, 14468],
  ['Gspaltenhorn', 3436, -7883, 3423.4, 10898],
]

export function createTelescope() {
  const station = new THREE.Group()
  placeStation(station, 'Männlichen')
  const lens = new THREE.Vector3(-36.8, 1.31, -4.3)
  const point = new THREE.Vector3()
  const peaks = summits.map(([name, metres, x, y, z]) => {
    const summit = new THREE.Vector3(x, y, z)
    const delta = station.worldToLocal(summit.clone()).sub(lens)
    const distance = Math.hypot(delta.x, delta.z)
    return {
      name, summit, yaw: Math.atan2(-delta.x, -delta.z), pitch: Math.atan2(delta.y, distance),
      detail: `${metres.toLocaleString('en-US')} m  ·  ${(distance / 1000).toFixed(1)} km away`,
    }
  })
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ')
  function focus(peak: typeof peaks[number]) {
    rotation.set(peak.pitch - .049, peak.yaw, 0)
  }
  focus(peaks[2])

  return {
    lens, rotation,
    pan(dx: number, dy: number) {
      rotation.y = THREE.MathUtils.clamp(rotation.y - dx, peaks.at(-1)!.yaw - .13, peaks[0].yaw + .13)
      rotation.x = THREE.MathUtils.clamp(rotation.x - dy, -.24, .48)
    },
    step(direction: number) {
      const ordered = direction > 0 ? peaks : [...peaks].reverse()
      focus(ordered.find(peak => direction * (rotation.y - peak.yaw) > .016) ?? ordered[0])
    },
    marker(camera: THREE.PerspectiveCamera, width: number, height: number) {
      const peak = peaks.reduce((a, b) =>
        Math.abs(a.yaw - rotation.y) < Math.abs(b.yaw - rotation.y) ? a : b)
      point.copy(peak.summit).project(camera)
      const top = (1 - point.y) * height / 2
      if (point.z > 1 || Math.abs(point.x) * width > width - 180 ||
          top < (height > 490 ? 150 : 66) || top > height - (height > 490 ? 175 : 191)) return
      return { peak, left: (1 + point.x) * 50, top: (1 - point.y) * 50 }
    },
  }
}
