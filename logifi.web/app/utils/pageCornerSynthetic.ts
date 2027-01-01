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