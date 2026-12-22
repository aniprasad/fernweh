import * as THREE from 'three'
import { createPassengerCar, createPassingCar } from './cabin'
import { createLift, placeCar } from './lift'
import { addScenery } from './scenery'
import { Journey, type Mode, type Route } from './journey'
import { createTelescope } from './telescope'
import { printSize } from './postcard'
import type { createStations } from './stations'
import type { eastRiver } from './eastRiver'
import type { rio } from './rio'
import type { tromso } from './tromso'

const { clamp } = THREE.MathUtils
const pixelBudget = 2_600_000

export interface LightRig {
  direction: THREE.Vector3
  key: THREE.DirectionalLight
  fill: THREE.HemisphereLight
  bounce: THREE.DirectionalLight
  lamps: THREE.IUniform<number>
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  return renderer
}

export class Ride {
  trip: Journey
  private readonly telescope = createTelescope()
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(66, 1, .12, 36000)
  private readonly passenger: ReturnType<typeof createPassengerCar>
  private readonly other: ReturnType<typeof createPassingCar>
  private readonly canvas: HTMLCanvasElement
  private stations?: Awaited<ReturnType<typeof createStations>>
  private landscape?: Awaited<ReturnType<typeof addScenery>>
  private city?: Awaited<ReturnType<typeof eastRiver>>
  private coast?: Awaited<ReturnType<typeof rio | typeof tromso>>
  private readonly toOther = new THREE.Vector3()
  private readonly cameraRight = new THREE.Vector3()
  private readonly sun = new THREE.DirectionalLight(0xfff1d3, 2.73)
  private readonly bounce = new THREE.DirectionalLight(0xe0edff, .45)
  private readonly hemisphere = new THREE.HemisphereLight(0xe3edff, 0xcac5b4, 1.28)
  private readonly blueHour = { value: false }
  private readonly cabinLight = { value: 0 }
  private readonly sunlight = new THREE.Vector3(9, 11, 5).normalize()
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private shadowRadius = 0
  private motionPixels = pixelBudget
  private motion = false
  private sampleSeconds = 0
  private sampleFrames = 0

  constructor(private readonly renderer: THREE.WebGLRenderer, readonly route: Route = 'wengen') {
    this.canvas = renderer.domElement
    const city = route === 'nyc'
    this.trip = new Journey('quick', route)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(route === 'wengen' ? 1536 : 1024)
    this.sun.shadow.normalBias = .008
    this.sun.shadow.bias = -.00025
    this.bounce.position.set(-5, 3, -8)
    if (city) {
      this.sunlight.set(-.86,.68,-.42).normalize()
      this.bounce.position.set(7, 4, 8)
    } else if (route === 'rio') {
      this.sunlight.set(-.86,.50,-.26).normalize()
      this.sun.color.setHex(0xffdfa9)
      this.sun.intensity = 3.05
      this.hemisphere.color.setHex(0xcce9ff)
      this.hemisphere.groundColor.setHex(0x88a49a)
      this.bounce.position.set(2, 3, 7)
    }
    this.passenger = createPassengerCar(route, this.cabinLight, this.sunlight)
    this.other = createPassingCar(route)
    this.passenger.car.add(this.camera)
    this.scene.add(this.passenger.car, this.other.car, createLift(route), this.sun, this.sun.target,
      this.hemisphere, this.bounce)
  }

  private cityLight(evening: boolean) {
    this.blueHour.value = evening
    this.cabinLight.value = Number(evening)
    this.passenger.lighting?.setLevel(this.cabinLight.value)
    this.other.lighting?.setLevel(this.cabinLight.value)
    // Keep a single shader variant when the menu swaps light. The night
    // sky casts no sharp shadow, so it doesn't need a new map every frame.
    this.sun.shadow.autoUpdate = !evening
    this.sun.shadow.intensity = evening ? 0 : 1
    this.sun.shadow.needsUpdate = this.sun.shadow.map === null
    this.sun.color.setHex(evening ? 0xffbca5 : 0xffdfad)
    this.sun.intensity = evening ? .19 : 2.59
    this.bounce.intensity = evening ? .076 : .33
    this.hemisphere.color.setHex(evening ? 0x9bbcff : 0xd7e8ff)
    this.hemisphere.groundColor.setHex(evening ? 0x634e61 : 0xcac5b4)
    this.hemisphere.intensity = evening ? .47 : 1.28
    this.scene.environmentIntensity = evening ? .105 : 1.15
    this.scene.fog?.color.setHex(evening ? 0x405885 : 0xe7d9c6)
  }

  async load(progress: (fraction: number) => void) {
    if (this.route === 'nyc') {
      const { eastRiver } = await import('./eastRiver')
      this.city = await eastRiver(this.scene, this.other.car, progress, this.blueHour)
    } else if (this.route === 'rio' || this.route === 'tromso') {
      const rig = {
        direction: this.sunlight, key: this.sun, fill: this.hemisphere, bounce: this.bounce, lamps: this.cabinLight,
      }
      const createCoast = this.route === 'tromso' ? (await import('./tromso')).tromso : (await import('./rio')).rio
      this.coast = await createCoast(this.scene, this.other.car, rig, progress)
    } else {
      this.landscape = await addScenery(this.scene, this.other.car, progress)
    }
    await this.waitForGraphics()
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) {
      await this.renderer.compileAsync(this.scene, this.camera)
    }
  }

  // Release GPU handles on route changes and before Three rebuilds a lost
  // context. The scene's CPU data remains available for restoration.
  releaseGraphics() {
    const textures = new Set<THREE.Texture>()
    const materials = new Set<THREE.Material>()
    const geometries = new Set<THREE.BufferGeometry>()
    function collect(value: unknown) {
      if (value instanceof THREE.Texture) textures.add(value)
    }
    this.scene.traverse(object => {
      if (object instanceof THREE.InstancedMesh) object.dispose()
      if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose()
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return
      geometries.add(object.geometry)
      if (Array.isArray(object.material)) object.material.forEach(m => materials.add(m))
      else materials.add(object.material)
    })
    collect(this.scene.environment)
    collect(this.scene.background)
    materials.forEach(material => {
      Object.values(material).forEach(collect)
      if (material instanceof THREE.ShaderMaterial) {
        Object.values(material.uniforms).forEach(uniform => collect(uniform.value))
      }
      material.dispose()
    })
    geometries.forEach(geometry => geometry.dispose())
    this.city?.dispose()
    this.coast?.dispose()
    textures.forEach(texture => {
      if (!texture.renderTarget) texture.dispose()
    })
    this.sun.shadow.dispose()
    this.sun.shadow.needsUpdate = true
    this.renderer.renderLists.dispose()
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
    const budget = this.motion ? this.motionPixels : pixelBudget
    const density = Math.min(devicePixelRatio, 2, Math.sqrt(budget / (w * h)))
    const width = Math.round(w * density)
    const height = Math.round(h * density)
    if (this.canvas.width === width && this.canvas.height === height && this.camera.aspect === w / h) return false
    this.renderer.setSize(width, height, false)
    this.camera.aspect = w / h
    this.camera.fov = clamp(66 + (1.5 - w / h) * 20, 66, 86)
    this.camera.updateProjectionMatrix()
    return true
  }

  // Leave the menu, paused scene and camera at full detail. Only reduce the
  // live buffer after sustained slow frames, never after a single stall.
  setMotion(playing: boolean, viewfinder: boolean) {
    this.passenger.setViewfinder(viewfinder)
    const active = playing && !viewfinder
    if ((!this.city && !this.coast) || this.motion === active) return
    this.motion = active
    this.sampleSeconds = this.sampleFrames = 0
    this.resize()
  }

  private samplePace(dt: number) {
    if (!this.motion || dt <= 0 || dt > .5) return
    this.sampleFrames++
    this.sampleSeconds += Math.min(.2, dt)
    if (this.sampleSeconds < 2) return
    const fps = this.sampleFrames / this.sampleSeconds
    const floor = (this.coast ? fps < 30 : this.blueHour.value && fps < 24) ? 650_000 : 1_000_000
    const area = this.canvas.width * this.canvas.height
    if (fps < 33 && area > floor * 1.01) {
      this.motionPixels = Math.max(floor, area * .71)
      this.resize()
    } else if (this.motionPixels < 1_000_000 && fps > 48) {
      this.motionPixels = 1_000_000
      this.resize()
    }
    this.sampleSeconds = this.sampleFrames = 0
  }

  cover(evening = this.trip.evening) {
    const narrow = clamp((1.47 - this.camera.aspect) / .95, 0, 1)
    this.trip = new Journey('quick', this.route, evening)
    this.trip.seconds = this.trip.duration / 2 + .63
    this.trip.x = -1.07
    this.trip.z = -1.4
    this.trip.pitch = -.18 - narrow * .25
    this.trip.yaw = 1.35 - narrow * .24
    if (this.route === 'nyc') {
      this.cityLight(evening)
      this.trip.seconds = 30.88 - .25 * narrow
      this.trip.clock = this.trip.seconds
      this.trip.x = -1.42
      this.trip.z = -1.64
      this.trip.yaw = 1.28 - .20 * narrow
      this.trip.pitch = -.14 - .154 * narrow
    } else if (this.route === 'rio') {
      this.trip.seconds = 24.8
      this.trip.clock = this.trip.seconds
      this.trip.x = .18
      this.trip.z = -2.29
      this.trip.yaw = -.42 + .21 * narrow
      this.trip.pitch = -.175 - .1 * narrow
    } else if (this.route === 'tromso') {
      this.trip.seconds = this.trip.clock = 36.3 + 3.4 * narrow
      this.trip.x = .17
      this.trip.z = -2.32
      this.trip.yaw = .24 - .23 * narrow
      this.trip.pitch = (evening ? -.166 : -.232) - .11 * narrow
    }
    this.zoom = 1
    this.draw()
  }

  async begin(mode: Mode) {
    if (mode === 'round' && this.route === 'wengen' && !this.stations) {
      if (!this.landscape) throw new Error('Landscape not loaded.')
      const { createStations } = await import('./stations')
      const [stations, meadow] = await Promise.all([
        createStations(this.landscape.spruce, this.other.car), this.landscape.loadCloseups(),
      ])
      stations.group.add(meadow)
      this.stations = stations
      this.scene.add(this.stations.group)
    }
    if (mode === 'round') {
      await this.coast?.loadStations()
      await this.city?.loadCommuters()
    }
    await this.waitForGraphics()
    this.trip = new Journey(mode, this.route, this.trip.evening)
    this.motionPixels = pixelBudget
    this.zoom = 1
    this.resize()
    this.draw()
  }

  get altitude() {
    return Math.round(this.passenger.car.position.y + this.trip.floorOffset)
  }

  get pan() {
    const position = this.toOther.setFromMatrixPosition(this.camera.matrixWorld)
    position.subVectors(this.other.car.position, position).normalize()
    return this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0).dot(position)
  }

  get ferrySound() {
    return this.city?.ferrySound
  }

  set zoom(value: number) {
    this.camera.zoom = this.trip.usingTelescope ? 3.5 : clamp(value, 1, 3)
    this.camera.updateProjectionMatrix()
  }

  get zoom() {
    return this.camera.zoom
  }

  look(horizontal: number, vertical: number) {
    if (this.trip.usingTelescope) this.telescope.pan(horizontal / this.zoom, vertical / this.zoom)
    else this.trip.look(horizontal / this.zoom, vertical / this.zoom)
  }

  get peakMarker() {
    if (this.trip.usingTelescope) {
      return this.telescope.marker(this.camera, this.canvas.clientWidth, this.canvas.clientHeight)
    }
  }

  nextPeak(direction: number) {
    if (this.trip.usingTelescope) this.telescope.step(direction)
  }

  move(dt: number, keys: Set<string>, paused: boolean) {
    this.samplePace(dt)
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
    if (trip.usingTelescope) {
      this.camera.position.copy(this.telescope.lens)
      this.camera.rotation.copy(this.telescope.rotation)
    } else {
      this.camera.position.set(trip.x, 1.62 + bob + trip.floorOffset, trip.z)
      this.camera.rotation.set(trip.pitch, trip.yaw, 0, 'YXZ')
    }
    placeCar(this.passenger, trip, true, sway)
    placeCar(this.other, trip, false, sway)
    const eye = this.camera.getWorldPosition(this.sun.target.position)
    const time = sway ? (this.route === 'tromso' ? trip.polarSeconds : trip.clock) : 0
    this.landscape?.update(time, this.passenger.car.position, this.other.car.position, !trip.quick)
    this.city?.update(time, this.passenger.car.position, this.camera, trip.stationSeconds, trip.quick)
    if (this.coast) {
      this.coast.update(time, trip, eye)
      this.passenger.lighting?.setLevel(this.cabinLight.value)
      this.other.lighting?.setLevel(this.cabinLight.value)
    }
    this.passenger.setDoorOpening(trip)
    this.stations?.update(trip, sway, eye)

    const nearStation = !trip.quick && Math.min(trip.fraction, 1 - trip.fraction) < .035
    const radius = nearStation ? 24 : 5
    if (radius !== this.shadowRadius) {
      this.shadowRadius = radius
      const camera = this.sun.shadow.camera
      Object.assign(camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: .5, far: radius * 5 })
      camera.updateProjectionMatrix()
      this.sun.shadow.normalBias = nearStation ? .022 : .008
    }
    this.sun.position.copy(eye).addScaledVector(this.sunlight, radius * 2.5)
    this.city?.reflect(this.renderer, this.camera)
    this.coast?.reflect(this.renderer, this.camera)
    this.renderer.render(this.scene, this.camera)
  }

  photoSize(large: boolean) {
    const { width, height, clientWidth, clientHeight } = this.canvas
    return large ? printSize(clientWidth || width, clientHeight || height) : { width, height }
  }

  private renderPrint(ctx: CanvasRenderingContext2D) {
    // Four off-axis renders share the shutter instant, shadows and viewport
    // framing. Never allocate a 4K multisampled WebGL buffer on the laptop.
    const { width, height } = ctx.canvas
    const tileW = Math.ceil(width / 2), tileH = Math.ceil(height / 2)
    const original = this.photoSize(false)
    const { renderer, camera } = this
    const gl = renderer.getContext()
    const aspect = camera.aspect
    const update = renderer.shadowMap.autoUpdate
    try {
      renderer.shadowMap.autoUpdate = false
      renderer.setSize(tileW, tileH, false)
      if (gl.drawingBufferWidth !== tileW || gl.drawingBufferHeight !== tileH) {
        throw new Error('Print tile exceeds the graphics buffer.')
      }
      for (let y = 0; y < height; y += tileH) {
        for (let x = 0; x < width; x += tileW) {
          camera.setViewOffset(width, height, x, y, tileW, tileH)
          renderer.render(this.scene, camera)
          ctx.drawImage(this.canvas, x, y)
        }
      }
      if (gl.isContextLost()) throw new Error('Graphics interrupted during capture.')
    } finally {
      camera.aspect = aspect
      camera.clearViewOffset()
      renderer.shadowMap.autoUpdate = update
      renderer.setSize(original.width, original.height, false)
      if (!gl.isContextLost()) renderer.render(this.scene, camera)
    }
  }

  async takePhoto(large = false) {
    // Copy during the render turn so the WebGL buffer need not be preserved.
    this.draw()
    const image = document.createElement('canvas')
    const size = this.photoSize(large)
    image.width = size.width
    image.height = size.height
    const ctx = image.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Could not create the photo.')
    // MSAA coverage at grass edges can leave fractional alpha in WebGL.
    // Composite against the same ground as the player, not the postcard paper.
    ctx.fillStyle = getComputedStyle(document.documentElement).backgroundColor
    ctx.fillRect(0, 0, image.width, image.height)
    if (large) this.renderPrint(ctx)
    else ctx.drawImage(this.canvas, 0, 0)
    ctx.font = `${Math.max(11, image.width / 135)}px sans-serif`
    ctx.textAlign = 'right'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 3
    ctx.fillStyle = 'rgba(255,255,255,.85)'
    ctx.fillText(this.trip.line.credit, image.width - 12, image.height - 12, Math.max(1, image.width - 24))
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
