import { describe, expect, it } from 'vitest'
import {
  resolveBuilderTableLayout,
  scaleBuilderColumnWidth,
} from '~/utils/logbookBuilderTableLayout'

describe('logbookBuilderTableLayout', () => {
  it('fills the container when content is narrower', () => {
    const layout = resolveBuilderTableLayout(800, 1200)
    expect(layout.mode).toBe('fill')
    expect(layout.tableWidthCss).toBe('100%')
    expect(layout.scale).toBeCloseTo(1.5)
    expect(layout.tableMinWidthPx).toBe(800)
  })

  it('scrolls when content exceeds the container', () => {
    const layout = resolveBuilderTableLayout(1600, 1200)
    expect(layout.mode).toBe('scroll')
    expect(layout.tableWidthCss).toBe('1600px')
    expect(layout.scale).toBe(1)
  })

  it('scales column widths in fill mode', () => {
    expect(scaleBuilderColumnWidth(100, 1.5)).toBe(150)
    expect(scaleBuilderColumnWidth(100, 1)).toBe(100)
  })
})