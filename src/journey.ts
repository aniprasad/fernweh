import { supports } from './lift.ts'
import { moveOnDeck, summitRise, urcaDeck } from './rioWalk.ts'
import { quickDuration, routes, type Route } from './routes.ts'

export { quickDuration, routes, type Route }
export type Mode = 'quick' | 'round'
export type Station = (typeof routes)[Route]['from' | 'to'] | typeof routes.rio.via
type Phase = 'station' | 'closing' | 'moving' | 'opening' | 'complete'
type Point = [x: number, z: number]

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
  if (station === routes.tromso.to && x <= -11.5) return 4.65
  if (station === routes.rio.to && x <= -36) return 4
  if (station === routes.rio.via || station === routes.rio.to) return x < -6.7 ? 1.15 : 2.6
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
  readonly sunset: boolean
  readonly aurora: boolean
  readonly duration: number
  readonly route: Route
  readonly supports: readonly number[]
  readonly line: (typeof routes)[Route]
  phase: Phase
  origin: Station
  upperLine: boolean
  seconds = 0
  clock = 0
  x: number
  z: number
  yaw: number
  pitch: number
  distanceWalked = 0
  walking = false
  laps = 0
  private visitedSummit = false
  private doorTime = 0
  private visit: 'boarding' | 'arrived' | 'exploring' = 'boarding'
  private path: Point[] = []
  private guideView?: 'board' | 'exit' | 'scope' | 'river' | 'transfer' | 'summit' | 'pass' | 'terrace'
  private telescopeRequested = false

  constructor(mode: Mode, route: Route = 'wengen', evening = false) {
    this.route = route
    this.supports = supports[route]
    this.blueHour = route === 'nyc' && evening
    this.sunset = route === 'rio' && evening
    this.aurora = route === 'tromso' && evening
    this.line = routes[route]
    this.quick = mode === 'quick'
    this.upperLine = this.quick && route === 'rio'
    this.origin = this.upperLine ? routes.rio.via : this.line.from
    this.duration = this.upperLine ? routes.rio.previewSeconds : this.quick ? quickDuration : this.line.minutes * 60
    this.phase = this.quick ? 'moving' : 'station'
    if (this.quick) this.guideView = 'pass'
    if (this.upperLine) {
      this.x = -.16
      this.z = 1.51
      this.yaw = -3.02
      this.pitch = -.154
    } else if (this.quick && route === 'tromso') {
      this.x = .13
      this.z = -2.31
      this.yaw = .38
      this.pitch = this.aurora ? -.046 : -.15
    } else if (this.quick && route === 'nyc') {
      this.x = .08
      this.z = 2.23
      this.yaw = 3.34
      this.pitch = -.17
    } else if (this.quick) {
      this.x = .14
      this.z = -1.83
      this.yaw = .37
      this.pitch = -.18
    } else {
      this.x = this.line.approach
      this.z = 0
      this.yaw = -Math.PI / 2
      this.pitch = .015
    }
  }

  get destination(): Station {
    if (this.route === 'rio') {
      if (this.origin !== routes.rio.via) return routes.rio.via
      return this.upperLine ? this.line.to : this.line.from
    }
    return this.origin === this.line.from ? this.line.to : this.line.from
  }

  private get ascending() {
    return this.origin === (this.upperLine ? routes.rio.via : this.line.from)
  }

  private get deck() {
    if (this.phase !== 'station' || this.origin !== routes.rio.via) return
    const point = urcaDeck.from(this.upperLine).toDeck(this.x, this.z)
    if (point[0] <= urcaDeck.edge + 1e-6) return point
  }

  get floorOffset() {
    if (this.phase !== 'station') return 0
    if (this.origin === routes.rio.to) return summitRise(this.x)
    const deck = this.deck
    return deck ? urcaDeck.height(deck[1]) - urcaDeck.height(urcaDeck.from(this.upperLine).offset) : 0
  }

  // Keep the eye and gaze fixed in world space when changing which parked
  // cabin owns the camera. Rebase outside the walking-distance calculation.
  private changeLine(upper: boolean) {
    if (upper === this.upperLine) return
    const before = urcaDeck.from(this.upperLine)
    const after = urcaDeck.from(upper)
    const [x, z] = after.toCar(...before.toDeck(this.x, this.z))
    this.x = x
    this.z = z
    this.yaw += after.angle - before.angle
    this.upperLine = upper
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
    const forward = (this.seconds <= this.duration / 2) === this.ascending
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
    return startHalf === this.ascending ? f : 1 - f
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
    if (this.deck) {
      const upper = this.visit === 'boarding' ? this.upperLine : !this.upperLine
      return upper ? 'Walk to upper cabin' : 'Walk to lower cabin'
    }
    if (this.visit !== 'boarding') {
      if (this.origin === routes.rio.via) return 'Walk to Urca terrace'
      if (this.origin === routes.rio.from) return 'Walk to entrance'
      if (this.route === 'tromso') return this.origin === this.line.from ? 'Walk to entrance' : 'Walk to terrace'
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

  // The short evening excerpt joins the upper car about five minutes
  // after leaving Praia Vermelha. Never reset the light at a transfer.
  get sunsetSeconds() {
    return this.sunset ? this.clock + (this.quick ? 320 : 0) : 0
  }

  get polarSeconds() {
    return this.clock + (this.quick ? (routes.tromso.minutes * 60 - quickDuration) / 2 : 0)
  }

  get evening() {
    return this.blueHour || this.sunset || this.aurora
  }

  get stationSeconds() {
    if (this.sunset) return (routes.rio.eveningStart + this.sunsetSeconds) % 86400
    if (this.route === 'tromso') {
      const start = this.aurora ? routes.tromso.eveningStart : routes.tromso.start
      return (start + this.polarSeconds) % 86400
    }
    const start = this.blueHour ? routes.nyc.eveningStart : this.line.start
    return (start + this.clock) % 86400
  }

  get photoPlace() {
    if (this.atLookout) return 'Männlichen lookout'
    if (this.phase === 'station' && this.origin === routes.tromso.to && this.x <= -11.5) return 'Storsteinen · Tromsø'
    if (this.phase === 'station' && this.origin === routes.rio.to && this.x <= -36) return 'Pão de Açúcar · Mirante'
    const deck = this.deck
    if (deck && deck[0] < urcaDeck.outside) return 'Morro da Urca · Mirante'
    if (deck && deck[1] >= 16 && deck[1] < 55) return 'Praça dos Bondes · Urca'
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
    if (this.phase !== 'station') return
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
    const deck = this.deck
    if (deck) {
      if (this.visit !== 'boarding') this.changeLine(!this.upperLine)
      this.visit = 'boarding'
      const frame = urcaDeck.from(this.upperLine)
      this.path = [frame.toCar(0, deck[1]), frame.toCar(0, frame.offset)]
    } else if (this.origin === routes.rio.via && this.visit !== 'boarding') {
      const frame = urcaDeck.from(this.upperLine)
      this.guideView = 'transfer'
      this.path = [[this.x, 0], frame.toCar(0, frame.offset), frame.toCar(0, urcaDeck.lookout),
        frame.toCar(urcaDeck.extension + .03, urcaDeck.lookout)]
      return
    } else if (this.origin === routes.rio.to && this.visit !== 'boarding') {
      this.guideView = 'summit'
      this.path = [[this.x, 0], [this.line.overlook, 0], [this.line.overlook, -17.53]]
      return
    } else if (this.origin === routes.tromso.to && this.visit !== 'boarding') {
      this.guideView = 'terrace'
      this.path = [[this.x, 0], [this.line.overlook, 0], [this.line.overlook, -7.3]]
      return
    } else if (this.origin === 'Roosevelt Island' && this.z < -3.65) {
      this.path = [[-19, this.z], [-19, 0]]
    } else {
      this.path = [[this.x, 0]]
    }
    // Reach the aisle before traversing the narrow parts of either station.
    this.guideView = this.visit === 'boarding' ? 'board' : 'exit'
    if (this.visit === 'boarding') {
      const front = this.upperLine && this.ascending
      const x = front ? -.16 : .08
      this.path.push([x, 0], [x, front ? 1.51 : this.route === 'wengen' ? -1.79 : -2.23])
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
          this.cancelGuidedView()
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
    let hall: boolean | undefined
    if (manual) {
      this.leaveTelescope()
      this.cancelGuidedView()
      this.path = []
    }
    // A guided passenger first sees the doors close, then the floor fall away.
    // Any manual look, walk or camera use cancels the turn for this departure.
    if (this.phase === 'moving' && !paused && (this.guideView === 'pass' || this.guideView === 'board')) {
      if (reducedMotion) this.cancelGuidedView()
      else if (this.route === 'nyc') this.riverView()
      else if (this.route === 'wengen') this.valleyView()
      else if (this.route === 'tromso') this.fjordView(this.seconds - this.duration / 2)
      else if (this.quick) this.bayView(this.seconds)
      else this.rioView()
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
            this.guideView === 'transfer' || this.guideView === 'summit' || this.guideView === 'terrace' ||
            (this.guideView === 'scope' && distance > .9)
          let facing = facePath ? Math.atan2(-dx, -dz) : Math.PI / 2
          let pitch = atWindow ? -.05 : -.025
          if (this.path.length === 1 && !reducedMotion) {
            if (this.guideView === 'transfer') {
              facing += .46 * ease(distance, 7, .8)
              pitch -= .135 * ease(distance, 7, .8)
            }
            if (this.guideView === 'summit') pitch -= .15 * ease(distance, 10, .8)
            if (this.guideView === 'terrace') {
              const overlook = ease(distance, 6, .7)
              pitch -= (this.aurora ? .028 : .16) * overlook
              facing += .17 * overlook
            }
          }
          if (!reducedMotion && this.origin === routes.rio.via) {
            const deck = this.deck
            if (deck && !this.upperLine) {
              const glance = ease(deck[1], 22, 32) * ease(deck[1], 48, 36)
              facing += (this.guideView === 'transfer' ? 1 : -1) * 1.32 * glance
            } else if (deck) {
              const ocean = ease(deck[1], 89, 101) * ease(deck[1], 123, 110)
              facing += (this.guideView === 'transfer' ? 1 : -1) * .79 * ocean
              pitch -= .145 * ocean
            }
          }
          if (this.guideView === 'river' && this.path.length === 1) facing = .12
          if (this.origin === 'Roosevelt Island' && this.guideView === 'exit') {
            facing -= smooth(Math.min(1, Math.max(0, (-this.x - 12) / 6))) * 1.04
          }
          const doors = this.upperLine && this.ascending ? .84 : 2.21
          const turn = (atWindow && !reducedMotion ? doors : facing) - this.yaw
          const angle = Math.atan2(Math.sin(turn), Math.cos(turn))
          this.yaw += limit(angle * (1 - Math.exp(-dt * 4)), dt * 1.65)
          this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 3))
        }
      }
      if (step === distance) {
        this.path.shift()
        if (!this.guided && (this.guideView !== 'board' || reducedMotion)) {
          this.cancelGuidedView()
        }
      }
    } else if (manual) {
      const step = dt * (this.x < -3 ? 1.85 : 1.36) / manual
      const dx = (sideways * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) * step
      const dz = (-forward * Math.cos(this.yaw) - sideways * Math.sin(this.yaw)) * step
      const deck = this.deck
      if (deck) {
        const next = moveOnDeck(this.upperLine, deck, this.x + dx, this.z + dz)
        this.x = next.x
        this.z = next.z
        hall = next.hall
      } else if (docked && this.origin === 'Roosevelt Island' && (this.z < -3.65 || this.z + dz < -3.65)) {
        // Walk along the continuous terrace opening, narrow pier and
        // expanded end platform without sliding through the handrails.
        const z = Math.max(-110.4, this.z + dz)
        const edge = this.z <= -96.5 ? 6.1 : this.z < -3.65 ? 1.55 : 0
        if (edge) this.x = -19 + limit(this.x + 19 + dx, edge)
        else this.x = Math.max(-21, Math.min(-11.5, this.x + dx))
        if (z <= -96.5 || z >= -3.65 || Math.abs(this.x + 19) <= 1.55) this.z = z
      } else {
        const min = !docked ? cabinEdge : this.origin === routes.rio.to ? -43 : this.origin === routes.rio.from ? -22
          : this.origin === routes.tromso.to ? -24.5 : this.origin === routes.tromso.from ? -20.5
          : this.route === 'nyc' ? -21 : this.origin === 'Wengen' ? -27 : -36
        const x = Math.max(min, Math.min(1.52, this.x + dx))
        const onSummit = this.origin === routes.rio.to
        const terrace = this.origin === routes.tromso.to
        if ((onSummit && x <= -36) || (terrace && x <= -11.5) || Math.abs(this.z) <= width(this.origin, x)) this.x = x
        const high = width(this.origin, this.x)
        const low = onSummit && this.x <= -36 ? -17.55
          : terrace && this.x <= -11.5 ? -7.55 : -high
        this.z = Math.max(low, Math.min(high, this.z + dz))
      }
    }
    const distance = Math.hypot(this.x - startX, this.z - startZ)
    this.walking = distance > .0001
    this.distanceWalked += distance
    if (!docked) return
    if (hall !== undefined) {
      this.changeLine(hall)
      this.visit = 'boarding'
    }
    if (this.visit === 'arrived' && this.x <= platformEdge) {
      if (this.origin === routes.rio.to) this.visitedSummit = true
      if (this.origin === this.line.from && (this.route !== 'rio' || this.visitedSummit)) {
        this.laps++
        this.visitedSummit = false
      }
      this.visit = 'exploring'
    }
    const outside = this.origin === 'Männlichen' ? -26 : this.origin === routes.rio.to ? -36
      : this.origin === routes.tromso.to ? -11.5 : -12
    if (this.visit === 'exploring' && (this.x >= cabinEdge || (this.origin !== routes.rio.via && this.x <= outside))) {
      this.visit = 'boarding'
    }
  }

  // The second car approaches uphill of the passenger, then drops out of
  // sight below the side window. On the way down it rises from the town.
  private passingWindow(pass: number) {
    const swiss = this.route === 'wengen'
    // The Swiss preview rides the opposite line to the walk-in journey.
    const side = swiss && this.quick ? -1 : 1
    const t = this.ascending ? pass : -pass
    const window = ease(t, -11, -3.9) * ease(t, 7.7, swiss ? 3.4 : 2.43)
    const turn = ease(pass, -15, -2.4) * ease(pass, 13, 2.4)
    // Lean past the door stile as the other car sweeps through the pane.
    const lean = (swiss ? .56 : .364) * Math.tanh(.78 * t)
    const follow = swiss ? -1.66 + 1.12 * Math.tanh(.89 * (t-.1)) : -1.69 + .84 * Math.tanh(1.01 * (t-.13))
    const down = swiss ? -.06 - .49 * Math.tanh(t*1.12) : -.042 - .38 * Math.tanh(t*1.08)
    this.x += (side*1.5 - this.x) * window
    this.z += (-1.79 + lean - this.z) * window
    this.yaw += (side*follow - this.yaw) * turn
    this.pitch += (down - this.pitch) * turn
  }

  private valleyView() {
    const outside = ease(this.seconds, 0, 10) * ease(this.duration - this.seconds, 0, 10)
    const climb = this.ascending ? this.seconds : this.duration - this.seconds
    const roofs = ease(climb, 10, 30) * ease(climb, 85, 40)
    const valley = ease(climb, 25, 95)
    const ridge = ease(climb, 213, 278)
    this.x = this.quick ? .14 : .08
    this.z = this.quick ? -1.83 : -1.79
    this.yaw = this.quick ? .37 : 2.21 + outside * (-2.42 + .64 * valley - .31 * ridge)
    this.pitch = this.quick ? -.18 : -.05 + outside * (-.155 - .135 * roofs + .07 * valley - .12 * ridge)
    this.passingWindow(this.seconds - this.duration / 2)
  }

  private fjordView(pass: number) {
    const leave = this.quick ? 1 : ease(this.seconds, 0, 12)
    const roofs = this.quick ? 0 : ease(this.seconds, 9, 26) * ease(this.seconds, 82, 38)
    this.x = .08 + .05 * leave
    this.z = -2.23 - .08 * leave
    this.yaw = 2.21 - 1.83 * leave - .41 * roofs - .265 * ease(pass, 12, 27)
    this.pitch = -.05 + (this.aurora ? .004 : -.10) * leave - (this.ascending ? .185 : .068) * roofs
    this.passingWindow(pass)
    if (pass >= 27) this.cancelGuidedView()
  }

  private riverView() {
    // The preview meets the tram over water on the bridge side. The
    // walk-in car passes on the opposite side, just before the river tower.
    const t = (this.ascending ? 1 : -1) * (this.seconds - this.duration / 2)
    const side = this.quick ? -1 : 1
    const window = ease(t, -7, -2.6) * ease(t, 8, 2.5)
    const follow = ease(t, -10, -2.5) * ease(t, 10, 2.5)
    const river = this.quick ? ease(t, 10, 23) : ease(t, 13, 32) * ease(t, 66, 44)
    const outside = this.quick ? 1 : ease(Math.min(this.seconds, this.duration - this.seconds), 0, 10)
    const street = this.quick ? 0 : ease(t, -86, -71) * ease(t, -38, -63)
    const front = this.quick ? 1 - ease(t, 2, 12) : 0
    this.x = .08 + 1.33 * river + (side * 1.5 - .08) * window
    this.z = -2.23 + 4.46 * front + .56 * river + (side * .44 + .56 * Math.tanh(.78*t)) * window
    // Hand off from the front to the rear pane while the guide is looking
    // sideways. Blending both end views during the walk would turn us back.
    const yaw = this.quick ? (t < 0 ? 3.34 : .13 - 1.62 * river) : .36 - .35 * street - 1.82 * river
    const pitch = -.11 - .06 * front - .21 * street - .08 * river
    // The cars close at about 11 m/s across a 9.3 m sightline. Account
    // for the rider standing 1.8 m ahead of or behind the car's centre.
    const track = -Math.PI / 2 + Math.atan(1.14 * (t - side * .16))
    const level = -.024 - side * .145 * Math.tanh(t)
    this.yaw = 2.21 + outside * (yaw - 2.21) + follow * (side * track - yaw)
    this.pitch = -.05 + outside * (pitch + .05) + follow * (level - pitch)
  }

  // Use the same 30-second window-to-window walk on the full upper crossing.
  private bayView(t: number) {
    const approach = ease(t, 1, 5.5)
    const turn = ease(t, 6.5, 22)
    const side = ease(t, 6, 13)
    const back = ease(t, 15, 25)
    const bay = ease(t, 23, 29)
    this.x = -.16 + .34 * approach + 1.22 * side - 1.58 * back
    this.z = 1.51 + .77 * approach - .61 * side - 3.96 * back
    this.yaw = -3.02 - .10 * approach + 2.81 * turn - .21 * bay
    this.pitch = -.154 + .203 * ease(t, 0, 7) - .112 * ease(t, 11, 15.8)
      - .261 * ease(t, 15, 19.5) + .175 * ease(t, 20, 26)
    if (bay === 1) this.cancelGuidedView()
  }

  private rioView() {
    const t = this.seconds
    const leave = ease(t, 0, 11)
    const pass = t - this.duration / 2
    const dock = ease(this.duration - t, this.ascending ? 14 : 9, 1)
    if (this.ascending && this.upperLine) {
      if (pass >= -15) return this.bayView(pass + 15)
      this.yaw = .84 + (2 * Math.PI - 3.02 - .84) * leave
      this.pitch = -.05 + .08 * leave - .184 * ease(pass, -32, -15)
      return
    }
    if (this.ascending) {
      const beach = ease(t, 2, 9)
      const hill = ease(pass, -24, -8)
      const meet = ease(pass, -8, 1) - ease(pass, 2, 15)
      this.x = .08 - 1.42 * (beach - hill) + 1.28 * meet
      this.z = -2.23 + .56 * beach + 3.83 * hill - .64 * meet - .85 * dock
      this.yaw = 2.21 + .19 * leave - .64 * ease(t,12,33) + 1.29 * hill + 1.71 * meet - 2.11 * dock
      this.pitch = -.05 - .21 * leave + .61 * hill - .40 * meet - .38 * ease(pass, 44, 59)
    } else {
      const meet = ease(pass, -10, .6) - ease(pass, 2, 14)
      this.yaw = 2.21 - 2.09 * leave - 1.75 * meet + 2.09 * dock
      this.pitch = -.05 - .23 * leave + .22 * meet + .22 * ease(pass, 46, 59)
      this.x = .08 + 1.32 * meet
      this.z = -2.23 + .72 * meet + .87 * dock
    }
  }
}
