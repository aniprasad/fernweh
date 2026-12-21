import * as THREE from 'three'
import { createPassengerCar, createPassingCar } from './cabin'
import { createLift, placeCar } from './lift'
import { addScenery } from './scenery'
import { Journey, quickDuration, type Mode } from './journey'
import type { createStations } from './stations'

const { clamp } = THREE.MathUtils

export class Ride {
  trip = new Journey('quick')
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(66, 1, .12, 36000)
  private readonly passenger = createPassengerCar()
  private readonly other = createPassingCar()
  private readonly renderer: THREE.WebGLRenderer
  private stations?: Awaited<ReturnType<typeof createStations>>
  private landscape?: Awaited<ReturnType<typeof addScenery>>
  private readonly toOther = new THREE.Vector3()
  private readonly cameraRight = new THREE.Vector3()
  private readonly sun = new THREE.DirectionalLight(0xfff1d3, 2.73)
  private readonly sunlight = new THREE.Vector3(9, 11, 5).normalize()
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private shadowRadius = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance',
    })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    this.sun.shadow.normalBias = .008
    this.sun.shadow.bias = -.00025
    this.passenger.car.add(this.camera)
    const bounce = new THREE.DirectionalLight(0xe0edff, .45)
    bounce.position.set(-5, 3, -8)
    this.scene.add(this.passenger.car, this.other.car, createLift(), this.sun, this.sun.target,
      new THREE.HemisphereLight(0xe3edff, 0xcac5b4, 1.28), bounce)
  }

  async load(progress: (fraction: number) => void) {
    this.landscape = await addScenery(this.scene, progress)
    await this.waitForGraphics()
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) {
      await this.renderer.compileAsync(this.scene, this.camera)
    }
  }

  // Three rebuilds its GL resources on restoration. Keep the loaded geography,
  // passenger position, and unsaved photos intact instead of reloading the page.
  async waitForGraphics() {
    if (!this.renderer.getContext().isContextLost()) return
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.canvas.removeEventListener('webglcontextrestored', recovered)
        reject(new Error('WebGL context could not be restored.'))
      }, 8000)
      function recovered() {
        clearTimeout(timer)
        resolve()
      }
      this.canvas.addEventListener('webglcontextrestored', recovered, { once: true })
    })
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

  cover() {
    const narrow = clamp((1.47 - this.camera.aspect) / .95, 0, 1)
    this.trip = new Journey('quick')
    this.trip.seconds = quickDuration / 2 + .63
    this.trip.x = -1.07
    this.trip.z = -1.4
    this.trip.pitch = -.18 - narrow * .25
    this.trip.yaw = 1.35 - narrow * .24
    this.zoom = 1
    this.draw()
  }

  async begin(mode: Mode) {
    if (mode === 'round' && !this.stations) {
      if (!this.landscape) throw new Error('Landscape not loaded.')
      const { createStations } = await import('./stations')
      const [stations, meadow] = await Promise.all([createStations(this.landscape.spruce), this.landscape.loadCloseups()])
      stations.group.add(meadow)
      this.stations = stations
      this.scene.add(this.stations.group)
    }
    await this.waitForGraphics()
    this.trip = new Journey(mode)
    this.zoom = 1
    this.resize()
    this.draw()
  }

  get altitude() {
    return Math.round(this.passenger.car.position.y)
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
    this.trip.look(horizontal / this.zoom, vertical / this.zoom)
  }

  move(dt: number, keys: Set<string>, paused: boolean) {
    const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative))
    const horizontal = axis('ArrowRight', 'ArrowLeft')
    const vertical = axis('ArrowDown', 'ArrowUp')
    const sideways = axis('KeyD', 'KeyA')
    const forward = axis('KeyW', 'KeyS')
    const manualDt = Math.min(.12, dt)
    if (horizontal || vertical) this.look(horizontal * manualDt * 1.45, vertical * manualDt * 1.22)
    // Stay at walking speed on low-frame-rate machines without skipping a turn.
    if (this.trip.guided && !paused && !sideways && !forward) {
      for (let left = dt; left > 0 && this.trip.guided; left -= .05) {
        this.trip.move(Math.min(.05, left), 0, 0, false, this.reduceMotion.matches)
      }
    } else {
      this.trip.move(manualDt, sideways, forward, paused, this.reduceMotion.matches)
    }
  }

  draw() {
    const { trip } = this
    const sway = !this.reduceMotion.matches
    const bob = sway && trip.walking ? Math.sin(trip.distanceWalked * 9) * .012 : 0
    this.camera.position.set(trip.x, 1.62 + bob, trip.z)
    this.camera.rotation.set(trip.pitch, trip.yaw, 0, 'YXZ')
    placeCar(this.passenger, trip, true, sway)
    placeCar(this.other, trip, false, sway)
    this.landscape?.update(sway ? trip.clock : 0, this.passenger.car.position, this.other.car.position, !trip.quick)
    this.passenger.setDoorOpening(trip.doors)
    if (this.stations) {
      this.stations.group.visible = !trip.quick
      if (!trip.quick) this.stations.update(trip, sway)
    }

    const nearStation = !trip.quick && Math.min(trip.fraction, 1 - trip.fraction) < .035
    const radius = nearStation ? 24 : 5
    if (radius !== this.shadowRadius) {
      this.shadowRadius = radius
      const camera = this.sun.shadow.camera
      Object.assign(camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: .5, far: radius * 5 })
      camera.updateProjectionMatrix()
      this.sun.shadow.normalBias = nearStation ? .022 : .008
    }
    this.camera.getWorldPosition(this.sun.target.position)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunlight, radius * 2.5)
    this.renderer.render(this.scene, this.camera)
  }

  async takePhoto() {
    // Copy during the render turn so the WebGL buffer need not be preserved.
    this.draw()
    const image = document.createElement('canvas')
    image.width = this.canvas.width
    image.height = this.canvas.height
    const ctx = image.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Could not create the photo.')
    // MSAA coverage at grass edges can leave fractional alpha in WebGL.
    // Composite against the same ground as the player, not the postcard paper.
    ctx.fillStyle = getComputedStyle(document.documentElement).backgroundColor
    ctx.fillRect(0, 0, image.width, image.height)
    ctx.drawImage(this.canvas, 0, 0)
    ctx.font = `${Math.max(11, image.width / 135)}px sans-serif`
    ctx.textAlign = 'right'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 3
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillText('©swisstopo', image.width - 12, image.height - 12)
    // The filmstrip should not keep a decoded full-size bitmap for every shot.
    const preview = document.createElement('canvas')
    preview.width = 192
    preview.height = 128
    const small = preview.getContext('2d')
    if (!small) throw new Error('Could not create the photo thumbnail.')
    const scale = Math.max(preview.width / image.width, preview.height / image.height)
    const w = image.width * scale, h = image.height * scale
    small.drawImage(image, (preview.width - w) / 2, (preview.height - h) / 2, w, h)
    const file = await new Promise<Blob>((resolve, reject) => image.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Could not encode the photo.'))
    }, 'image/png'))
    return { file, thumbnail: preview.toDataURL('image/jpeg', .91) }
  }
}
