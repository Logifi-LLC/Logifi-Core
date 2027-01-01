import jscanifyConstructor from 'jscanify/client'
import {
  computeWarpOutputSize,
  type OrderedPageCorners,
} from '~/utils/pageCorners'
import { getOpenCv } from '~/composables/useOpenCvLoader'

const JScanify = jscanifyConstructor as unknown as new () => {
  extractPaper: (
    image: HTMLCanvasElement | HTMLImageElement,
    resultWidth: number,
    resultHeight: number,
    cornerPoints?: {
      topLeftCorner: { x: number; y: number }
      topRightCorner: { x: number; y: number }
      bottomLeftCorner: { x: number; y: number }
      bottomRightCorner: { x: number; y: number }
    }
  ) => HTMLCanvasElement | null
}

function cornersToJscanify(corners: OrderedPageCorners) {
  return {
    topLeftCorner: corners.topLeft,
    topRightCorner: corners.topRight,
    bottomLeftCorner: corners.bottomLeft,
    bottomRightCorner: corners.bottomRight,
  }
}

/** Perspective-warp full-resolution image using jscanify + OpenCV. */
export async function warpPageToCanvas(
  source: HTMLCanvasElement,
  corners: OrderedPageCorners
): Promise<HTMLCanvasElement | null> {
  await getOpenCv()
  const { width, height } = computeWarpOutputSize(corners)
  const scanner = new JScanify()
  const warped = scanner.extractPaper(source, width, height, cornersToJscanify(corners))
  return warped
}

export async function canvasToJpegFile(
  canvas: HTMLCanvasElement,
  fileName: string,
  quality: number,
  maxBytes: number,
  maxEdge: number
): Promise<File> {
  let q = quality
  let blob = await canvasToBlob(canvas, 'image/jpeg', q)
  let w = canvas.width
  let h = canvas.height
  let workCanvas = canvas

  const shrinkIfNeeded = async () => {
    const maxEdgeNow = Math.max(w, h)
    if (maxEdgeNow <= maxEdge && blob.size <= maxBytes) return
    const scale = Math.min(maxEdge / maxEdgeNow, Math.sqrt(maxBytes / Math.max(1, blob.size)))
    const nextW = Math.max(1, Math.round(w * scale))
    const nextH = Math.max(1, Math.round(h * scale))
    const c = document.createElement('canvas')
    c.width = nextW
    c.height = nextH
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.drawImage(workCanvas, 0, 0, nextW, nextH)
    workCanvas = c
    w = nextW
    h = nextH
    blob = await canvasToBlob(workCanvas, 'image/jpeg', q)
  }

  await shrinkIfNeeded()
  while (blob.size > maxBytes && q > 0.5) {
    q -= 0.06
    blob = await canvasToBlob(workCanvas, 'image/jpeg', q)
  }
  await shrinkIfNeeded()

  return new File([blob], fileName, { type: 'image/jpeg' })
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), mime, quality)
  })
}

export async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not read image')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas
}

export function downscaleCanvasForDetection(
  source: HTMLCanvasElement,
  maxEdge: number
): { canvas: HTMLCanvasElement; scale: number } {
  const maxDim = Math.max(source.width, source.height)
  const scale = maxDim > maxEdge ? maxEdge / maxDim : 1
  const w = Math.max(1, Math.round(source.width * scale))
  const h = Math.max(1, Math.round(source.height * scale))
  if (scale === 1) return { canvas: source, scale: 1 }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return { canvas: source, scale: 1 }
  ctx.drawImage(source, 0, 0, w, h)
  return { canvas, scale }
}