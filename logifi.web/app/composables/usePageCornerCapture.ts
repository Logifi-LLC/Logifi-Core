import { ref, shallowRef } from 'vue'
import {
  detectPageCornersFromFile,
  type PageCornerDetectResult,
} from '~/utils/pageCornerDetectClient'
import { canvasToJpegFile, warpPageToCanvas } from '~/utils/pageCornerWarp'
import { primeOpenCvLoad } from '~/composables/useOpenCvLoader'
import type { OrderedPageCorners } from '~/utils/pageCorners'
import type { PageDetectSide } from '~/utils/pageCornerSide'

export const CAPTURE_JPEG_QUALITY = 0.95
export const CAPTURE_MAX_EDGE_PX = 1536
export const CAPTURE_MAX_BYTES = 7_500_000

export type PageCaptureResult = {
  file: File
  pageCropped: boolean
}

type ReviewModel = {
  sourceCanvas: HTMLCanvasElement
  corners: OrderedPageCorners
  croppedPreviewUrl: string
  originalFile: File
}

const reviewOpen = ref(false)
const reviewMode = ref<'preview' | 'adjust'>('preview')
const reviewModel = shallowRef<ReviewModel | null>(null)
let settleResolve: ((result: PageCaptureResult) => void) | null = null

async function buildCroppedPreview(
  sourceCanvas: HTMLCanvasElement,
  corners: OrderedPageCorners
): Promise<string> {
  const warped = await warpPageToCanvas(sourceCanvas, corners)
  if (!warped) throw new Error('warp failed')
  const blob = await new Promise<Blob>((resolve, reject) => {
    warped.toBlob((b) => (b ? resolve(b) : reject(new Error('preview failed'))), 'image/jpeg', 0.85)
  })
  return URL.createObjectURL(blob)
}

/** Call when a capture surface opens (camera or file picker). */
export function primePageCornerCapture(): void {
  if (!import.meta.client) return
  primeOpenCvLoad()
}

/**
 * Intercepts a raw camera/library file. Resolves after review or silent fallback.
 */
export function processCaptureWithPageCorners(
  rawFile: File,
  pageSide: PageDetectSide = 'unknown'
): Promise<PageCaptureResult> {
  return new Promise((resolve) => {
    void (async () => {
      const detected = await detectPageCornersFromFile(rawFile, pageSide)
      if (!detected) {
        resolve({ file: rawFile, pageCropped: false })
        return
      }
      try {
        const croppedPreviewUrl = await buildCroppedPreview(detected.sourceCanvas, detected.fullCorners)
        reviewModel.value = {
          sourceCanvas: detected.sourceCanvas,
          corners: detected.fullCorners,
          croppedPreviewUrl,
          originalFile: rawFile,
        }
        reviewMode.value = 'preview'
        reviewOpen.value = true
        settleResolve = resolve
      } catch {
        resolve({ file: rawFile, pageCropped: false })
      }
    })()
  })
}

function finish(result: PageCaptureResult) {
  const model = reviewModel.value
  if (model?.croppedPreviewUrl) URL.revokeObjectURL(model.croppedPreviewUrl)
  reviewModel.value = null
  reviewOpen.value = false
  reviewMode.value = 'preview'
  const resolve = settleResolve
  settleResolve = null
  resolve?.(result)
}

export function usePageCornerCaptureUi() {
  async function confirmCrop() {
    const model = reviewModel.value
    if (!model) return
    try {
      const warped = await warpPageToCanvas(model.sourceCanvas, model.corners)
      if (!warped) {
        finish({ file: model.originalFile, pageCropped: false })
        return
      }
      const file = await canvasToJpegFile(
        warped,
        `capture-${Date.now()}.jpg`,
        CAPTURE_JPEG_QUALITY,
        CAPTURE_MAX_BYTES,
        CAPTURE_MAX_EDGE_PX
      )
      finish({ file, pageCropped: true })
    } catch {
      finish({ file: model.originalFile, pageCropped: false })
    }
  }

  function useOriginal() {
    const model = reviewModel.value
    if (!model) return
    finish({ file: model.originalFile, pageCropped: false })
  }

  function openAdjust() {
    reviewMode.value = 'adjust'
  }

  async function refreshPreviewAfterCornerDrag(corners: OrderedPageCorners) {
    const model = reviewModel.value
    if (!model) return
    if (model.croppedPreviewUrl) URL.revokeObjectURL(model.croppedPreviewUrl)
    model.corners = corners
    try {
      model.croppedPreviewUrl = await buildCroppedPreview(model.sourceCanvas, corners)
    } catch {
      // keep prior preview
    }
  }

  function updateCorners(corners: OrderedPageCorners) {
    const model = reviewModel.value
    if (!model) return
    model.corners = corners
  }

  return {
    reviewOpen,
    reviewMode,
    reviewModel,
    confirmCrop,
    useOriginal,
    openAdjust,
    refreshPreviewAfterCornerDrag,
    updateCorners,
  }
}