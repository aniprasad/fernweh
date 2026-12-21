import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const grain = new WeakMap<THREE.Material, number>()

async function surface(file: string, metres: number, color = 0xffffff) {
  const map = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}wengen/${file}.webp`)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const material = new THREE.MeshStandardMaterial({ map, color, roughness: .84, bumpMap: map, bumpScale: .012 })
  grain.set(material, metres)
  return material
}

export async function loadSurfaces() {
  const [timber, concrete, paving, planks] = await Promise.all([
    surface('timber', 1.8), surface('concrete', 2.25, 0xf4f7ff),
    surface('paving', 1.85, 0xe1ebfe), surface('planks', 1.65),
  ])
  return {
    timber, concrete, paving, planks,
    steel: new THREE.MeshStandardMaterial({ color: 0x333d40, metalness: .56, roughness: .47 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc7ccca, metalness: .77, roughness: .32 }),
    red: new THREE.MeshStandardMaterial({ color: 0xe92a1b, roughness: .39, metalness: .15 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x9ebfc8, transparent: true, opacity: .21, roughness: .07, metalness: .5,
      side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
    }),
    light: new THREE.MeshBasicMaterial({ color: 0xffedce }),
  }
}

export type Surfaces = Awaited<ReturnType<typeof loadSurfaces>>
type Point = [number, number, number]
type Finish = THREE.Material | number
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .76 })

export function sign(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not paint the station signs.')
  draw(ctx)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshBasicMaterial({ map, alphaTest: .35 })
}

/** Batch static station parts by surface, including one vertex-coloured batch for painted details. */
export class Architecture {
  private readonly batches = new Map<THREE.Material, THREE.BufferGeometry[]>()

  private add(finish: Finish, shape: THREE.BufferGeometry, x: number, y: number, z: number, rotation: THREE.Quaternion) {
    const material = typeof finish === 'number' ? paint : finish
    const points = shape.getAttribute('position')
    const size = grain.get(material)
    if (size) {
      // Project box faces before rotating them, so a vertical beam carries the grain with it.
      const normal = shape.getAttribute('normal')
      const uv = shape.getAttribute('uv')
      for (let i = 0; i < points.count; i++) {
        const u = Math.abs(normal.getX(i)) > .5 ? points.getZ(i) : points.getX(i)
        const v = Math.abs(normal.getY(i)) > .5 ? -points.getZ(i) : points.getY(i)
        uv.setXY(i, (u + x + z) / size, (v + y - z) / size)
      }
    }
    if (typeof finish === 'number') {
      const rgb = new THREE.Color(finish)
      const colors = new Float32Array(points.count * 3)
      for (let i = 0; i < points.count; i++) rgb.toArray(colors, i * 3)
      shape.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    shape.applyQuaternion(rotation).translate(x, y, z)
    const batch = this.batches.get(material)
    if (batch) batch.push(shape)
    else this.batches.set(material, [shape])
  }

  box(m: Finish, x: number, y: number, z: number, width: number, height: number, depth: number, rx = 0, ry = 0, rz = 0) {
    this.add(m, new THREE.BoxGeometry(width, height, depth), x, y, z,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')))
  }

  panel(m: Finish, x: number, y: number, z: number, width: number, height: number, yaw = 0) {
    this.add(m, new THREE.PlaneGeometry(width, height), x, y, z,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)))
  }

  beam(m: Finish, a: Point, b: Point, width: number, height = width) {
    const [x, y, z] = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), .5)
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    this.box(m, x, y, z, d.length(), height, width, 0, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)))
  }

  rod(m: Finish, a: Point, b: Point, radius: number, segments = 8) {
    const start = new THREE.Vector3(...a)
    const end = new THREE.Vector3(...b)
    const direction = end.clone().sub(start)
    const shape = new THREE.CylinderGeometry(radius, radius, direction.length(), segments)
    const mid = start.lerp(end, .5)
    this.add(m, shape, mid.x, mid.y, mid.z, new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, direction.normalize()))
  }

  finish() {
    const group = new THREE.Group()
    for (const [material, parts] of this.batches) {
      const geometry = mergeGeometries(parts)
      if (!geometry) throw new Error('Cannot merge station geometry.')
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = !material.transparent && !(material instanceof THREE.MeshBasicMaterial)
      group.add(mesh)
    }
    this.batches.clear()
    return group
  }
}
