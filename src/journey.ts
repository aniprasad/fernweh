export type Mode = 'quick' | 'round'
export const routes = {
  wengen: {
    title: 'First Lift', number: '01', region: 'Bernese Oberland', country: 'Switzerland',
    from: 'Wengen', to: 'Männlichen', minutes: 5, start: 8 * 3600 + 15 * 60,
    approach: -24, overlook: -34.5, finish: 'Above Wengen',
    credit: '©swisstopo',
  },
  nyc: {
    title: 'East River', number: '02', region: 'New York City', country: 'United States',
    from: 'Manhattan', to: 'Roosevelt Island', minutes: 3, start: 17 * 3600 + 40 * 60,
    eveningStart: 20 * 3600 + 42 * 60,
    approach: -18, overlook: -19, finish: 'Above the East River',
    credit: 'NYC Open Data',
  },
  rio: {
    title: 'Sugarloaf', number: '03', region: 'Rio de Janeiro', country: 'Brazil',
    from: 'Morro da Urca', to: 'Pão de Açúcar', minutes: 2, start: 16 * 3600 + 34 * 60,
    previewSeconds: 30, finish: 'Above Guanabara Bay',
    credit: 'Copernicus · ESA · IPP/Rio · Google Open Buildings',
  },
} as const
export type Route = keyof typeof routes
export type Station = (typeof routes)[Route]['from' | 'to']
type Phase = 'station' | 'closing' | 'moving' | 'opening' | 'complete'
type Point = [x: number, z: number]

export const quickDuration = 60
const ramp = 12
const doorSeconds = 2.4
const plugTravel = .18
const cabinEdge = -1.52
const platformEdge = -2.32
const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v))
const smooth = (t: number) => t * t * (3 - 2 * t)
const ease = (t: number, start: number, end: number) => smooth(Math.min(1, Math.max(0, (t - start) / (end - start))))

// Passenger-centre bounds along the connected floor. Leave clearance for the
// handrail, door jambs, ticket gates and railings, not just the camera centre.
function width(station: Station, x: number) {
  if (x >= cabinEdge) return 2.48
  if (x > platformEdge) return .56
  if (station !== 'Männlichen') {
    if (x <= -11.5) return station === 'Wengen' ? 4.6 : 3.65
    return x < -6.7 ? 1.15 : 2.6
  }
  if (x <= -26) return 5.3
  if (x <= -11) return 1.55
  return x < -7.4 ? 1.25 : 2.6
}

export class Journey {
  readonly quick: boolean
  readonly blueHour: boolean
  readonly duration: number
  readonly route: Route
  readonly line: (typeof routes)[Route]
  phase: Phase
  origin: Station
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
  private guideView?: 'board' | 'exit' | 'scope' | 'river' | 'bay'
  private telescopeRequested = false

  constructor(mode: Mode, route: Route = 'wengen', blueHour = false) {
    this.route = route
    this.blueHour = route === 'nyc' && blueHour
    this.line = routes[route]
    this.origin = this.line.from
    this.quick = mode === 'quick' || 'previewSeconds' in this.line
    this.duration = 'previewSeconds' in this.line ? this.line.previewSeconds
      : this.quick ? quickDuration : this.line.minutes * 60
    this.phase = this.quick ? 'moving' : 'station'
    if ('previewSeconds' in this.line) {
      this.guideView = 'bay'
      this.x = -.16
      this.z = 1.51
      this.yaw = -3.02
      this.pitch = -.154
    } else if (this.quick) {
      const city = route === 'nyc'
      this.x = city ? -1.36 : .14
      this.z = city ? -1.65 : -1.83
      this.yaw = city ? 1.15 : .37
      this.pitch = city ? -.145 : -.18
    } else {
      this.x = this.line.approach
      this.z = 0
      this.yaw = -Math.PI / 2
      this.pitch = .015
    }
  }

  get destination(): Station {
    return this.origin === this.line.from ? this.line.to : this.line.from
  }

  get doors() {
    if (this.phase === 'station') return 1
    const travel = smooth(Math.max(0, (this.doorTime - .55) / (doorSeconds - .55)))
    if (this.phase === 'opening') return travel
    if (this.phase === 'closing') return 1 - travel
    return 0
  }

  // Plug doors lift off the seals before the leaves slide apart.
  get doorPlug() {
    return smooth(Math.min(1, this.doors / plugTravel))
  }

  get doorSlide() {
    return smooth(Math.max(0, (this.doors - plugTravel) / (1 - plugTravel)))
  }

  private get rampProgress() {
    return this.quick ? 1 : Math.min(this.seconds, this.duration - this.seconds, ramp) / ramp
  }

  get speed() {
    return this.phase === 'moving' ? smooth(this.rampProgress) : 0
  }

  // Signed derivative of the speed ramp, normalized to peak acceleration.
  get pull() {
    if (this.phase !== 'moving') return 0
    const u = this.rampProgress
    const forward = (this.seconds <= this.duration / 2) === (this.origin === this.line.from)
    return (forward ? 1 : -1) * 4 * u * (1 - u)
  }

  get fraction() {
    if (this.quick) {
      const centre = this.route === 'nyc' ? 2 / 3 : .5
      return centre + (this.seconds - this.duration / 2) / (this.line.minutes * 60)
    }
    // Integral of a smooth speed ramp at each terminal. Mirroring about
    // midspan keeps the meeting of the two cabins at precisely half time.
    const t = Math.min(this.seconds, this.duration - this.seconds)
    const u = t / ramp
    const distance = t < ramp ? ramp * u ** 3 * (1 - u / 2) : t - ramp / 2
    const startHalf = this.seconds <= this.duration / 2
    const f = distance / (this.duration - ramp)
    return startHalf === (this.origin === this.line.from) ? f : 1 - f
  }

  get oppositeFraction() {
    // The two independent New York trams meet over the water in the
    // one-minute excerpt; full journeys still dock simultaneously.
    return (this.quick && this.route === 'nyc' ? 4 / 3 : 1) - this.fraction
  }

  get guided() {
    return this.path.length > 0
  }

  get action() {
    if (this.phase !== 'station') return ''
    if (this.guided) return 'Stop walking'
    if (this.usingTelescope) return 'Leave telescope'
    if (this.visit !== 'boarding') {
      if (this.route === 'nyc') return this.origin === 'Manhattan' ? 'Walk to plaza' : 'Walk to terrace'
      return this.origin === 'Wengen' ? 'Walk to village' : 'Walk to lookout'
    }
    return this.x >= cabinEdge ? `Ride to ${this.destination}` : 'Walk to cabin'
  }

  get atLookout() {
    return this.phase === 'station' && this.origin === 'Männlichen' && this.x <= -26
  }

  get canVisitRiver() {
    return this.phase === 'station' && this.origin === 'Roosevelt Island' && this.x <= -11.5 && this.z > -96
  }

  walkToRiver() {
    if (!this.canVisitRiver || this.guided) return
    this.guideView = 'river'
    this.path = [[-19, this.z], [-19, -108]]
  }

  get usingTelescope() {
    return this.telescopeRequested && !this.guided
  }

  walkToTelescope() {
    if (!this.atLookout || this.guided || this.usingTelescope) return
    this.telescopeRequested = true
    this.guideView = 'scope'
    this.path = [[-35.93, -4.3]]
  }

  leaveTelescope() {
    if (this.telescopeRequested) {
      this.telescopeRequested = false
      this.path = []
      this.cancelGuidedView()
    }
  }

  get stationSeconds() {
    const start = this.blueHour ? routes.nyc.eveningStart : this.line.start
    return (start + this.clock) % 86400
  }

  get photoPlace() {
    if (this.atLookout) return 'Männlichen lookout'
    if (this.phase === 'station' && this.origin === 'Roosevelt Island' && this.z < -4.4) return 'East River promenade'
    if (this.phase === 'station' && this.origin === 'Roosevelt Island' && this.x <= -12) return 'Roosevelt Island terrace'
    if (this.phase === 'station' || this.phase === 'closing') return this.origin
    if (this.phase === 'opening') return this.destination
    return `${this.origin} → ${this.destination}`
  }

  cancelGuidedView() {
    this.guideView = undefined
  }

  interact() {
    if (this.phase !== 'station' || !('approach' in this.line)) return
    if (this.telescopeRequested) {
      this.leaveTelescope()
      return
    }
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
    if (this.origin === 'Roosevelt Island' && this.z < -3.65) {
      this.path = [[-19, this.z], [-19, 0]]
    }
    if (this.visit === 'boarding') {
      this.path.push([.08, 0], [.08, this.route === 'nyc' ? -2.23 : -1.79])
    } else {
      this.path.push([this.origin === this.line.from ? this.line.approach : this.line.overlook, 0])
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
      this.leaveTelescope()
      this.cancelGuidedView()
      this.path = []
    }
    // Follow the descending car past the side window, then look back at Rio.
    // The first look, step or camera action gives the passenger full control.
    if (this.guideView === 'bay' && !paused) {
      if (reducedMotion) this.cancelGuidedView()
      else {
        const approach = ease(this.seconds, 1, 5.5)
        const turn = ease(this.seconds, 6.5, 22)
        const side = ease(this.seconds, 6, 13)
        const back = ease(this.seconds, 15, 25)
        const bay = ease(this.seconds, 23, 29)
        this.x = -.16 + .34 * approach + 1.22 * side - 1.58 * back
        this.z = 1.51 + .77 * approach - .61 * side - 3.96 * back
        this.yaw = -3.02 - .10 * approach + 2.81 * turn - .21 * bay
        this.pitch = -.154 + .203 * ease(this.seconds, 0, 7) - .112 * ease(this.seconds, 11, 15.8)
          - .261 * ease(this.seconds, 15, 19.5) + .175 * ease(this.seconds, 20, 26)
        if (bay === 1) this.cancelGuidedView()
      }
    }
    // A guided passenger first sees the doors close, then the floor fall away.
    // Any manual look, walk or camera use cancels the turn for this departure.
    if (this.guideView === 'board' && this.phase === 'moving' && !paused && !reducedMotion) {
      const t = smooth(Math.min(1, this.seconds / 10))
      const departure = this.route === 'nyc' ? .36 : -.21
      const yaw = 2.21 * (1 - t) + departure * t
      this.yaw += limit(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), dt * 1.6)
      this.pitch = -.05 - (this.route === 'nyc' ? .035 : .155) * t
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
          const facePath = this.guideView === 'board' || this.guideView === 'river' ||
            (this.guideView === 'scope' && distance > .9)
          let facing = facePath ? Math.atan2(-dx, -dz) : Math.PI / 2
          if (this.guideView === 'river' && this.path.length === 1) facing = .12
          if (this.origin === 'Roosevelt Island' && this.guideView === 'exit') {
            facing -= smooth(Math.min(1, Math.max(0, (-this.x - 12) / 6))) * 1.04
          }
          const turn = (atWindow && !reducedMotion ? 2.21 : facing) - this.yaw
          const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
          this.yaw += limit(angle * (1 - Math.exp(-dt * 4)), dt * 1.65)
          this.pitch += ((atWindow ? -.05 : -.025) - this.pitch) * (1 - Math.exp(-dt * 3))
        }
      }
      if (step === distance) {
        this.path.shift()
        if (!this.guided && (this.guideView === 'exit' || this.guideView === 'river' ||
          (reducedMotion && this.guideView === 'board'))) {
          this.cancelGuidedView()
        }
      }
    } else if (manual) {
      const step = dt * (this.x < -3 ? 1.85 : 1.36) / manual
      const dx = (sideways * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) * step
      const dz = (-forward * Math.cos(this.yaw) - sideways * Math.sin(this.yaw)) * step
      if (docked && this.origin === 'Roosevelt Island' && (this.z < -3.65 || this.z + dz < -3.65)) {
        // Walk along the continuous terrace opening, narrow pier and
        // expanded end platform without sliding through the handrails.
        const z = Math.max(-110.4, this.z + dz)
        const edge = this.z <= -96.5 ? 6.1 : this.z < -3.65 ? 1.55 : 0
        if (edge) this.x = -19 + limit(this.x + 19 + dx, edge)
        else this.x = Math.max(-21, Math.min(-11.5, this.x + dx))
        if (z <= -96.5 || z >= -3.65 || Math.abs(this.x + 19) <= 1.55) this.z = z
      } else {
        const min = !docked ? cabinEdge : this.route === 'nyc' ? -21 : this.origin === 'Wengen' ? -27 : -36
        const x = Math.max(min, Math.min(1.52, this.x + dx))
        if (Math.abs(this.z) <= width(this.origin, x)) this.x = x
        this.z = limit(this.z + dz, width(this.origin, this.x))
      }
    }
    const distance = Math.hypot(this.x - startX, this.z - startZ)
    this.walking = distance > .0001
    this.distanceWalked += distance
    if (!docked) return
    if (this.visit === 'arrived' && this.x <= platformEdge) {
      if (this.origin === this.line.from) this.laps++
      this.visit = 'exploring'
    }
    if (this.visit === 'exploring' && (this.x >= cabinEdge || this.x <= (this.origin === 'Männlichen' ? -26 : -12))) {
      this.visit = 'boarding'
    }
  }
}
