import { describe, expect, it } from 'vitest'
import {
  computeWarpOutputSize,
  detectionFromOrderedCorners,
  isConfidentPageQuad,
  pageMarginRatios,
  scaleOrderedCorners,
  type OrderedPageCorners,
} from '~/utils/pageCorners'

const sampleQuad: OrderedPageCorners = {
  topLeft: { x: 40, y: 30 },
  topRight: { x: 360, y: 35 },
  bottomRight: { x: 350, y: 520 },
  bottomLeft: { x: 45, y: 510 },
}

describe('pageCorners', () => {
  it('orders warp size from average edge lengths', () => {
    const size = computeWarpOutputSize(sampleQuad)
    expect(size.width).toBeGreaterThan(300)
    expect(size.height).toBeGreaterThan(470)
  })

  it('scales corners between detection and full resolution', () => {
    const scaled = scaleOrderedCorners(sampleQuad, 400, 600, 800, 1200)
    expect(scaled.topLeft.x).toBeCloseTo(80, 0)
    expect(scaled.topLeft.y).toBeCloseTo(60, 0)
    expect(scaled.bottomRight.x).toBeCloseTo(700, 0)
  })

  it('accepts a large confident quadrilateral', () => {
    expect(isConfidentPageQuad(sampleQuad, 400, 600)).toBe(true)
    const detection = detectionFromOrderedCorners(sampleQuad, 400, 600)
    expect(detection?.areaRatio).toBeGreaterThan(0.12)
  })

  it('rejects tiny quads', () => {
    const tiny: OrderedPageCorners = {
      topLeft: { x: 0, y: 0 },
      topRight: { x: 10, y: 0 },
      bottomRight: { x: 10, y: 10 },
      bottomLeft: { x: 0, y: 10 },
    }
    expect(isConfidentPageQuad(tiny, 400, 600)).toBe(false)
  })

  it('uses tighter margins for cropped scans', () => {
    expect(pageMarginRatios(false).horizontal).toBe(0.03)
    expect(pageMarginRatios(true).horizontal).toBe(0.01)
    expect(pageMarginRatios(true).vertical).toBe(0.02)
  })
})