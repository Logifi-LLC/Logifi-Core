/** CPU-built spread raster for unit tests (no canvas 2d context required). */
export function syntheticSpreadImageData(
  width = 1000,
  height = 700,
  gutterCenterX = Math.round(width * 0.5),
  gutterHalfWidth = 14
): { imageData: ImageData; gutterCenterX: number; width: number; height: number } {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const inGutter = Math.abs(x - gutterCenterX) <= gutterHalfWidth
      const base = inGutter ? 22 : 228
      const noise = (x * 3 + y * 5) % 7
      data[i] = base + noise
      data[i + 1] = base + noise - 2
      data[i + 2] = base + noise - 4
      data[i + 3] = 255
    }
  }
  return {
    imageData: new ImageData(data, width, height),
    gutterCenterX,
    width,
    height,
  }
}

/** Synthetic ruled logbook page on a textured background for tests and dev harness. */
export function drawSyntheticLogbookPage(
  pageWidth: number,
  pageHeight: number,
  options?: { skew?: number; rotateDeg?: number }
): { canvas: HTMLCanvasElement; corners: { x: number; y: number }[] } {
  const skew = options?.skew ?? 0.1
  const rotateDeg = options?.rotateDeg ?? 6
  const pad = 80
  const canvas = document.createElement('canvas')
  canvas.width = pageWidth + pad * 2
  canvas.height = pageHeight + pad * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const noise = ((x * 17 + y * 31) % 40) - 20
      ctx.fillStyle = `rgb(${120 + noise},${115 + noise},${108 + noise})`
      ctx.fillRect(x, y, 1, 1)
    }
  }

  ctx.save()
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((rotateDeg * Math.PI) / 180)
  ctx.transform(1, skew, skew * 0.4, 1, 0, 0)
  ctx.fillStyle = '#f8f4e8'
  ctx.fillRect(-pageWidth / 2, -pageHeight / 2, pageWidth, pageHeight)
  ctx.strokeStyle = '#333'
  ctx.lineWidth = 2
  ctx.strokeRect(-pageWidth / 2, -pageHeight / 2, pageWidth, pageHeight)
  const top = -pageHeight / 2
  const left = -pageWidth / 2
  for (let row = 1; row < 20; row++) {
    const y = top + (row * pageHeight) / 20
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(left + pageWidth, y)
    ctx.stroke()
  }
  ctx.restore()

  const corners = [
    { x: pad, y: pad },
    { x: pad + pageWidth, y: pad + skew * pageWidth * 0.3 },
    { x: pad + pageWidth - skew * pageHeight * 0.2, y: pad + pageHeight },
    { x: pad + skew * pageHeight * 0.2, y: pad + pageHeight },
  ]
  return { canvas, corners }
}

/** Two-page spread with a dark gutter band for side-aware detection tests. */
export function drawSyntheticTwoPageSpread(options?: {
  pageWidth?: number
  pageHeight?: number
  gutterWidth?: number
  curl?: number
}): {
  canvas: HTMLCanvasElement
  gutterCenterX: number
  leftPage: { topLeft: { x: number; y: number }; bottomRight: { x: number; y: number } }
  rightPage: { topLeft: { x: number; y: number }; bottomRight: { x: number; y: number } }
} {
  const pageWidth = options?.pageWidth ?? 420
  const pageHeight = options?.pageHeight ?? 560
  const gutterW = options?.gutterWidth ?? 28
  const curl = options?.curl ?? 0.06
  const pad = 60
  const spreadW = pageWidth * 2 + gutterW
  const canvas = document.createElement('canvas')
  canvas.width = spreadW + pad * 2
  canvas.height = pageHeight + pad * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const noise = ((x * 13 + y * 29) % 35) - 17
      ctx.fillStyle = `rgb(${118 + noise},${112 + noise},${105 + noise})`
      ctx.fillRect(x, y, 1, 1)
    }
  }

  const leftX = pad
  const gutterX = pad + pageWidth
  const rightX = gutterX + gutterW

  ctx.fillStyle = '#f5f0e4'
  ctx.beginPath()
  ctx.moveTo(leftX, pad)
  ctx.lineTo(gutterX - curl * pageHeight, pad + curl * 40)
  ctx.lineTo(gutterX - curl * pageHeight * 1.2, pad + pageHeight)
  ctx.lineTo(leftX, pad + pageHeight)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#333'
  ctx.stroke()

  ctx.fillStyle = '#f3efe8'
  ctx.beginPath()
  ctx.moveTo(rightX + curl * pageHeight, pad - curl * 20)
  ctx.lineTo(pad + spreadW, pad)
  ctx.lineTo(pad + spreadW, pad + pageHeight)
  ctx.lineTo(rightX + curl * pageHeight * 1.1, pad + pageHeight)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  for (let g = 0; g < gutterW; g++) {
    const t = g / Math.max(1, gutterW - 1)
    const shade = Math.round(18 + 35 * (1 - Math.abs(t - 0.5) * 2))
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 4})`
    ctx.fillRect(gutterX + g, pad, 1, pageHeight)
  }

  const drawRuled = (x0: number, w: number) => {
    for (let row = 1; row < 18; row++) {
      const y = pad + (row * pageHeight) / 18
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x0 + w, y)
      ctx.strokeStyle = '#444'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  drawRuled(leftX + 8, pageWidth - 16)
  drawRuled(rightX + 8, pageWidth - 16)

  const gutterCenterX = gutterX + gutterW / 2
  return {
    canvas,
    gutterCenterX,
    leftPage: {
      topLeft: { x: leftX, y: pad },
      bottomRight: { x: gutterX, y: pad + pageHeight },
    },
    rightPage: {
      topLeft: { x: rightX, y: pad },
      bottomRight: { x: pad + spreadW, y: pad + pageHeight },
    },
  }
}