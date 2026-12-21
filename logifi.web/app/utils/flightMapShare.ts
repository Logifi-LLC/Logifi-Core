import { saveClientFile } from './clientFileSave'

export interface FlightMapShareStats {
  airports: number
  routes: number
  legs: number
}

const LOGO_URL = '/images/logifi-logo.png'

function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = src
  })
}

/** Copy WebGL pixels immediately so later awaits cannot read an empty buffer. */
export function snapshotShareCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = flightMapShareSourceSize(source)
  const snap = document.createElement('canvas')
  snap.width = width
  snap.height = height
  const ctx = snap.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(source, 0, 0, width, height)
  return snap
}

/** Pixel size of a map capture source (WebGL backing store or SVG viewBox / layout). */
export function flightMapShareSourceSize(source: SVGSVGElement | HTMLCanvasElement): {
  width: number
  height: number
} {
  if (source instanceof HTMLCanvasElement) {
    const width = source.width || source.clientWidth || 360
    const height = source.height || source.clientHeight || 280
    return { width, height }
  }
  const box = source.viewBox?.baseVal
  const width =
    (box && box.width > 0 ? box.width : 0) ||
    source.width?.baseVal?.value ||
    source.clientWidth ||
    360
  const height =
    (box && box.height > 0 ? box.height : 0) ||
    source.height?.baseVal?.value ||
    source.clientHeight ||
    280
  return { width: Math.round(width), height: Math.round(height) }
}

async function rasterizeSvg(source: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  const clone = source.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.setAttribute('viewBox', source.getAttribute('viewBox') || `0 0 ${width} ${height}`)
  const serialized = new XMLSerializer().serializeToString(clone)
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  const svgUrl = URL.createObjectURL(svgBlob)
  try {
    return await loadImageFromUrl(svgUrl)
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

/** Rasterize the on-screen map with a stats footer (no PII beyond airport counts). */
export async function renderFlightMapPng(
  source: SVGSVGElement | HTMLCanvasElement,
  stats: FlightMapShareStats,
  isDarkMode: boolean
): Promise<Blob> {
  const footerHeight = 56
  const { width, height: mapHeight } = flightMapShareSourceSize(source)
  if (width < 8 || mapHeight < 8) throw new Error('Map not ready')

  const mapSnapshot = source instanceof HTMLCanvasElement ? snapshotShareCanvas(source) : null

  const logo = await loadImageFromUrl(LOGO_URL)
  const height = mapHeight + footerHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  ctx.fillStyle = isDarkMode ? '#030712' : '#f9fafb'
  ctx.fillRect(0, 0, width, height)

  if (mapSnapshot) {
    ctx.drawImage(mapSnapshot, 0, 0, width, mapHeight)
  } else {
    const mapImg = await rasterizeSvg(source as SVGSVGElement, width, mapHeight)
    ctx.drawImage(mapImg, 0, 0, width, mapHeight)
  }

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
}

export async function shareFlightMapPng(
  source: SVGSVGElement | HTMLCanvasElement,
  stats: FlightMapShareStats,
  isDarkMode: boolean
): Promise<void> {
  const blob = await renderFlightMapPng(source, stats, isDarkMode)
  const stamp = new Date().toISOString().slice(0, 10)
  await saveClientFile({
    filename: `logifi-flight-map-${stamp}.png`,
    mimeType: 'image/png',
    data: blob,
  })
}
