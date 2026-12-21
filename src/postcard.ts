export interface Print {
  url: string
  place: string
  elevation: string
  time: string
}

function postmark(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.rotate(-.15)
  ctx.strokeStyle = ctx.fillStyle = '#bd3627'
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
  for (const [label, direction] of [['FERNWEH', 1], ['FIRST LIFT', -1]] as const) {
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
  ctx.stroke(new Path2D('M-27 10L-16 -3L-11 1L-2 -11L9 3L16 -5L27 10M-16 10L-9 -1M3 5L11 5M-17 16H16'))
  ctx.fillRect(-2, -27, 4, 12)
  ctx.fillRect(-6, -23, 12, 4)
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
  ctx.fillText(`Bernese Oberland, CH    ·    ${photo.elevation}    ·    ${photo.time}`, 8, 103, 730)
  ctx.translate(929, 69)
  postmark(ctx)
}
