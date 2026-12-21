export type Mode = 'quick' | 'round'
export type Station = 'Wengen' | 'Männlichen'
type Phase = 'station' | 'closing' | 'moving' | 'opening' | 'complete'
type Point = [x: number, z: number]

export const quickDuration = 60
export const legDuration = 300
const morningStart = 8 * 3600 + 15 * 60
const ramp = 12
const doorSeconds = 2.4
const cabinEdge = -1.52
const platformEdge = -2.32
const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v))
const smooth = (t: number) => t * t * (3 - 2 * t)

// Passenger-centre bounds along the connected floor. Leave clearance for the
// handrail, door jambs, ticket gates and railings, not just the camera centre.
function width(station: Station, x: number) {
  if (x >= cabinEdge) return 2.48
  if (x > platformEdge) return .56
  if (station === 'Wengen') {
    if (x <= -11.5) return 4.6
    return x < -6.7 ? 1.15 : 2.6
  }
  if (x <= -26) return 5.3
  if (x <= -11) return 1.55
  return x < -7.4 ? 1.25 : 2.6
}

export class Journey {
  readonly quick: boolean
  readonly duration: number
  phase: Phase
  origin: Station = 'Wengen'
  seconds = 0
  clock = 0
  x: number
  z: number
  yaw: number
  pitch: number
  distanceWalked = 0
  walking = false
  laps = 0
  private doorTime = 0
  private visit: 'boarding' | 'arrived' | 'exploring' = 'boarding'
  private path: Point[] = []
  private guideView?: 'board' | 'exit'

  constructor(mode: Mode) {
    this.quick = mode === 'quick'
    this.duration = this.quick ? quickDuration : legDuration
    this.phase = this.quick ? 'moving' : 'station'
    this.x = this.quick ? .14 : -24
    this.z = this.quick ? -1.83 : 0
    this.yaw = this.quick ? .37 : -Math.PI / 2
    this.pitch = this.quick ? -.18 : .015
  }

  get destination(): Station {
    return this.origin === 'Wengen' ? 'Männlichen' : 'Wengen'
  }

  get doors() {
    if (this.phase === 'station') return 1
    const travel = smooth(Math.max(0, (this.doorTime - .55) / (doorSeconds - .55)))
    if (this.phase === 'opening') return travel
    if (this.phase === 'closing') return 1 - travel
    return 0
  }

  get speed() {
    if (this.phase !== 'moving') return 0
    if (this.quick) return 1
    return smooth(Math.min(this.seconds, this.duration - this.seconds, ramp) / ramp)
  }

  get fraction() {
    if (this.quick) return .5 + (this.seconds - quickDuration / 2) / legDuration
    // Integral of a smooth speed ramp at each terminal. Mirroring about
    // midspan keeps the meeting of the two cabins at precisely half time.
    const t = Math.min(this.seconds, this.duration - this.seconds)
    const u = t / ramp
    const distance = t < ramp ? ramp * u ** 3 * (1 - u / 2) : t - ramp / 2
    const startHalf = this.seconds <= this.duration / 2
    const f = distance / (this.duration - ramp)
    return startHalf === (this.origin === 'Wengen') ? f : 1 - f
  }

  get guided() {
    return this.path.length > 0
  }

  get action() {
    if (this.phase !== 'station') return ''
    if (this.guided) return 'Stop walking'
    if (this.visit !== 'boarding') return this.origin === 'Wengen' ? 'Walk to village' : 'Walk to lookout'
    return this.x >= cabinEdge ? `Ride to ${this.destination}` : 'Walk to cabin'
  }

  get atLookout() {
    return this.phase === 'station' && this.origin === 'Männlichen' && this.x <= -26
  }

  get stationSeconds() {
    return (morningStart + this.clock) % 86400
  }

  get photoPlace() {
    if (this.atLookout) return 'Männlichen lookout'
    if (this.phase === 'station' || this.phase === 'closing') return this.origin
    if (this.phase === 'opening') return this.destination
    return `${this.origin} → ${this.destination}`
  }

  cancelGuidedView() {
    this.guideView = undefined
  }

  interact() {
    if (this.phase !== 'station') return
    if (this.guided) {
      this.path = []
      this.guideView = undefined
      return
    }
    if (this.visit === 'boarding' && this.x >= cabinEdge) {
      this.phase = 'closing'
      this.doorTime = 0
      return
    }
    // Reach the aisle before traversing the narrow parts of either station.
    this.guideView = this.visit === 'boarding' ? 'board' : 'exit'
    this.path = [[this.x, 0]]
    if (this.visit === 'boarding') {
      this.path.push([.08, 0], [.08, -1.79])
    } else {
      this.path.push([this.origin === 'Wengen' ? -24 : -34.5, 0])
    }
  }

  look(horizontal: number, vertical: number) {
    this.cancelGuidedView()
    this.yaw -= horizontal
    this.pitch = limit(this.pitch - vertical, 1.49)
  }

  advance(dt: number) {
    this.clock += dt
    while (dt > 0 && this.phase !== 'station' && this.phase !== 'complete') {
      if (this.phase === 'moving') {
        const step = Math.min(dt, this.duration - this.seconds)
        this.seconds += step
        dt -= step
        if (this.seconds === this.duration) this.phase = this.quick ? 'complete' : 'opening'
      } else {
        const step = Math.min(dt, doorSeconds - this.doorTime)
        this.doorTime += step
        dt -= step
        if (this.doorTime < doorSeconds) break
        this.doorTime = 0
        if (this.phase === 'closing') this.phase = 'moving'
        else {
          this.origin = this.destination
          this.phase = 'station'
          this.visit = 'arrived'
          this.seconds = 0
        }
      }
    }
  }

  move(dt: number, sideways: number, forward: number, paused: boolean, reducedMotion = false) {
    const startX = this.x
    const startZ = this.z
    const docked = this.phase === 'station'
    const manual = Math.hypot(sideways, forward)
    if (manual) {
      this.cancelGuidedView()
      this.path = []
    }
    // A guided passenger first sees the doors close, then the floor fall away.
    // Any manual look, walk or camera use cancels the turn for this departure.
    if (this.guideView === 'board' && this.phase === 'moving' && !paused && !reducedMotion) {
      const t = smooth(Math.min(1, this.seconds / 10))
      const yaw = 2.21 * (1 - t) - .21 * t
      this.yaw += limit(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), dt * 1.6)
      this.pitch = -.05 - .155 * t
      if (t === 1 && Math.cos(yaw - this.yaw) > .999) this.cancelGuidedView()
    }
    if (this.guided && !paused) {
      const [x, z] = this.path[0]
      const dx = x - this.x
      const dz = z - this.z
      const distance = Math.hypot(dx, dz)
      const atWindow = this.guideView === 'board' && this.path.length === 1
      const pace = atWindow && !reducedMotion ? .70 : this.x < -3 ? 1.85 : 1.25
      const step = Math.min(distance, dt * pace)
      if (distance > 0) {
        this.x += dx * step / distance
        this.z += dz * step / distance
        if (this.guideView) {
          const facing = this.guideView === 'board' ? Math.atan2(-dx, -dz) : Math.PI / 2
          const turn = (atWindow && !reducedMotion ? 2.21 : facing) - this.yaw
          const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
          this.yaw += limit(angle * (1 - Math.exp(-dt * 4)), dt * 1.65)
          this.pitch += ((atWindow ? -.05 : -.025) - this.pitch) * (1 - Math.exp(-dt * 3))
        }
      }
      if (step === distance) {
        this.path.shift()
        if (!this.guided && (this.guideView === 'exit' || reducedMotion)) this.cancelGuidedView()
      }
    } else if (manual) {
      const step = dt * (this.x < -3 ? 1.85 : 1.36) / manual
      const dx = (sideways * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) * step
      const dz = (-forward * Math.cos(this.yaw) - sideways * Math.sin(this.yaw)) * step
      const min = !docked ? cabinEdge : this.origin === 'Wengen' ? -27 : -36
      const x = Math.max(min, Math.min(1.52, this.x + dx))
      if (Math.abs(this.z) <= width(this.origin, x)) this.x = x
      this.z = limit(this.z + dz, width(this.origin, this.x))
    }
    const distance = Math.hypot(this.x - startX, this.z - startZ)
    this.walking = distance > .0001
    this.distanceWalked += distance
    if (!docked) return
    if (this.visit === 'arrived' && this.x <= platformEdge) {
      if (this.origin === 'Wengen') this.laps++
      this.visit = 'exploring'
    }
    if (this.visit === 'exploring' && (this.x >= cabinEdge || this.x <= (this.origin === 'Wengen' ? -12 : -26))) {
      this.visit = 'boarding'
    }
  }
}
