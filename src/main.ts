import { RideAudio } from './audio'
import { duration } from './lift'
import { coverTime, Ride } from './ride'
import fontLicense from '@fontsource-variable/inter/LICENSE?url&inline'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!
const canvas = get<HTMLCanvasElement>('scene')
const body = document.body
const audio = new RideAudio()
const keys = new Set<string>()
const prints: string[] = []
const controls = get<HTMLDialogElement>('controls')
const photos = get<HTMLDialogElement>('photos')
const timeLabel = get('time')
const altitudeLabel = get('altitude')
const elapsed = get('elapsed')
const hint = get('hint')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
let ride: Ride
let seconds = coverTime
let lastTime = 0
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
  audio.update(seconds, false, false, 0)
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

function sound(on: boolean) {
  muted = !on
  icon('audio', muted ? 'mute' : 'sound', muted ? 'Enable sound' : 'Mute sound', 'M')
  audio.setMuted(muted)
  if (on && riding()) {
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
  if (paused) audio.update(seconds, false, false, 0)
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
  body.classList.remove('immersive')
  body.classList.toggle('photograph', camera)
  zoom(1)
}

function showPrint(index: number) {
  selected = (index + prints.length) % prints.length
  get<HTMLImageElement>('print').src = prints[selected]
  const download = get<HTMLAnchorElement>('download')
  download.href = prints[selected]
  download.download = `First Lift - Wengen ${selected + 1}.png`
  get('count').textContent = `${selected + 1} / ${prints.length}`
  get<HTMLButtonElement>('previous').disabled = get<HTMLButtonElement>('next').disabled = prints.length < 2
}

async function snap() {
  const shutter = get<HTMLButtonElement>('shutter')
  if (shutter.disabled) return
  shutter.disabled = true
  try {
    const picture = ride.takePhoto(seconds)
    audio.shutter()
    if (!reducedMotion.matches) canvas.animate([{ opacity: .12 }, { opacity: 1 }], { duration: 210 })
    const url = URL.createObjectURL(await picture)
    prints.push(url)
    const album = get('album')
    album.querySelector('img')!.src = url
    album.querySelector('span')!.textContent = String(prints.length)
    album.hidden = false
    if (photos.open) showPrint(prints.length - 1)
    if (prints.length === 1) notice('Open the thumbnail to save your photo.')
  } catch (error) {
    console.error(error)
    notice('Photo capture failed. Please try again.')
  } finally {
    shutter.disabled = false
  }
}

function finish() {
  keys.clear()
  viewfinder(false)
  body.dataset.state = 'finished'
  ride.draw(seconds)
  audio.update(seconds, false, false, 0)
}

function frame(now: number) {
  if (!riding()) return
  const dt = Math.max(0, (now - lastTime) / 1000)
  lastTime = now
  const moving = !paused || viewChanged || keys.size > 0 || ride.walking
  if (moving && !controls.open && !photos.open && !document.hidden) {
    if (!paused) seconds = Math.min(seconds + dt, duration)
    if (seconds === duration) {
      finish()
      return
    }
    ride.move(Math.min(.08, dt), keys)
    ride.draw(seconds)
    viewChanged = false
    audio.update(seconds, !paused, ride.walking, ride.pan)
    const remaining = Math.ceil(duration - seconds)
    const clock = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
    const altitude = `${ride.altitude.toLocaleString('en-US')} m`
    if (timeLabel.textContent !== clock) timeLabel.textContent = clock
    if (altitudeLabel.textContent !== altitude) altitudeLabel.textContent = altitude
    elapsed.style.transform = `scaleX(${seconds / duration})`
    hint.style.opacity = seconds < 6 && !paused ? '1' : '0'
  }
  requestAnimationFrame(frame)
}

function start() {
  body.dataset.state = 'riding'
  seconds = 0
  ride.reset()
  sound(!muted)
  togglePause(false)
  frame(lastTime)
}

function openDialog(dialog: HTMLDialogElement) {
  keys.clear()
  audio.update(seconds, false, false, 0)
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
  get('start').onclick = get('replay').onclick = start
  get('return').onclick = () => {
    body.dataset.state = 'ready'
    seconds = coverTime
    ride.reset(true)
    ride.draw(seconds)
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
  get('minus').onclick = () => zoom(ride.zoom - .5)
  get('plus').onclick = () => zoom(ride.zoom + .5)
  get('album').onclick = () => {
    showPrint(prints.length - 1)
    openDialog(photos)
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
      if (key === 'ArrowLeft') showPrint(selected - 1)
      if (key === 'ArrowRight') showPrint(selected + 1)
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
      if (key === 'Enter' && !(event.target instanceof HTMLButtonElement)) start()
    } else if (key === 'KeyC') viewfinder(!camera)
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
    if (body.dataset.state === 'ready') ride.reset(true)
    ride.draw(seconds)
  })
  resize.observe(canvas)
}

async function init() {
  get<HTMLLinkElement>('font-license').href = fontLicense
  get('retry').onclick = () => location.reload()
  canvas.addEventListener('webglcontextlost', () => failure(new Error('WebGL context lost')))
  ride = new Ride(canvas)
  const bar = document.querySelector('progress')!
  await ride.load(fraction => { bar.value = fraction })
  ride.resize()
  ride.reset(true)
  ride.draw(coverTime)
  body.dataset.state = 'ready'
  bindControls()
}

init().catch(failure)
