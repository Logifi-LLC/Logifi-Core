/**
 * OpenCV page contour logic (from jscanify, MIT). No DOM — safe for workers.
 */
import type { OrderedPageCorners, PageCornerPoint } from '~/utils/pageCorners'

type CvLike = {
  Mat: new () => CvMat
  matFromImageData: (data: ImageData) => CvMat
  Canny: (src: CvMat, dst: CvMat, t1: number, t2: number) => void
  GaussianBlur: (
    src: CvMat,
    dst: CvMat,
    ksize: CvSize,
    sigmaX: number,
    sigmaY: number,
    border: number
  ) => void
  Size: new (w: number, h: number) => CvSize
  threshold: (src: CvMat, dst: CvMat, thresh: number, max: number, type: number) => void
  MatVector: new () => CvMatVector
  findContours: (
    src: CvMat,
    contours: CvMatVector,
    hierarchy: CvMat,
    mode: number,
    method: number
  ) => void
  contourArea: (contour: CvMat) => number
  RETR_CCOMP: number
  CHAIN_APPROX_SIMPLE: number
  THRESH_OTSU: number
  BORDER_DEFAULT: number
  minAreaRect: (contour: CvMat) => { center: PageCornerPoint }
}

type CvMat = {
  delete: () => void
  data32S: Int32Array
}
type CvMatVector = { size: () => number; get: (i: number) => CvMat; delete: () => void }
type CvSize = { width: number; height: number }

function cornerDistance(p1: PageCornerPoint, p2: PageCornerPoint): number {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y)
}

function cornerPointsFromContour(contour: CvMat, center: PageCornerPoint): OrderedPageCorners {
  let topLeft: PageCornerPoint | undefined
  let topLeftDist = 0
  let topRight: PageCornerPoint | undefined
  let topRightDist = 0
  let bottomLeft: PageCornerPoint | undefined
  let bottomLeftDist = 0
  let bottomRight: PageCornerPoint | undefined
  let bottomRightDist = 0

  for (let i = 0; i < contour.data32S.length; i += 2) {
    const point = { x: contour.data32S[i]!, y: contour.data32S[i + 1]! }
    const dist = cornerDistance(point, center)
    if (point.x < center.x && point.y < center.y) {
      if (dist > topLeftDist) {
        topLeft = point
        topLeftDist = dist
      }
    } else if (point.x > center.x && point.y < center.y) {
      if (dist > topRightDist) {
        topRight = point
        topRightDist = dist
      }
    } else if (point.x < center.x && point.y > center.y) {
      if (dist > bottomLeftDist) {
        bottomLeft = point
        bottomLeftDist = dist
      }
    } else if (point.x > center.x && point.y > center.y) {
      if (dist > bottomRightDist) {
        bottomRight = point
        bottomRightDist = dist
      }
    }
  }

  if (!topLeft || !topRight || !bottomLeft || !bottomRight) {
    return {
      topLeft: topLeft ?? { x: 0, y: 0 },
      topRight: topRight ?? { x: 0, y: 0 },
      bottomLeft: bottomLeft ?? { x: 0, y: 0 },
      bottomRight: bottomRight ?? { x: 0, y: 0 },
    }
  }
  return { topLeft, topRight, bottomLeft, bottomRight }
}

export function findPageCornersInImageData(
  cv: CvLike,
  imageData: ImageData
): OrderedPageCorners | null {
  const img = cv.matFromImageData(imageData)
  const imgGray = new cv.Mat()
  cv.Canny(img, imgGray, 50, 200)
  const imgBlur = new cv.Mat()
  cv.GaussianBlur(imgGray, imgBlur, new cv.Size(3, 3), 0, 0, cv.BORDER_DEFAULT)
  const imgThresh = new cv.Mat()
  cv.threshold(imgBlur, imgThresh, 0, 255, cv.THRESH_OTSU)
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  cv.findContours(imgThresh, contours, hierarchy, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE)

  let maxArea = 0
  let maxContourIndex = -1
  for (let i = 0; i < contours.size(); i++) {
    const contourArea = cv.contourArea(contours.get(i))
    if (contourArea > maxArea) {
      maxArea = contourArea
      maxContourIndex = i
    }
  }
  const maxContour = maxContourIndex >= 0 ? contours.get(maxContourIndex) : null

  let corners: OrderedPageCorners | null = null
  if (maxContour) {
    const rect = cv.minAreaRect(maxContour)
    const ordered = cornerPointsFromContour(maxContour, rect.center)
    if (ordered.topLeft && ordered.topRight && ordered.bottomLeft && ordered.bottomRight) {
      corners = ordered
    }
  }

  img.delete()
  imgGray.delete()
  imgBlur.delete()
  imgThresh.delete()
  contours.delete()
  hierarchy.delete()
  return corners
}