import * as THREE from 'three'
import { Architecture } from './architecture'
import { sceneryFiles } from './assets'
import type { Journey } from './journey'
import { fjellheisen } from './lift'
import type { TromsoLight } from './tromsoLight'
import type { detailedStops } from './tromsoStopsDetail'

// Two batches per distant terminal: the snowline and timber silhouette,
// and the strips of light visible from across the span.
function distant(upper: boolean) {
  const k = new Architecture()
  const lit = new THREE.MeshBasicMaterial({ color: 0xeeb378 })
  const steel = 0x4c545b, snow = 0xdde4ed, cedar = upper ? 0x795037 : 0x893c32
  const front = upper ? -1 : 1
  const tilt = -Math.atan(.36)
  k.box(steel, 2.3, 9.8, 0, 19.5, .49, 12, tilt)
  k.box(snow, 2.3, 10.17, 0, 19.45, .27, 11.98, tilt)
  k.box(cedar, 2.3, upper ? 5.4 : 4, -4.75 * front, 18.2, upper ? 11 : 8, .6)
  for (const x of [-6.57, -2.58, 3.6, 9.78, 11.32]) {
    k.box(steel, x, 4.75 + front * .83, 4.7 * front, .38, 9.5 + front * 1.66, .48)
  }
  for (const [x, width] of [[-6.53, 9.05], [3.6, 3.2], [10.26, 2.12]]) {
    k.box(steel, x, -.38, 0, width, .68, 9.64)
    k.box(lit, x, 3.38, 4.32 * front, width * .77, .13, .14)
    if (upper) k.box(0x656567, x, -12, 1, width * .65, 23, 6)
  }
  k.box(cedar, -8.85, 1.93, 0, 4.56, 3.9, 10.4)
  k.box(snow, -9.24, 4.03, 0, 5.74, .38, 11.28)
  if (upper) {
    k.box(cedar, -18.5, -2.47, 1.6, 15.1, 4.91, 19.3)
    k.box(0x494a48, -18.5, -13, 5.5, 12.7, 18, 9)
    k.box(steel, -18.5, 1.55, 8.14, 15, 3.18, 5.9)
    k.box(snow, -18.5, 3.3, 8.14, 15.6, .35, 6.9)
    for (let j = 0; j < 9; j++) k.box(lit, -25 + j * 1.62, 1.6, 5.17, 1.43, 1.87, .11)
    for (const x of [-25.1, -18.5, -12]) k.beam(steel, [x, -13, 1], [x, -4.6, -7.5], .52)
    k.box(0x909599, -18.5, 1.08, -8, 15, .15, .16)
  } else {
    k.box(0xbfc4c8, -16.35, -.24, 0, 10.5, .43, 10.7)
    k.box(lit, -11.16, 1.61, 2.91, .09, 1.34, 2.4)
  }
  return k.finish()
}

function previewRiders(data: ArrayBuffer, light: TromsoLight) {
  // Signed millimetres and one sRGB 5:6:5 word, followed by triangle indices.
  const raw = new Int16Array(data)
  const start = 2 + raw[0] * 8
  if (!raw.length || raw[0] <= 0 || start >= data.byteLength || (data.byteLength-start)%6) {
    throw new Error('Invalid Fjellheisen passenger mesh.')
  }
  const positions = new Float32Array(raw[0] * 3), colors = new Float32Array(raw[0] * 3)
  const color = new THREE.Color()
  for (let i = 0; i < raw[0]; i++) {
    const p = 1 + i * 4, tint = raw[p + 3]
    for (let j = 0; j < 3; j++) positions[3 * i + j] = raw[p + j] * .001
    color.setRGB(((tint >> 11) & 31) / 31, ((tint >> 5) & 63) / 63, (tint & 31) / 31, THREE.SRGBColorSpace)
    color.toArray(colors, i * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(data, start), 1))
  geometry.computeVertexNormals()
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide })
  cloth.onBeforeCompile = shader => {
    shader.uniforms.rideTime = light.time
    shader.vertexShader = 'uniform float rideTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += .007*smoothstep(.43,1.63,position.y)*sin(rideTime*.86+position.z*2.7);`)
  }
  const mesh = new THREE.Mesh(geometry, cloth)
  mesh.name = 'Fjellheisen · preview passengers'
  return mesh
}

export async function tromsoStops(scene: THREE.Scene, other: THREE.Group, light: TromsoLight) {
  const riders = previewRiders(await sceneryFiles('tromso/stops').binary('riders.bin'), light)
  other.add(riders)
  const stops = [fjellheisen.bottom, fjellheisen.top].map((position, i) => {
    const root = new THREE.Group(), outline = distant(i === 1)
    root.name = i ? 'Storsteinen' : 'Tromsdalen'
    root.position.copy(position)
    root.rotation.y = fjellheisen.heading
    root.add(outline)
    scene.add(root)
    return { root, outline }
  })
  let full: Awaited<ReturnType<typeof detailedStops>> | undefined
  let loading: Promise<void> | undefined
  async function load() {
    const { detailedStops } = await import('./tromsoStopsDetail')
    full = await detailedStops(light, stops.map(s => s.root))
    full.halls.forEach(({ group }, i) => stops[i].root.add(group))
    other.add(full.riders.group)
  }
  return {
    loadStations() {
      return loading ??= load().catch(error => { loading = undefined; throw error })
    },
    update(trip: Journey, eye: THREE.Vector3) {
      const nearCar = eye.distanceToSquared(other.position) < 93 ** 2
      riders.visible = nearCar && (trip.quick || !full)
      if (!full) return
      full.riders.group.visible = nearCar && !trip.quick
      if (full.riders.group.visible) {
        const pass = light.time.value ? trip.seconds - trip.duration / 2 : 0
        full.riders.update(pass, eye)
      }
      if (!trip.quick) full.clock.update(trip.stationSeconds)
      full.halls.forEach(({ group, people }, i) => {
        const { root, outline } = stops[i]
        group.visible = !trip.quick && eye.distanceToSquared(root.position) < 342 ** 2
        outline.visible = !group.visible
        if (group.visible) people.update(light.time.value, eye)
      })
    },
  }
}
