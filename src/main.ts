import { RideAudio } from './audio'
import type { Mode } from './journey'
import type { createRenderer, Ride } from './ride'
import { drawPostcard, postmark, type Print } from './postcard'
import { departureUrl, destinations, quickDuration, readDeparture, routes, type Route } from './routes'
import fontLicense from '@fontsource-variable/inter/LICENSE?url&inline'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!
const canvas = get<HTMLCanvasElement>('scene')
const cover = get<HTMLImageElement>('cover')
const departures = get('departures')
const progress = document.querySelector('progress')!
const body = document.body
const audio = new RideAudio()
const keys = new Set<string>()
const prints: (Print & { frame: HTMLButtonElement })[] = []
const controls = get<HTMLDialogElement>('controls')
const photos = get<HTMLDialogElement>('photos')
const filmstrip = get('filmstrip')
const print = get<HTMLCanvasElement>('print')
const postcard = get<HTMLButtonElement>('postcard')
const photoNote = get('photo-note')
const saveHint = photoNote.textContent
const timeLabel = get('time')
const place = get('place')
const altitudeLabel = get('altitude')
const elapsed = get('elapsed')
const timeline = document.querySelector<HTMLElement>('.timeline')!
const hint = get('hint')
const action = get<HTMLButtonElement>('action')
const actionName = action.querySelector('span')!
const telescope = get<HTMLButtonElement>('telescope')
const riverWalk = get<HTMLButtonElement>('river-walk')
const summit = get('summit-pin')
const resolution = get<HTMLButtonElement>('resolution')
const playback = get('playback')
const home = get<HTMLButtonElement>('home')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
let renderer: ReturnType<typeof createRenderer>
let ride: Ride
let loadedRoute: Route | undefined
let destination: Route
let lastTime = 0
let animation = 0
let paused = false
let camera = false
let printQuality = false
let muted = false
let selected = 0
let messageTimer = 0
let viewChanged = false
const evenings = { wengen: false, nyc: false, rio: false, tromso: false }

function riding() {
  return body.dataset.state === 'riding'
}

function notice(text: string) {
  get('notice').textContent = text
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => { get('notice').textContent = '' }, 2800)
}

function failure(error: unknown) {
  console.error(error)
  cancelAnimationFrame(animation)
  loadedRoute = undefined
  camera = false
  keys.clear()
  body.dataset.state = 'loading'
  body.className = ''
  home.hidden = true
  get('notice').textContent = ''
  if (ride) audio.update(ride.trip, false, 0)
  get('load-message').textContent = 'The ride could not load. Check your connection and WebGL 2 support, then try again.'
  progress.hidden = true
  get('recovery').hidden = false
  get('retry').focus()
}

function icon(id: string, symbol: string, label: string, shortcut: string) {
  const button = get(id)
  button.querySelector('use')!.setAttribute('href', `#${symbol}`)
  button.setAttribute('aria-label', label)
  button.title = `${label} (${shortcut})`
}

function sound(on: boolean, unlock = riding()) {
  muted = !on
  icon('audio', muted ? 'mute' : 'sound', muted ? 'Enable sound' : 'Mute sound', 'M')
  audio.setMuted(muted)
  if (on && unlock) {
    audio.start().catch(error => {
      console.error(error)
      sound(false)
      notice('Audio unavailable. You can still ride without sound.')
    })
  }
}

function togglePause(value = !paused) {
  paused = value
  ride.setMotion(!paused, camera)
  viewChanged = true
  lastTime = performance.now()
  for (const id of ['toggle', 'freeze']) {
    icon(id, paused ? 'play' : 'pause', paused ? 'Resume ride' : 'Pause ride', 'P')
  }
  if (paused) audio.update(ride.trip, false, 0)
}

function zoom(value: number) {
  ride.zoom = Math.round(value * 10) / 10
  viewChanged = true
  get('zoom').textContent = `${ride.zoom.toFixed(1)}×`
  get<HTMLButtonElement>('minus').disabled = ride.zoom === 1
  get<HTMLButtonElement>('plus').disabled = ride.zoom === 3
}

function showResolution() {
  const { width, height } = ride.photoSize(printQuality)
  resolution.setAttribute('aria-pressed', String(printQuality))
  resolution.querySelector('span')!.textContent = printQuality ? 'Print' : 'Screen'
  resolution.querySelector('span:last-child')!.textContent = `${width} × ${height}`
}

function toggleResolution() {
  printQuality = !printQuality
  showResolution()
}

function showPeak() {
  const marker = ride.peakMarker
  summit.hidden = !marker
  if (!marker) return
  const name = summit.querySelector('strong')!
  if (name.textContent !== marker.peak.name) {
    name.textContent = marker.peak.name
    summit.querySelector('span')!.textContent = marker.peak.detail
  }
  summit.style.left = `${marker.left}%`
  summit.style.top = `${marker.top}%`
}

function findPeak(direction: number) {
  ride.nextPeak(direction)
  viewChanged = true
}

function viewfinder(enabled: boolean) {
  camera = enabled
  ride.setMotion(riding() && !paused, camera)
  const scope = enabled && ride.trip.usingTelescope
  if (!scope) ride.trip.leaveTelescope()
  if (enabled && !scope) ride.trip.cancelGuidedView()
  body.classList.remove('immersive')
  body.classList.toggle('photograph', camera)
  body.classList.toggle('scoping', scope)
  icon('camera-off', 'close', scope ? 'Leave telescope' : 'Close camera', 'Esc')
  if (scope) get('notice').textContent = ''
  if (enabled) showResolution()
  summit.hidden = true
  zoom(1)
}

function visitTelescope() {
  if (ride.trip.usingTelescope) viewfinder(false)
  else if (!camera && !paused && ride.trip.atLookout) {
    ride.trip.walkToTelescope()
    if (ride.trip.guided) body.classList.remove('immersive')
  }
}

function visitWaterfront() {
  if (paused || camera || !ride.trip.canVisitRiver) return
  ride.trip.walkToRiver()
  body.classList.remove('immersive')
}

async function showPrint(index: number) {
  const browsing = filmstrip.contains(document.activeElement)
  const previous = prints[selected].frame
  previous.removeAttribute('aria-current')
  previous.tabIndex = -1
  selected = (index + prints.length) % prints.length
  const photo = prints[selected]
  photos.dataset.route = photo.route
  get('photo-title').textContent = routes[photo.route].title
  const { frame } = photo
  frame.tabIndex = 0
  frame.setAttribute('aria-current', 'true')
  if (browsing) frame.focus({ preventScroll: true })
  frame.scrollIntoView({ block: 'nearest', inline: 'center' })
  get('caption').textContent = `Photo ${selected + 1}: ${photo.place} · ${photo.elevation} · ${photo.time}`
  const download = get<HTMLAnchorElement>('download')
  download.href = photo.url
  download.download = `Fernweh - ${routes[photo.route].title} ${selected + 1}.png`
  get('count').textContent = `${selected + 1} / ${prints.length}`
  get<HTMLButtonElement>('previous').disabled = get<HTMLButtonElement>('next').disabled = prints.length < 2
  postcard.disabled = true
  photoNote.textContent = saveHint
  const image = new Image()
  image.src = photo.url
  try {
    await Promise.all([image.decode(), document.fonts.ready])
    if (photo !== prints[selected]) return
    drawPostcard(print, image, photo)
    print.hidden = false
    postcard.disabled = false
  } catch (error) {
    if (photo !== prints[selected]) return
    console.error(error)
    print.hidden = true
    photoNote.textContent = 'Preview unavailable. You can still save the original photo.'
  }
}

function savePostcard() {
  const number = selected + 1
  const title = routes[prints[selected].route].title
  print.toBlob(blob => {
    if (!blob) {
      photoNote.textContent = 'Could not save the postcard. Try saving the photo instead.'
      return
    }
    const save = document.createElement('a')
    save.download = `Fernweh - ${title} postcard ${number}.png`
    save.href = URL.createObjectURL(blob)
    save.click()
    window.setTimeout(() => URL.revokeObjectURL(save.href), 10000)
  }, 'image/png')
}

async function snap() {
  const shutter = get<HTMLButtonElement>('shutter')
  if (shutter.disabled) return
  shutter.disabled = true
  const large = printQuality
  try {
    const picture = ride.takePhoto(large)
    const trip = ride.trip
    const target = ride.peakMarker?.peak
    const place = target ? `${target.name} from ${trip.origin}` : trip.photoPlace
    const elevation = `${ride.altitude.toLocaleString('en-US')} m`
    const time = new Date(trip.stationSeconds * 1000).toISOString().slice(11, 19)
    audio.shutter()
    if (!reducedMotion.matches) canvas.animate([{ opacity: .12 }, { opacity: 1 }], { duration: 210 })
    const { file, thumbnail } = await picture
    const index = prints.length
    const frame = document.createElement('button')
    frame.tabIndex = -1
    frame.title = `${index + 1}. ${place} · ${time}`
    frame.setAttribute('aria-label', frame.title)
    frame.onclick = () => showPrint(index)
    const preview = new Image()
    preview.src = thumbnail
    preview.alt = ''
    frame.append(preview)
    prints.push({ url: URL.createObjectURL(file), route: trip.route, place, elevation, time, frame })
    filmstrip.append(frame)
    filmstrip.hidden = prints.length < 2
    const album = get('album')
    album.querySelector('img')!.src = thumbnail
    album.querySelector('span')!.textContent = String(prints.length)
    album.hidden = false
    if (photos.open) void showPrint(index)
    if (prints.length === 1) notice('Open the thumbnail to save your photo.')
  } catch (error) {
    console.error(error)
    notice(large ? 'Print capture failed. Switch to Screen and try again.' : 'Photo capture failed. Please try again.')
  } finally {
    shutter.disabled = false
  }
}

function leave(state: 'finished' | 'ready') {
  cancelAnimationFrame(animation)
  keys.clear()
  body.dataset.state = state
  viewfinder(false)
  home.hidden = true
  get('notice').textContent = ''
  audio.update(ride.trip, false, 0)
  if (state === 'finished') ride.draw()
  else get(destination).focus({ preventScroll: true })
}

function updateDisplay() {
  const { trip } = ride
  const station = trip.phase === 'station'
  const here = station ? trip.origin : trip.phase === 'opening' ? trip.destination : `To ${trip.destination}`
  const label = trip.quick ? trip.line.title : here
  if (place.textContent !== label) place.textContent = label
  const altitude = `${ride.altitude.toLocaleString('en-US')} m`
  if (altitudeLabel.textContent !== altitude) altitudeLabel.textContent = altitude
  action.hidden = !station
  playback.hidden = station
  telescope.hidden = !trip.atLookout || trip.guided || paused
  riverWalk.hidden = !trip.canVisitRiver || trip.guided || paused
  if (trip.usingTelescope) showPeak()
  if (station) {
    const text = paused ? 'Resume' : trip.action
    if (actionName.textContent !== text) actionName.textContent = text
    action.classList.toggle('primary', paused || (!trip.guided && !trip.atLookout))
  } else {
    const remaining = Math.ceil(trip.duration - trip.seconds)
    const clock = trip.phase === 'opening' ? 'Doors opening' : trip.phase === 'closing' ? 'Doors closing'
      : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
    if (timeLabel.textContent !== clock) timeLabel.textContent = clock
    elapsed.style.transform = `scaleX(${trip.seconds / trip.duration})`
    timeline.hidden = trip.phase !== 'moving'
  }
  hint.style.opacity = trip.clock < 7 && !paused && !trip.guided ? '1' : '0'
}

function frame(now: number) {
  if (!riding()) return
  const dt = Math.max(0, (now - lastTime) / 1000)
  lastTime = now
  const { trip } = ride
  const moving = !paused || viewChanged || keys.size > 0 || trip.walking
  if (moving && !controls.open && !photos.open && !document.hidden) {
    const phase = trip.phase
    if (!paused) trip.advance(dt)
    if (trip.phase === 'complete') {
      leave('finished')
      return
    }
    const laps = trip.laps
    const inScope = trip.usingTelescope
    ride.move(dt, keys, paused)
    if (trip.usingTelescope !== inScope) viewfinder(trip.usingTelescope)
    ride.draw()
    viewChanged = false
    audio.update(trip, !paused, ride.pan, ride.ferrySound)
    updateDisplay()
    if (!camera && !body.classList.contains('immersive')) {
      if (trip.laps > laps) notice(`Round trip complete. Welcome back to ${trip.line.from}.`)
      else if (phase !== 'station' && trip.phase === 'station') notice(`${trip.origin} · Doors open`)
    }
  }
  animation = requestAnimationFrame(frame)
}

async function start(mode: Mode) {
  if (body.dataset.state !== 'ready' && body.dataset.state !== 'finished') return
  body.dataset.state = 'loading'
  const line = routes[destination]
  const message = get('load-message')
  message.textContent = `Preparing ${line.title}`
  progress.hidden = false
  progress.value = 0
  get('recovery').hidden = true
  get('retry').onclick = () => {
    body.dataset.state = 'ready'
    void start(mode)
  }
  // Unlock sound in the click handler, before downloading the scene.
  sound(!muted, true)
  try {
    if (loadedRoute !== destination) {
      const { createRenderer, Ride } = await import('./ride')
      renderer ??= createRenderer(canvas)
      ride?.releaseGraphics()
      const next = new Ride(renderer, destination)
      ride = next
      await next.load(fraction => {
        if (ride === next) progress.value = fraction
      })
      loadedRoute = destination
    }
    message.textContent = mode === 'round' ? `Preparing ${line.from} station` : 'Preparing preview'
    progress.removeAttribute('value')
    await ride.begin(mode, evenings[destination])
    body.dataset.state = 'riding'
    home.hidden = false
    togglePause(document.hidden)
    frame(lastTime)
  } catch (error) {
    failure(error)
  }
}

function interact() {
  if (camera || !riding() || ride.trip.phase !== 'station') return
  if (paused) togglePause(false)
  else {
    ride.trip.interact()
    updateDisplay()
  }
}

function openDialog(dialog: HTMLDialogElement) {
  keys.clear()
  if (riding()) audio.update(ride.trip, false, 0)
  dialog.showModal()
}

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch (error) {
    console.error(error)
    notice('Full screen is unavailable in this window.')
  }
}

function bindControls() {
  for (const route of destinations) {
    get(route).onclick = () => {
      if (body.dataset.state === 'ready' && route !== destination) showDeparture(route)
    }
  }
  for (const button of departures.querySelectorAll('button')) {
    button.onclick = () => {
      const evening = button.id !== 'daylight'
      if (body.dataset.state !== 'ready' || evenings[destination] === evening) return
      evenings[destination] = evening
      showDeparture(destination)
    }
  }
  get('back').onclick = () => {
    body.dataset.state = 'ready'
    get(destination).focus({ preventScroll: true })
  }
  cover.onerror = () => notice('The window view could not load. You can still choose a journey.')
  get('start').onclick = () => start('round')
  get('quick').onclick = get('replay').onclick = () => start('quick')
  get('return').onclick = () => leave('ready')
  action.onclick = interact
  telescope.onclick = visitTelescope
  riverWalk.onclick = visitWaterfront
  resolution.onclick = toggleResolution
  get('prev-peak').onclick = () => findPeak(-1)
  get('next-peak').onclick = () => findPeak(1)
  home.onclick = () => {
    controls.close()
    leave('ready')
  }
  get('toggle').onclick = get('freeze').onclick = () => togglePause()
  get('audio').onclick = () => sound(muted)
  get('fullscreen').hidden = !document.fullscreenEnabled
  get('fullscreen').onclick = fullscreen
  document.onfullscreenchange = () => {
    const full = document.fullscreenElement
    icon('fullscreen', full ? 'shrink' : 'expand', full ? 'Exit full screen' : 'Full screen', 'F')
  }
  document.querySelectorAll<HTMLButtonElement>('.help').forEach(button => {
    button.onclick = () => openDialog(controls)
  })
  get('camera-on').onclick = () => viewfinder(true)
  get('camera-off').onclick = () => viewfinder(false)
  get('shutter').onclick = snap
  postcard.onclick = savePostcard
  get('minus').onclick = () => zoom(ride.zoom - .5)
  get('plus').onclick = () => zoom(ride.zoom + .5)
  get('album').onclick = () => {
    openDialog(photos)
    void showPrint(prints.length - 1)
  }
  get('previous').onclick = () => showPrint(selected - 1)
  get('next').onclick = () => showPrint(selected + 1)
  for (const dialog of [photos, controls]) {
    dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close()
    dialog.onclose = () => { lastTime = performance.now() }
    dialog.onclick = event => {
      if (event.target !== dialog) return
      const rect = dialog.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
    }
  }

  let pointerX = 0
  let pointerY = 0
  canvas.onpointerdown = event => {
    if (!riding() || !event.isPrimary || event.button !== 0) return
    pointerX = event.clientX
    pointerY = event.clientY
    canvas.setPointerCapture(event.pointerId)
  }
  canvas.onpointermove = event => {
    if (riding() && canvas.hasPointerCapture(event.pointerId)) {
      const scale = 2 / Math.max(460, canvas.clientHeight)
      ride.look((event.clientX - pointerX) * scale, (event.clientY - pointerY) * scale)
      pointerX = event.clientX
      pointerY = event.clientY
      viewChanged = true
    }
  }
  canvas.onwheel = event => {
    if (camera && !ride.trip.usingTelescope && !event.ctrlKey) {
      event.preventDefault()
      zoom(ride.zoom - Math.sign(event.deltaY) * .2)
    }
  }
  window.onblur = () => keys.clear()
  document.onvisibilitychange = () => {
    if (riding() && document.hidden) togglePause(true)
    lastTime = performance.now()
  }
  window.onkeyup = event => keys.delete(event.code)
  window.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || controls.open || body.dataset.state === 'loading') return
    const key = event.code
    if (photos.open) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault()
        void showPrint(selected + (key === 'ArrowLeft' ? -1 : 1))
      }
      return
    }
    if (riding() && ride.trip.usingTelescope && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      event.preventDefault()
      if (!event.repeat) findPeak(key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (riding() && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(key)) {
      event.preventDefault()
      keys.add(key)
      return
    }
    if (event.repeat) return
    if (key === 'KeyM') sound(muted)
    else if (key === 'KeyF' && document.fullscreenEnabled) void fullscreen()
    else if (event.key === '?') openDialog(controls)
    else if (!riding()) {
      if (key === 'Enter' && !(event.target instanceof HTMLElement && event.target.closest('button, a'))) {
        void start(body.dataset.state === 'finished' ? 'quick' : 'round')
      }
    } else if (key === 'KeyT') visitTelescope()
    else if (key === 'KeyR') visitWaterfront()
    else if (key === 'KeyC') viewfinder(!camera)
    else if (key === 'KeyE' && ride.trip.usingTelescope) viewfinder(false)
    else if (key === 'KeyE') interact()
    else if (key === 'KeyQ' && camera) toggleResolution()
    else if (key === 'KeyP') togglePause()
    else if (key === 'KeyH') body.classList.toggle('immersive')
    else if (key === 'Escape') {
      if (camera) viewfinder(false)
      else if (body.classList.contains('immersive')) body.classList.remove('immersive')
      else togglePause()
    } else if (camera && key === 'Space') {
      event.preventDefault()
      void snap()
    } else if (camera && !ride.trip.usingTelescope) {
      if (key === 'Equal' || key === 'NumpadAdd') zoom(ride.zoom + .5)
      else if (key === 'Minus' || key === 'NumpadSubtract') zoom(ride.zoom - .5)
    }
  }
  const resize = new ResizeObserver(() => {
    if (!riding() && body.dataset.state !== 'finished') return
    if (!canvas.clientWidth || !canvas.clientHeight) return
    if (!ride.resize()) return
    ride.draw()
    if (camera) showResolution()
    if (ride.trip.usingTelescope) showPeak()
  })
  resize.observe(canvas)
}

function showDeparture(route: Route) {
  destination = route
  const line = routes[route]
  const evening = evenings[route]
  const slot = 'late' in line ? line.late : undefined
  const view = evening && slot ? slot : route
  body.dataset.route = route
  cover.src = `./postcards/${view}.webp`
  for (const id of destinations) get(id).setAttribute('aria-pressed', String(id === route))
  get('title').textContent = line.title
  get('number').textContent = line.number
  get('from').textContent = line.from
  get('to').textContent = line.to
  get('region').textContent = get('location').textContent = `${line.region}, ${line.country}`
  get('end-title').textContent = line.finish
  get('early-label').textContent = route === 'tromso' ? 'Polar dusk' : route === 'wengen' ? 'Morning' : 'Daylight'
  get('daylight').querySelector('use')!.setAttribute('href', route === 'tromso' ? '#twilight' : '#sun')
  departures.setAttribute('aria-label', `${line.region} departure time`)
  for (const button of departures.querySelectorAll('button')) {
    const early = button.id === 'daylight'
    button.hidden = !early && button.id !== slot
    button.setAttribute('aria-pressed', String(button.id === (evening ? slot : 'daylight')))
    if (button.hidden) continue
    button.disabled = !slot
    const seconds = !early && 'eveningStart' in line ? line.eveningStart : line.start
    button.querySelector('time')!.textContent = new Date(seconds * 1000).toISOString().slice(11, 16)
  }
  const transfer = 'via' in line
  get('quick').title = transfer ? 'Start in midair on the upper line' : 'Start in midair'
  get('quick-length').textContent = transfer ? `${line.previewSeconds} sec` : `${quickDuration / 60} min`
  get('pace').textContent = transfer ? `${2 * line.minutes} min each way · Change cars at ${line.via}`
    : `${line.minutes} min each way, plus time to explore`
  get('end-label').textContent = transfer ? 'End of the preview' : 'End of the one-minute ride'
  get('credit').textContent = line.credit
  canvas.setAttribute('aria-label', `${line.from} to ${line.to}. Drag to look, WASD to walk, E to use the suggested action.`)
  const time = view === 'aurora' ? ' · Aurora' : view === 'sunset' ? ' at sunset' : view === 'blue-hour' ? ' at blue hour' : ''
  document.title = `Fernweh — ${line.title}${time}, ${line.from} to ${line.to}`
  history.replaceState(null, '', departureUrl(location.href, route, evening))
}

function stampCards() {
  const scale = devicePixelRatio / 2
  for (const route of destinations) {
    const stamp = get(route).querySelector('canvas')!
    stamp.width = 232 * scale
    stamp.height = 112 * scale
    const ctx = stamp.getContext('2d')
    if (!ctx) {
      console.warn('Postmarks unavailable on this display.')
      return
    }
    ctx.scale(scale, scale)
    ctx.translate(177, 56)
    postmark(ctx, route)
  }
}

function init() {
  get<HTMLLinkElement>('font-license').href = fontLicense
  canvas.addEventListener('webglcontextlost', () => {
    ride?.releaseGraphics()
    if (!riding() && body.dataset.state !== 'finished') return
    if (riding()) togglePause(true)
    keys.clear()
    notice('Graphics interrupted. Restoring your view…')
    ride.waitForGraphics().then(() => {
      ride.resize()
      ride.draw()
      notice(riding() ? 'View restored. Press P to resume.' : 'View restored.')
    }).catch(failure)
  })
  bindControls()
  const { route, evening } = readDeparture(new URLSearchParams(location.search))
  evenings[route] = evening
  showDeparture(route)
  body.dataset.state = 'ready'
  void document.fonts.ready.then(stampCards)
}

init()
