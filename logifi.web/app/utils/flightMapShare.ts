import { saveClientFile } from './clientFileSave'

export interface FlightMapShareStats {
  airports: number
  routes: number
  legs: number
}

const LOGO_URL = '/images/logifi-logo.png'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load logo'))
    img.src = src
  })
}

/** Rasterize the on-screen SVG map with a stats footer (no PII beyond airport counts). */
export async function renderFlightMapPng(
  svg: SVGSVGElement,
  stats: FlightMapShareStats,
  isDarkMode: boolean
): Promise<Blob> {
  const footerHeight = 56
  const serialized = new XMLSerializer().serializeToString(svg)
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  const svgUrl = URL.createObjectURL(svgBlob)

  try {
    const mapImg = await loadImage(svgUrl)
    const logo = await loadImage(LOGO_URL)
    const width = svg.width.baseVal.value || 360
    const height = (svg.height.baseVal.value || 280) + footerHeight
    const canvas = document.createElement('canvas')
    canvas.width = width * 2
    canvas.height = height * 2
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')

    ctx.scale(2, 2)
    ctx.fillStyle = isDarkMode ? '#030712' : '#f9fafb'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(mapImg, 0, 0, width, height - footerHeight)

    const footerY = height - footerHeight
    ctx.fillStyle = isDarkMode ? '#111827' : '#ffffff'
    ctx.fillRect(0, footerY, width, footerHeight)
    ctx.strokeStyle = isDarkMode ? '#374151' : '#e5e7eb'
    ctx.beginPath()
    ctx.moveTo(0, footerY)
    ctx.lineTo(width, footerY)
    ctx.stroke()

    ctx.fillStyle = isDarkMode ? '#e5e7eb' : '#111827'
    ctx.font = '12px system-ui, sans-serif'
    const line = `${stats.airports} airports · ${stats.routes} routes · ${stats.legs} legs`
    ctx.fillText(line, 12, footerY + 22)

    const logoH = 20
    const logoW = (logo.width / logo.height) * logoH
    ctx.drawImage(logo, width - logoW - 12, footerY + 10, logoW, logoH)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))),
        'image/png'
      )
    })
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

export async function shareFlightMapPng(
  svg: SVGSVGElement,
  stats: FlightMapShareStats,
  isDarkMode: boolean
): Promise<void> {
  const blob = await renderFlightMapPng(svg, stats, isDarkMode)
  const stamp = new Date().toISOString().slice(0, 10)
  await saveClientFile({
    filename: `logifi-flight-map-${stamp}.png`,
    mimeType: 'image/png',
    data: blob,
  })
}