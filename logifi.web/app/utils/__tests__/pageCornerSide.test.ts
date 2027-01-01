import { describe, expect, it } from 'vitest'
import {
  applySideAwarePageCorners,
  findGutterColumn,
  looksLikeWholeSpread,
  normalizePageDetectSide,
  splitSpreadForSide,
} from '~/utils/pageCornerSide'
import { syntheticSpreadImageData } from '~/utils/pageCornerSynthetic'
import type { OrderedPageCorners } from '~/utils/pageCorners'

function spreadQuad(width: number, height: number, pad = 8): OrderedPageCorners {
  return {
    topLeft: { x: pad, y: pad },
    topRight: { x: width - pad, y: pad },
    bottomRight: { x: width - pad, y: height - pad },
    bottomLeft: { x: pad, y: height - pad },
  }
}

describe('pageCornerSide', () => {
  it('maps single plat side to unknown', () => {
    expect(normalizePageDetectSide('single')).toBe('unknown')
    expect(normalizePageDetectSide('left')).toBe('left')
  })

  it('finds the gutter band in a synthetic spread', () => {
    const { imageData, gutterCenterX, width } = syntheticSpreadImageData()
    const gutter = findGutterColumn(imageData)
    expect(Math.abs(gutter.x - gutterCenterX)).toBeLessThan(width * 0.06)
    expect(gutter.confidence).toBeGreaterThan(0.1)
  })

  it('classifies a wide spread quadrilateral', () => {
    const { imageData, gutterCenterX, width, height } = syntheticSpreadImageData()
    const gutter = findGutterColumn(imageData)
    const quad = spreadQuad(width, height)
    expect(looksLikeWholeSpread(quad, width, height, gutter)).toBe(true)
    expect(Math.abs(gutter.x - gutterCenterX)).toBeLessThan(width * 0.06)
  })

  it('splits spread for left page with inner edge past the gutter when confidence is low', () => {
    const { width, height, gutterCenterX } = syntheticSpreadImageData()
    const gutter = { x: gutterCenterX, confidence: 0.2 }
    const left = splitSpreadForSide(spreadQuad(width, height), 'left', gutter, width, height)
    expect(left.topRight.x).toBeGreaterThan(gutterCenterX)
    expect(left.topRight.x).toBeLessThan(gutterCenterX + width * 0.04)
    expect(left.topLeft.x).toBeLessThan(width * 0.2)
  })

  it('splits spread for right page with inner edge biased outward from the gutter', () => {
    const { width, height, gutterCenterX } = syntheticSpreadImageData()
    const gutter = { x: gutterCenterX, confidence: 0.2 }
    const right = splitSpreadForSide(spreadQuad(width, height), 'right', gutter, width, height)
    expect(right.topLeft.x).toBeLessThan(gutterCenterX)
    expect(right.topRight.x).toBeGreaterThan(width * 0.55)
  })

  it('leaves corners unchanged when side is unknown', () => {
    const { imageData, width, height } = syntheticSpreadImageData()
    const quad = spreadQuad(width, height)
    expect(applySideAwarePageCorners(quad, imageData, 'unknown')).toEqual(quad)
  })

  it('applies side-aware inner corners on spread for left and right', () => {
    const { imageData, width, height } = syntheticSpreadImageData()
    const gutter = findGutterColumn(imageData)
    const quad = spreadQuad(width, height)
    const left = applySideAwarePageCorners(quad, imageData, 'left')
    const right = applySideAwarePageCorners(quad, imageData, 'right')
    expect(left.topRight.x).toBeGreaterThanOrEqual(gutter.x)
    expect(left.topRight.x).toBeLessThan(width * 0.58)
    expect(right.topLeft.x).toBeLessThanOrEqual(gutter.x)
    expect(right.topLeft.x).toBeGreaterThan(width * 0.42)
    expect(left.topRight.x).toBeLessThan(width * 0.55)
    expect(right.topLeft.x).toBeGreaterThan(width * 0.45)
  })
})