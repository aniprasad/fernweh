import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { createPassengerCar } from './cabin'
import type { Journey } from './journey'

type Cabin = Pick<ReturnType<typeof createPassengerCar>, 'car' | 'doors'>

function fitting(group: THREE.Group, name: string) {
  const mesh = group.getObjectByName(name)
  if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) {
    throw new Error(`Missing Wengen cabin fitting: ${name}`)
  }
  return mesh
}

function indicator(screen: THREE.Mesh) {
  const canvas = document.createElement('canvas')
  canvas.width = 1248
  canvas.height = 240
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create the Wengen altitude display.')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = false
  map.anisotropy = 4
  screen.material = new THREE.MeshBasicMaterial({ map, toneMapped: false })

  // The exterior route plate and both interior indicators share one atlas.
  ctx.fillStyle = '#191d20'
  ctx.fillRect(0, 120, 1248, 120)
  ctx.save()
  ctx.translate(624, 120)
  ctx.scale(.64, 1)
  ctx.font = '660 86px Inter, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff9ef'
  ctx.fillText('WENGEN   —   MÄNNLICHEN', 0, 92)
  for (const side of [-1, 1]) {
    ctx.fillRect(side * 672, 58, side * 183, 5)
    ctx.beginPath()
    ctx.arc(side * 855, 60, 13, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  ctx.fillStyle = '#bd251f'
  ctx.fillRect(0, 0, 120, 120)
  ctx.fillStyle = '#fff9ef'
  ctx.fillRect(24, 49, 72, 22)
  ctx.fillRect(49, 24, 22, 72)
  let lastHeight = -1
  let lastPhase = ''
  let lastStop = ''
  return (trip: Journey, height: number) => {
    const docked = trip.phase === 'station'
    const name = docked ? trip.origin : trip.destination
    if (height === lastHeight && trip.phase === lastPhase && name === lastStop) return
    lastHeight = height
    lastPhase = trip.phase
    lastStop = name
    ctx.fillStyle = '#191d20'
    ctx.fillRect(120, 0, 1128, 120)
    ctx.textAlign = 'left'
    ctx.font = '620 75px Inter, sans-serif'
    ctx.fillStyle = '#f4eee2'
    ctx.fillText(name, 152, 87, 466)
    ctx.strokeStyle = '#a8aaa5'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(676, 81)
    ctx.lineTo(875, 39)
    ctx.stroke()
    const cycle = trip.phase === 'closing' || trip.phase === 'opening'
    ctx.fillStyle = docked ? '#83dfa8' : cycle ? '#ffc056' : '#fcf0d7'
    ctx.beginPath()
    ctx.arc(676 + trip.fraction * 199, 81 - trip.fraction * 42, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffd79a'
    ctx.font = '570 68px Inter, sans-serif'
    ctx.fillText(`${height.toLocaleString('de-CH')} m`, 1216, 85)
    map.needsUpdate = true
  }
}

export async function fitWengenCabin(passenger: Cabin, data: ArrayBuffer) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
  const oak = fitting(scene, 'Oak').material
  if (!oak.map) throw new Error('Missing Wengen cabin timber texture.')
  oak.map.anisotropy = 4
  oak.bumpMap = oak.map
  oak.bumpScale = .007
  const display = indicator(fitting(scene, 'Readout'))
  const swing = mountFittings(passenger, scene)
  return (seconds: number, trip: Journey) => {
    display(trip, Math.round(passenger.car.position.y))
    swing(seconds, trip)
  }
}

export function mountFittings({ car, doors }: Cabin, scene: THREE.Group) {
  // Two panels ride the actual sliding leaves; the opposite pair stays latched.
  const guard = fitting(scene, 'Kickplate')
  guard.removeFromParent()
  guard.receiveShadow = true
  for (const [i, door] of doors.entries()) {
    const z = i === 0 ? -.42 : .42
    for (const x of [-1.854, 1.8]) {
      const panel = guard.clone()
      const turn = x < 0 ? Math.PI / 2 : -Math.PI / 2
      panel.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z))
      const parent = x < 0 ? door : scene
      parent.add(panel)
    }
  }

  // Keep the exporter's quantization transform below each ceiling pivot.
  const template = fitting(scene, 'Grip')
  template.removeFromParent()
  template.updateMatrix()
  const offsets = [-1.62, -1.23, 1.23, 1.62]
  const straps = new THREE.InstancedMesh(template.geometry, template.material, offsets.length * 2)
  straps.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  straps.frustumCulled = false
  scene.add(straps)
  scene.traverse(part => {
    if (part instanceof THREE.Mesh && part.name !== 'Readout') {
      part.receiveShadow = true
      part.castShadow = part.name === 'Oak'
    }
  })
  car.add(scene)
  const pivot = new THREE.Object3D()
  return (seconds: number, trip: Journey) => {
    for (let i = 0; i < straps.count; i++) {
      pivot.position.set(i < offsets.length ? -1.12 : 1.12, 2.27, offsets[i % offsets.length])
      // Hang vertically in world space, lagging in the direction opposite acceleration.
      const lag = seconds ? .055 * trip.pull + .012 * trip.speed * Math.sin(seconds * (6.38 + .04 * i)) : 0
      pivot.rotation.set(lag - car.rotation.x, 0, -car.rotation.z)
      pivot.updateMatrix()
      straps.setMatrixAt(i, pivot.matrix.multiply(template.matrix))
    }
    straps.instanceMatrix.needsUpdate = true
  }
}
