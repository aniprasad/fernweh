import { RideAudio } from './audio'
import type { Mode } from './journey'
import { Ride } from './ride'
import { drawPostcard, type Print } from './postcard'
import fontLicense from '@fontsource-variable/inter/LICENSE?url&inline'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!
const canvas = get<HTMLCanvasElement>('scene')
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
const playback = get('playback')
const home = get<HTMLButtonElement>('home')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
let ride: Ride
let lastTime = 0
let animation = 0
let paused = false
let camera = false
let muted = false
let selected = 0
let messageTimer = 0
let viewChanged = false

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
  body.dataset.state = 'loading'
  body.className = ''
  if (ride) audio.update(ride.trip, false, 0)
  get('load-message').textContent = 'The ride could not load. Check your connection and WebGL 2 support, then reload.'
  document.querySelector('progress')!.hidden = true
  get('retry').hidden = false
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

function viewfinder(enabled: boolean) {
  camera = enabled
  if (camera) ride.trip.cancelGuidedView()
  body.classList.remove('immersive')
  body.classList.toggle('photograph', camera)
  zoom(1)
}

async function showPrint(index: number) {
  const browsing = filmstrip.contains(document.activeElement)
  const previous = prints[selected].frame
  previous.removeAttribute('aria-current')
  previous.tabIndex = -1
  selected = (index + prints.length) % prints.length
  const photo = prints[selected]
  const { frame } = photo
  frame.tabIndex = 0
  frame.setAttribute('aria-current', 'true')
  if (browsing) frame.focus({ preventScroll: true })
  frame.scrollIntoView({ block: 'nearest', inline: 'center' })
  get('caption').textContent = `Photo ${selected + 1}: ${photo.place} · ${photo.elevation} · ${photo.time}`
  const download = get<HTMLAnchorElement>('download')
  download.href = photo.url
  download.download = `Fernweh - First Lift ${selected + 1}.png`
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
  print.toBlob(blob => {
    if (!blob) {
      photoNote.textContent = 'Could not save the postcard. Try saving the photo instead.'
      return
    }
    const save = document.createElement('a')
    save.download = `Fernweh - First Lift postcard ${number}.png`
    save.href = URL.createObjectURL(blob)
    save.click()
    window.setTimeout(() => URL.revokeObjectURL(save.href), 10000)
  }, 'image/png')
}

async function snap() {
  const shutter = get<HTMLButtonElement>('shutter')
  if (shutter.disabled) return
  shutter.disabled = true
  try {
    const picture = ride.takePhoto()
    const trip = ride.trip
    const place = trip.photoPlace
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
    prints.push({ url: URL.createObjectURL(file), place, elevation, time, frame })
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
    notice('Photo capture failed. Please try again.')
  } finally {
    shutter.disabled = false
  }
}

function leave(destination: 'finished' | 'ready') {
  cancelAnimationFrame(animation)
  keys.clear()
  viewfinder(false)
  body.dataset.state = destination
  home.hidden = true
  get('notice').textContent = ''
  audio.update(ride.trip, false, 0)
  if (destination === 'ready') ride.cover()
  else ride.draw()
}

function updateDisplay() {
  const { trip } = ride
  const station = trip.phase === 'station'
  const here = station ? trip.origin : trip.phase === 'opening' ? trip.destination : `To ${trip.destination}`
  const label = trip.quick ? 'Quick Ride' : here
  if (place.textContent !== label) place.textContent = label
  const altitude = `${ride.altitude.toLocaleString('en-US')} m`
  if (altitudeLabel.textContent !== altitude) altitudeLabel.textContent = altitude
  action.hidden = !station
  playback.hidden = station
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
    ride.move(dt, keys, paused)
    ride.draw()
    viewChanged = false
    audio.update(trip, !paused, ride.pan)
    updateDisplay()
    if (!camera && !body.classList.contains('immersive')) {
      if (trip.laps > laps) notice('Round trip complete. Welcome back to Wengen.')
      else if (phase !== 'station' && trip.phase === 'station') notice(`${trip.origin} · Doors open`)
    }
  }
  animation = requestAnimationFrame(frame)
}

async function start(mode: Mode) {
  if (body.dataset.state !== 'ready' && body.dataset.state !== 'finished') return
  body.dataset.state = 'loading'
  get('load-message').textContent = mode === 'round' ? 'Preparing Wengen station' : 'Preparing Quick Ride'
  document.querySelector('progress')!.removeAttribute('value')
  sound(!muted, true)
  try {
    await ride.begin(mode)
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
  audio.update(ride.trip, false, 0)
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
  get('start').onclick = () => start('round')
  get('quick').onclick = get('replay').onclick = () => start('quick')
  get('return').onclick = () => leave('ready')
  action.onclick = interact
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
    if (camera && !event.ctrlKey) {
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
      if (key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
        void start(body.dataset.state === 'finished' ? 'quick' : 'round')
      }
    } else if (key === 'KeyC') viewfinder(!camera)
    else if (key === 'KeyE') interact()
    else if (key === 'KeyP') togglePause()
    else if (key === 'KeyH') body.classList.toggle('immersive')
    else if (key === 'Escape') {
      if (camera) viewfinder(false)
      else if (body.classList.contains('immersive')) body.classList.remove('immersive')
      else togglePause()
    } else if (camera && key === 'Space') {
      event.preventDefault()
      void snap()
    } else if (camera && (key === 'Equal' || key === 'NumpadAdd')) zoom(ride.zoom + .5)
    else if (camera && (key === 'Minus' || key === 'NumpadSubtract')) zoom(ride.zoom - .5)
  }
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight || body.dataset.state === 'loading') return
    if (!ride.resize()) return
    if (body.dataset.state === 'ready') ride.cover()
    else ride.draw()
  })
  resize.observe(canvas)
}

async function init() {
  get<HTMLLinkElement>('font-license').href = fontLicense
  get('retry').onclick = () => location.reload()
  ride = new Ride(canvas)
  canvas.addEventListener('webglcontextlost', () => {
    if (body.dataset.state === 'loading') return
    if (riding()) togglePause(true)
    keys.clear()
    notice('Graphics interrupted. Restoring your view…')
    ride.waitForGraphics().then(() => {
      ride.resize()
      ride.draw()
      notice(riding() ? 'View restored. Press P to resume.' : 'View restored.')
    }).catch(failure)
  })
  const bar = document.querySelector('progress')!
  await ride.load(fraction => { bar.value = fraction })
  ride.resize()
  ride.cover()
  body.dataset.state = 'ready'
  bindControls()
}

init().catch(failure)
