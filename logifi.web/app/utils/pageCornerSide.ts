import {
  clampCorner,
  detectionFromOrderedCorners,
  type OrderedPageCorners,
  type PageCornerPoint,
  type PageCornersDetection,
} from '~/utils/pageCorners'

/** Which half of an open logbook is being photographed. */
export type PageDetectSide = 'left' | 'right' | 'unknown'

const GUTTER_SCAN_X_MIN = 0.3
const GUTTER_SCAN_X_MAX = 0.7
const SINGLE_PAGE_MAX_ASPECT = 0.92
const SPREAD_MIN_ASPECT = 1.08
const INNER_BIAS_LOW_CONF_RATIO = 0.025
const INNER_BIAS_HIGH_CONF_RATIO = 0.008
const GUTTER_CONFIDENCE_THRESHOLD = 0.45

export type GutterEstimate = {
  x: number
  confidence: number
}

export function normalizePageDetectSide(
  side: 'left' | 'right' | 'single' | undefined | null
): PageDetectSide {
  if (side === 'left' || side === 'right') return side
  return 'unknown'
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/**
 * Darkest near-vertical band in the middle 30–70% of the frame (binding shadow).
 */
export function findGutterColumn(imageData: ImageData): GutterEstimate {
  const { width, height, data } = imageData
  const xStart = Math.floor(width * GUTTER_SCAN_X_MIN)
  const xEnd = Math.ceil(width * GUTTER_SCAN_X_MAX)
  const yStep = Math.max(1, Math.floor(height / 120))
  const scores: number[] = []
  const xs: number[] = []

  for (let x = xStart; x < xEnd; x++) {
    let darkSum = 0
    let count = 0
    for (let y = 0; y < height; y += yStep) {
      const i = (y * width + x) * 4
      const lum = luminance(data[i]!, data[i + 1]!, data[i + 2]!)
      darkSum += 255 - lum
      count++
    }
    const band = 2
    let bandSum = darkSum
    for (let dx = 1; dx <= band; dx++) {
      if (x - dx >= xStart) {
        for (let y = 0; y < height; y += yStep) {
          const i = (y * width + (x - dx)) * 4
          bandSum += 255 - luminance(data[i]!, data[i + 1]!, data[i + 2]!)
          count++
        }
      }
      if (x + dx < xEnd) {
        for (let y = 0; y < height; y += yStep) {
          const i = (y * width + (x + dx)) * 4
          bandSum += 255 - luminance(data[i]!, data[i + 1]!, data[i + 2]!)
          count++
        }
      }
    }
    xs.push(x)
    scores.push(bandSum / Math.max(1, count))
  }

  if (scores.length === 0) {
    return { x: width * 0.5, confidence: 0 }
  }

  let bestIdx = 0
  let best = scores[0]!
  for (let i = 1; i < scores.length; i++) {
    if (scores[i]! > best) {
      best = scores[i]!
      bestIdx = i
    }
  }
  const sorted = [...scores].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const peak = best
  const confidence =
    median < 1 ? 0 : Math.min(1, Math.max(0, (peak - median) / (peak + median)))

  return { x: xs[bestIdx]!, confidence }
}

function edgeWidth(corners: OrderedPageCorners): number {
  const top = Math.hypot(
    corners.topRight.x - corners.topLeft.x,
    corners.topRight.y - corners.topLeft.y
  )
  const bottom = Math.hypot(
    corners.bottomRight.x - corners.bottomLeft.x,
    corners.bottomRight.y - corners.bottomLeft.y
  )
  return (top + bottom) / 2
}

function edgeHeight(corners: OrderedPageCorners): number {
  const left = Math.hypot(
    corners.bottomLeft.x - corners.topLeft.x,
    corners.bottomLeft.y - corners.topLeft.y
  )
  const right = Math.hypot(
    corners.bottomRight.x - corners.topRight.x,
    corners.bottomRight.y - corners.topRight.y
  )
  return (left + right) / 2
}

export function quadAspectRatio(corners: OrderedPageCorners): number {
  const h = edgeHeight(corners)
  if (h < 1) return 1
  return edgeWidth(corners) / h
}

function quadSpanX(corners: OrderedPageCorners): { min: number; max: number } {
  const xs = [
    corners.topLeft.x,
    corners.topRight.x,
    corners.bottomLeft.x,
    corners.bottomRight.x,
  ]
  return { min: Math.min(...xs), max: Math.max(...xs) }
}

export function quadSpansGutter(corners: OrderedPageCorners, gutterX: number): boolean {
  const span = quadSpanX(corners)
  return gutterX > span.min + 4 && gutterX < span.max - 4
}

export function looksLikeWholeSpread(
  corners: OrderedPageCorners,
  imageWidth: number,
  imageHeight: number,
  gutter: GutterEstimate
): boolean {
  const aspect = quadAspectRatio(corners)
  if (aspect >= SPREAD_MIN_ASPECT) return true
  if (aspect <= SINGLE_PAGE_MAX_ASPECT) return false
  const widthRatio = edgeWidth(corners) / Math.max(1, imageWidth)
  if (widthRatio > 0.62 && quadSpansGutter(corners, gutter.x)) return true
  return quadSpansGutter(corners, gutter.x) && widthRatio > 0.48
}

function interpolateYOnEdge(a: PageCornerPoint, b: PageCornerPoint, x: number): number {
  const dx = b.x - a.x
  if (Math.abs(dx) < 1e-6) return (a.y + b.y) / 2
  const t = (x - a.x) / dx
  return a.y + t * (b.y - a.y)
}

function innerBiasPx(imageWidth: number, gutterConfidence: number): number {
  const ratio =
    gutterConfidence >= GUTTER_CONFIDENCE_THRESHOLD
      ? INNER_BIAS_HIGH_CONF_RATIO
      : INNER_BIAS_LOW_CONF_RATIO
  return ratio * imageWidth
}

/** Move inner vertical edge to gutter + outward bias (past the fold toward the binding). */
function innerEdgeX(
  pageSide: 'left' | 'right',
  gutterX: number,
  imageWidth: number,
  gutterConfidence: number
): number {
  const bias = innerBiasPx(imageWidth, gutterConfidence)
  if (pageSide === 'left') return gutterX + bias
  return gutterX - bias
}

export function splitSpreadForSide(
  spread: OrderedPageCorners,
  pageSide: 'left' | 'right',
  gutter: GutterEstimate,
  imageWidth: number,
  imageHeight: number
): OrderedPageCorners {
  const xInner = innerEdgeX(pageSide, gutter.x, imageWidth, gutter.confidence)
  if (pageSide === 'left') {
    const topRight: PageCornerPoint = {
      x: xInner,
      y: interpolateYOnEdge(spread.topLeft, spread.topRight, xInner),
    }
    const bottomRight: PageCornerPoint = {
      x: xInner,
      y: interpolateYOnEdge(spread.bottomLeft, spread.bottomRight, xInner),
    }
    return {
      topLeft: clampCorner(spread.topLeft, imageWidth, imageHeight),
      topRight: clampCorner(topRight, imageWidth, imageHeight),
      bottomRight: clampCorner(bottomRight, imageWidth, imageHeight),
      bottomLeft: clampCorner(spread.bottomLeft, imageWidth, imageHeight),
    }
  }
  const topLeft: PageCornerPoint = {
    x: xInner,
    y: interpolateYOnEdge(spread.topLeft, spread.topRight, xInner),
  }
  const bottomLeft: PageCornerPoint = {
    x: xInner,
    y: interpolateYOnEdge(spread.bottomLeft, spread.bottomRight, xInner),
  }
  return {
    topLeft: clampCorner(topLeft, imageWidth, imageHeight),
    topRight: clampCorner(spread.topRight, imageWidth, imageHeight),
    bottomRight: clampCorner(spread.bottomRight, imageWidth, imageHeight),
    bottomLeft: clampCorner(spread.bottomLeft, imageWidth, imageHeight),
  }
}

/** Snap inner corners to gutter when the quad is already one side but edge is loose. */
function refineInnerEdgeForSide(
  corners: OrderedPageCorners,
  pageSide: 'left' | 'right',
  gutter: GutterEstimate,
  imageWidth: number,
  imageHeight: number
): OrderedPageCorners {
  const xInner = innerEdgeX(pageSide, gutter.x, imageWidth, gutter.confidence)
  const minPageWidth = Math.max(24, imageWidth * 0.12)
  if (pageSide === 'left') {
    const topRight: PageCornerPoint = {
      x: Math.max(corners.topLeft.x + minPageWidth, xInner),
      y: interpolateYOnEdge(corners.topLeft, corners.topRight, xInner),
    }
    const bottomRight: PageCornerPoint = {
      x: Math.max(corners.bottomLeft.x + minPageWidth, xInner),
      y: interpolateYOnEdge(corners.bottomLeft, corners.bottomRight, xInner),
    }
    return {
      topLeft: corners.topLeft,
      topRight: clampCorner(topRight, imageWidth, imageHeight),
      bottomRight: clampCorner(bottomRight, imageWidth, imageHeight),
      bottomLeft: corners.bottomLeft,
    }
  }
  const topLeft: PageCornerPoint = {
    x: Math.min(corners.topRight.x - minPageWidth, xInner),
    y: interpolateYOnEdge(corners.topLeft, corners.topRight, xInner),
  }
  const bottomLeft: PageCornerPoint = {
    x: Math.min(corners.bottomRight.x - minPageWidth, xInner),
    y: interpolateYOnEdge(corners.bottomLeft, corners.bottomRight, xInner),
  }
  return {
    topLeft: clampCorner(topLeft, imageWidth, imageHeight),
    topRight: corners.topRight,
    bottomRight: corners.bottomRight,
    bottomLeft: clampCorner(bottomLeft, imageWidth, imageHeight),
  }
}

/**
 * Side-aware refinement after contour detection. Unknown side returns corners unchanged.
 */
export function applySideAwarePageCorners(
  corners: OrderedPageCorners,
  imageData: ImageData,
  pageSide: PageDetectSide
): OrderedPageCorners {
  if (pageSide === 'unknown') return corners
  const { width, height } = imageData
  const gutter = findGutterColumn(imageData)
  let next = corners
  if (looksLikeWholeSpread(corners, width, height, gutter)) {
    next = splitSpreadForSide(corners, pageSide, gutter, width, height)
  } else {
    next = refineInnerEdgeForSide(corners, pageSide, gutter, width, height)
  }
  return next
}

export function detectionWithSideAwareness(
  corners: OrderedPageCorners,
  imageData: ImageData,
  pageSide: PageDetectSide
): PageCornersDetection | null {
  const refined =
    pageSide === 'unknown'
      ? corners
      : applySideAwarePageCorners(corners, imageData, pageSide)
  return detectionFromOrderedCorners(refined, imageData.width, imageData.height)
}