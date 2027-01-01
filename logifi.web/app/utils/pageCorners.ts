/** Page margins for row-band slicing (raw camera photos vs perspective-cropped pages). */
export const PAGE_MARGIN_RAW_HORIZONTAL_RATIO = 0.03
export const PAGE_MARGIN_RAW_VERTICAL_RATIO = 0.06
export const PAGE_MARGIN_CROPPED_HORIZONTAL_RATIO = 0.01
export const PAGE_MARGIN_CROPPED_VERTICAL_RATIO = 0.02

export type PageCornerPoint = { x: number; y: number }

export type OrderedPageCorners = {
  topLeft: PageCornerPoint
  topRight: PageCornerPoint
  bottomRight: PageCornerPoint
  bottomLeft: PageCornerPoint
}

export type PageCornersDetection = OrderedPageCorners & {
  /** Area of the quad divided by image area (0–1). */
  areaRatio: number
}

export function pageMarginRatios(pageCropped: boolean): { horizontal: number; vertical: number } {
  return pageCropped
    ? {
        horizontal: PAGE_MARGIN_CROPPED_HORIZONTAL_RATIO,
        vertical: PAGE_MARGIN_CROPPED_VERTICAL_RATIO,
      }
    : {
        horizontal: PAGE_MARGIN_RAW_HORIZONTAL_RATIO,
        vertical: PAGE_MARGIN_RAW_VERTICAL_RATIO,
      }
}

function hypot(dx: number, dy: number): number {
  return Math.hypot(dx, dy)
}

function distance(a: PageCornerPoint, b: PageCornerPoint): number {
  return hypot(a.x - b.x, a.y - b.y)
}

/** Scale corner coordinates from detection resolution to full image size. */
export function scaleOrderedCorners(
  corners: OrderedPageCorners,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number
): OrderedPageCorners {
  const sx = toWidth / Math.max(1, fromWidth)
  const sy = toHeight / Math.max(1, fromHeight)
  const map = (p: PageCornerPoint) => ({ x: p.x * sx, y: p.y * sy })
  return {
    topLeft: map(corners.topLeft),
    topRight: map(corners.topRight),
    bottomRight: map(corners.bottomRight),
    bottomLeft: map(corners.bottomLeft),
  }
}

/**
 * Output size for perspective warp: average opposite edge lengths (jscanify-style).
 */
export function computeWarpOutputSize(corners: OrderedPageCorners): { width: number; height: number } {
  const top = distance(corners.topLeft, corners.topRight)
  const bottom = distance(corners.bottomLeft, corners.bottomRight)
  const left = distance(corners.topLeft, corners.bottomLeft)
  const right = distance(corners.topRight, corners.bottomRight)
  return {
    width: Math.max(1, Math.round((top + bottom) / 2)),
    height: Math.max(1, Math.round((left + right) / 2)),
  }
}

function quadArea(corners: OrderedPageCorners): number {
  const { topLeft: a, topRight: b, bottomRight: c, bottomLeft: d } = corners
  return Math.abs(
    a.x * b.y -
      b.x * a.y +
      b.x * c.y -
      c.x * b.y +
      c.x * d.y -
      d.x * c.y +
      d.x * a.y -
      a.x * d.y
  ) / 2
}

function cross2d(o: PageCornerPoint, a: PageCornerPoint, b: PageCornerPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function isConvexQuad(corners: OrderedPageCorners): boolean {
  const pts = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft]
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const c = cross2d(pts[i]!, pts[(i + 1) % 4]!, pts[(i + 2) % 4]!)
    if (Math.abs(c) < 1e-3) continue
    if (sign === 0) sign = Math.sign(c)
    else if (Math.sign(c) !== sign) return false
  }
  return true
}

const MIN_AREA_RATIO = 0.12
const MIN_EDGE_PX = 24

export function isConfidentPageQuad(
  corners: OrderedPageCorners,
  imageWidth: number,
  imageHeight: number
): boolean {
  if (imageWidth < 1 || imageHeight < 1) return false
  const edges = [
    distance(corners.topLeft, corners.topRight),
    distance(corners.topRight, corners.bottomRight),
    distance(corners.bottomLeft, corners.bottomRight),
    distance(corners.topLeft, corners.bottomLeft),
  ]
  if (edges.some((e) => e < MIN_EDGE_PX)) return false
  if (!isConvexQuad(corners)) return false
  const areaRatio = quadArea(corners) / (imageWidth * imageHeight)
  return areaRatio >= MIN_AREA_RATIO
}

export function detectionFromOrderedCorners(
  corners: OrderedPageCorners,
  imageWidth: number,
  imageHeight: number
): PageCornersDetection | null {
  if (!isConfidentPageQuad(corners, imageWidth, imageHeight)) return null
  const areaRatio = quadArea(corners) / (imageWidth * imageHeight)
  return { ...corners, areaRatio }
}

/** Ensure drag handles stay inside the image and preserve winding. */
export function clampCorner(point: PageCornerPoint, width: number, height: number): PageCornerPoint {
  return {
    x: Math.min(width - 1, Math.max(0, point.x)),
    y: Math.min(height - 1, Math.max(0, point.y)),
  }
}

export const PAGE_DETECT_MAX_EDGE_PX = 1280
export const OPENCV_LOAD_TIMEOUT_MS = 4000
export const PAGE_DETECT_TIMEOUT_MS = 4000