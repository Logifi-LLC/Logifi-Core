#!/usr/bin/env node
/**
 * Batch page crop for local folders (dev). Do not commit logbook photos or outputs.
 * Usage: pnpm page-corner-harness -- /path/to/images
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from 'canvas'
import cvModule from '@techstark/opencv-js'
import jscanifyConstructor from 'jscanify/client'

const JScanify = jscanifyConstructor

function distance(p1, p2) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y)
}

function cornerPointsFromContour(contour, center, cv) {
  let topLeft, topLeftDist = 0
  let topRight, topRightDist = 0
  let bottomLeft, bottomLeftDist = 0
  let bottomRight, bottomRightDist = 0
  for (let i = 0; i < contour.data32S.length; i += 2) {
    const point = { x: contour.data32S[i], y: contour.data32S[i + 1] }
    const dist = distance(point, center)
    if (point.x < center.x && point.y < center.y && dist > topLeftDist) {
      topLeft = point
      topLeftDist = dist
    } else if (point.x > center.x && point.y < center.y && dist > topRightDist) {
      topRight = point
      topRightDist = dist
    } else if (point.x < center.x && point.y > center.y && dist > bottomLeftDist) {
      bottomLeft = point
      bottomLeftDist = dist
    } else if (point.x > center.x && point.y > center.y && dist > bottomRightDist) {
      bottomRight = point
      bottomRightDist = dist
    }
  }
  return { topLeft, topRight, bottomLeft, bottomRight }
}

function findCorners(cv, imageData) {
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
  let maxIndex = -1
  for (let i = 0; i < contours.size(); i++) {
    const area = cv.contourArea(contours.get(i))
    if (area > maxArea) {
      maxArea = area
      maxIndex = i
    }
  }
  let ordered = null
  if (maxIndex >= 0) {
    const contour = contours.get(maxIndex)
    const rect = cv.minAreaRect(contour)
    const pts = cornerPointsFromContour(contour, rect.center, cv)
    if (pts.topLeft && pts.topRight && pts.bottomLeft && pts.bottomRight) ordered = pts
  }
  img.delete()
  imgGray.delete()
  imgBlur.delete()
  imgThresh.delete()
  contours.delete()
  hierarchy.delete()
  return ordered
}

async function getCv() {
  if (cvModule instanceof Promise) return await cvModule
  if (cvModule.Mat) return cvModule
  await new Promise((resolve) => {
    cvModule.onRuntimeInitialized = () => resolve()
  })
  return cvModule
}

const inputDir = process.argv[2]
if (!inputDir) {
  console.error('Usage: pnpm page-corner-harness -- /path/to/folder')
  process.exit(1)
}

const cv = await getCv()
globalThis.cv = cv
const scanner = new JScanify()

const files = fs.readdirSync(inputDir).filter((n) => /\.(jpe?g|png|webp)$/i.test(n))

for (const name of files) {
  const full = path.join(inputDir, name)
  const img = await loadImage(full)
  const canvas = createCanvas(img.width, img.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const ordered = findCorners(cv, imageData)
  if (!ordered) {
    console.log(`${name}: no page`)
    continue
  }
  const width = Math.round((distance(ordered.topLeft, ordered.topRight) + distance(ordered.bottomLeft, ordered.bottomRight)) / 2)
  const height = Math.round((distance(ordered.topLeft, ordered.bottomLeft) + distance(ordered.topRight, ordered.bottomRight)) / 2)
  const warped = scanner.extractPaper(canvas, width, height, {
    topLeftCorner: ordered.topLeft,
    topRightCorner: ordered.topRight,
    bottomLeftCorner: ordered.bottomLeft,
    bottomRightCorner: ordered.bottomRight,
  })
  if (!warped) {
    console.log(`${name}: warp failed`)
    continue
  }
  const out = path.join(inputDir, name.replace(/\.(jpe?g|png|webp)$/i, '-cropped.jpg'))
  fs.writeFileSync(out, warped.toBuffer('image/jpeg', { quality: 0.92 }))
  console.log(`${name}: ${path.basename(out)}`)
}