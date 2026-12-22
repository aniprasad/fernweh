import { routes, type Route } from './routes.ts'

export interface Print {
  route: Route
  url: string
  place: string
  elevation: string
  time: string
}

export function printSize(width: number, height: number) {
  const budget = 3840 * 2160
  const scale = Math.min(3840 / Math.max(width, height), Math.sqrt(budget / (width * height)))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  if (w * h <= budget) return { width: w, height: h }
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) }
}

export function postmark(ctx: CanvasRenderingContext2D, route: Route) {
  ctx.save()
  ctx.rotate(-.15)
  const city = route === 'nyc'
  const rio = route === 'rio'
  const arctic = route === 'tromso'
  ctx.strokeStyle = ctx.fillStyle = arctic ? '#30546d' : rio ? '#096454' : city ? '#224e67' : '#bd3627'
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.lineWidth = 1.8
  for (const radius of [52, 48, 33]) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 11px Inter, sans-serif'
  for (const [label, direction] of [['FERNWEH', 1], [routes[route].title.toUpperCase(), -1]] as const) {
    for (let i = 0; i < label.length; i++) {
      ctx.save()
      ctx.rotate((i - (label.length - 1) / 2) * .252 * direction)
      ctx.fillText(label[i], 0, -40 * direction)
      ctx.restore()
    }
  }
  for (const x of [-40, 40]) {
    ctx.beginPath()
    ctx.arc(x, 0, 2.5, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.lineWidth = 2.8
  if (arctic) {
    ctx.stroke(new Path2D('M-26 9Q-16 6 -12 0T3 -4L26 9M-18 6V14M-10 -1V15M7 -2V14M16 3V13M-17 17H17M-9 22H9M-19 -10C-7 -8 -4 -25 5 -21S12 -11 22 -15M-8 -16V-11M1 -20V-14M10 -18V-9'))
  } else if (rio) {
    ctx.stroke(new Path2D('M-25 11Q-16 -3 -9 4L-5 8C2 1 0 -16 10 -16C20 -16 17 4 25 11ZM-17 17H17M-10 22H10M-26 -10L9 -17M-15 -12V-8M-19 -8H-11V-3H-19Z'))
  } else if (city) {
    ctx.stroke(new Path2D('M-26 9H26M-20 11V-4H-11V-12H-3V9M-7 -18V-12M3 9V-7H11V-2H18V8M-17 16H17M-10 21H10'))
  } else {
    ctx.stroke(new Path2D('M-27 10L-16 -3L-11 1L-2 -11L9 3L16 -5L27 10M-16 10L-9 -1M3 5L11 5M-17 16H16'))
    ctx.fillRect(-2, -27, 4, 12)
    ctx.fillRect(-6, -23, 12, 4)
  }
  ctx.lineWidth = 1.6
  for (const y of [-4, 4, 12, 20]) {
    ctx.beginPath()
    ctx.moveTo(-174, y)
    for (let x = -174; x < -54; x += 40) ctx.bezierCurveTo(x + 14, y - 9, x + 26, y + 9, x + 40, y)
    ctx.stroke()
  }
  ctx.restore()
}

// Keep every pixel of the original photo (including the survey credit);
// add the paper and postmark outside it, in units of 1/1000 image width.
export function drawPostcard(canvas: HTMLCanvasElement, image: HTMLImageElement, photo: Print) {
  const scale = image.naturalWidth / 1000
  const edge = Math.round(22 * scale)
  canvas.width = image.naturalWidth + 2 * edge
  canvas.height = image.naturalHeight + edge + Math.round(138 * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Postcard canvas unavailable.')
  ctx.fillStyle = '#fcf9f0'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, edge, edge)
  ctx.translate(edge, edge + image.naturalHeight)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#19272b'
  ctx.font = '600 42px Inter, sans-serif'
  ctx.fillText(photo.place, 7, 62, 730)
  ctx.fillStyle = '#526163'
  ctx.font = '500 21px Inter, sans-serif'
  const location = photo.route === 'rio' ? 'Rio de Janeiro, BR'
    : photo.route === 'tromso' ? 'Tromsø, NO'
    : photo.route === 'nyc' ? 'New York City, US' : 'Bernese Oberland, CH'
  ctx.fillText(`${location}    ·    ${photo.elevation}    ·    ${photo.time}`, 8, 103, 730)
  ctx.translate(929, 69)
  postmark(ctx, photo.route)
}
