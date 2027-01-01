import type {
  PageDetectWorkerRequest,
  PageDetectWorkerResponse,
} from '~/workers/pageDetect.worker'
import {
  PAGE_DETECT_MAX_EDGE_PX,
  PAGE_DETECT_TIMEOUT_MS,
  scaleOrderedCorners,
  type PageCornersDetection,
} from '~/utils/pageCorners'
import type { PageDetectSide } from '~/utils/pageCornerSide'
import { downscaleCanvasForDetection, fileToCanvas } from '~/utils/pageCornerWarp'
import { primeOpenCvLoad } from '~/composables/useOpenCvLoader'
import PageDetectWorker from '~/workers/pageDetect.worker?worker'

let worker: Worker | null = null
let nextId = 1

function getWorker(): Worker {
  if (!worker) worker = new PageDetectWorker()
  return worker
}

function detectInWorker(
  imageData: ImageData,
  pageSide: PageDetectSide,
  timeoutMs: number
): Promise<PageCornersDetection | null> {
  const id = nextId++
  const w = getWorker()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      w.removeEventListener('message', onMessage)
      resolve(null)
    }, timeoutMs)

    function onMessage(event: MessageEvent<PageDetectWorkerResponse>) {
      if (event.data.id !== id) return
      clearTimeout(timer)
      w.removeEventListener('message', onMessage)
      resolve(event.data.ok ? event.data.detection : null)
    }
    w.addEventListener('message', onMessage)
    const payload: PageDetectWorkerRequest = { id, imageData, pageSide }
    w.postMessage(payload, [imageData.data.buffer])
  })
}

export type PageCornerDetectResult = {
  detection: PageCornersDetection
  fullCorners: import('~/utils/pageCorners').OrderedPageCorners
  sourceCanvas: HTMLCanvasElement
}

/** Run page detection on a photo; returns null on failure (caller should use raw file). */
export async function detectPageCornersFromFile(
  file: File,
  pageSide: PageDetectSide = 'unknown'
): Promise<PageCornerDetectResult | null> {
  if (!import.meta.client) return null
  primeOpenCvLoad()
  try {
    const sourceCanvas = await fileToCanvas(file)
    const { canvas: detectCanvas, scale } = downscaleCanvasForDetection(
      sourceCanvas,
      PAGE_DETECT_MAX_EDGE_PX
    )
    const ctx = detectCanvas.getContext('2d')
    if (!ctx) return null
    const imageData = ctx.getImageData(0, 0, detectCanvas.width, detectCanvas.height)
    const detection = await detectInWorker(imageData, pageSide, PAGE_DETECT_TIMEOUT_MS)
    if (!detection) return null
    const { areaRatio, ...ordered } = detection
    const fullCorners = scaleOrderedCorners(
      ordered,
      detectCanvas.width,
      detectCanvas.height,
      sourceCanvas.width,
      sourceCanvas.height
    )
    return {
      detection: { ...fullCorners, areaRatio },
      fullCorners,
      sourceCanvas,
    }
  } catch {
    return null
  }
}