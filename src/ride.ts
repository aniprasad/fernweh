import * as THREE from 'three'
import { createPassengerCar, createPassingCar } from './cabin'
import { createLift, crossing, placeCar } from './lift'
import { addScenery } from './scenery'

const { clamp } = THREE.MathUtils
export const coverTime = crossing + .63

export class Ride {
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(66, 1, .12, 36000)
  private readonly car = createPassengerCar()
  private readonly other = createPassingCar()
  private readonly renderer: THREE.WebGLRenderer
  private readonly velocity = new THREE.Vector2()
  private readonly direction = new THREE.Vector2()
  private readonly toOther = new THREE.Vector3()
  private readonly cameraRight = new THREE.Vector3()
  private readonly sun = new THREE.DirectionalLight(0xfff0cf, 2.35)
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private walkingPhase = 0
  walking = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.sun.target = this.car
    this.sun.castShadow = true
    Object.assign(this.sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: .5, far: 30 })
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.normalBias = .008
    this.sun.shadow.bias = -.00025
    this.car.add(this.camera)
    const bounce = new THREE.DirectionalLight(0xe4edff, .94)
    bounce.position.set(-5, 3, -8)
    this.scene.add(this.car, this.other.car, createLift(), this.sun, new THREE.HemisphereLight(0xd9edff, 0xe9ddcb, 1.5), bounce)
  }

  async load(progress: (fraction: number) => void) {
    await addScenery(this.scene, progress)
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) {
      await this.renderer.compileAsync(this.scene, this.camera)
    }
    if (this.renderer.getContext().isContextLost()) throw new Error('WebGL context lost during loading')
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth)
    const h = Math.max(1, this.canvas.clientHeight)
    const density = Math.min(devicePixelRatio, 2, Math.sqrt(2_600_000 / (w * h)))
    const width = Math.round(w * density)
    const height = Math.round(h * density)
    if (this.canvas.width === width && this.canvas.height === height && this.camera.aspect === w / h) return false
    this.renderer.setSize(width, height, false)
    this.camera.aspect = w / h
    this.camera.fov = clamp(66 + (1.5 - w / h) * 20, 66, 86)
    this.camera.updateProjectionMatrix()
    return true
  }

  reset(cover = false) {
    this.velocity.set(0, 0)
    this.walkingPhase = 0
    this.walking = false
    if (cover) {
      const narrow = clamp((1.47 - this.camera.aspect) / .95, 0, 1)
      this.camera.position.set(-1.07, 1.62, -1.4)
      this.camera.rotation.set(-.18 - narrow * .25, 1.35 - narrow * .24, 0, 'YXZ')
    } else {
      this.camera.position.set(.14, 1.62, -1.83)
      this.camera.rotation.set(-.18, .37, 0, 'YXZ')
    }
    this.zoom = 1
  }

  get altitude() {
    return Math.round(this.car.position.y)
  }

  get pan() {
    const position = this.toOther.setFromMatrixPosition(this.camera.matrixWorld)
    position.subVectors(this.other.car.position, position).normalize()
    return this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0).dot(position)
  }

  set zoom(value: number) {
    this.camera.zoom = clamp(value, 1, 3)
    this.camera.updateProjectionMatrix()
  }

  get zoom() {
    return this.camera.zoom
  }

  look(horizontal: number, vertical: number) {
    const angles = this.camera.rotation
    angles.y -= horizontal / this.zoom
    angles.x = clamp(angles.x - vertical / this.zoom, -1.49, 1.49)
  }

  move(dt: number, keys: Set<string>) {
    const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative))
    this.look(axis('ArrowRight', 'ArrowLeft') * dt * 1.45, axis('ArrowDown', 'ArrowUp') * dt * 1.22)
    const { position, rotation } = this.camera
    const input = this.direction.set(axis('KeyD', 'KeyA'), axis('KeyS', 'KeyW')).normalize()
    const x = input.x * Math.cos(rotation.y) + input.y * Math.sin(rotation.y)
    const z = input.y * Math.cos(rotation.y) - input.x * Math.sin(rotation.y)
    this.velocity.lerp(input.set(x, z).multiplyScalar(1.36), 1 - Math.exp(-dt * 16))
    const nextX = clamp(position.x + this.velocity.x * dt, -1.52, 1.52)
    const nextZ = clamp(position.z + this.velocity.y * dt, -2.48, 2.48)
    const step = Math.hypot(nextX - position.x, nextZ - position.z)
    this.walking = step > dt * .2
    this.walkingPhase += step * 9
    const bob = this.reduceMotion.matches ? 0 : Math.sin(this.walkingPhase) * .012 * Math.min(1, step / Math.max(.001, dt))
    position.set(nextX, 1.62 + bob, nextZ)
  }

  draw(seconds: number) {
    placeCar(this.car, seconds, 1, !this.reduceMotion.matches)
    placeCar(this.other.car, seconds, -1, !this.reduceMotion.matches, this.other.bogie)
    this.sun.position.copy(this.car.position)
    this.sun.position.x += 9
    this.sun.position.y += 11
    this.sun.position.z += 5
    this.renderer.render(this.scene, this.camera)
  }

  async takePhoto(seconds: number) {
    // Copy during the render turn so the WebGL buffer need not be preserved.
    this.draw(seconds)
    const image = document.createElement('canvas')
    image.width = this.canvas.width
    image.height = this.canvas.height
    const ctx = image.getContext('2d')
    if (!ctx) throw new Error('Could not create the photo.')
    ctx.drawImage(this.canvas, 0, 0)
    ctx.font = `${Math.max(11, image.width / 135)}px sans-serif`
    ctx.textAlign = 'right'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 3
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillText('©swisstopo', image.width - 12, image.height - 12)
    return new Promise<Blob>((resolve, reject) => image.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Could not encode the photo.'))
    }, 'image/png'))
  }
}
