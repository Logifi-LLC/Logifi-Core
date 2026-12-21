import { describe, expect, it } from 'vitest'
import {
  groupPlatPagesIntoSpreads,
  platPagePriceEstimate,
  platSpreadStatusLabel,
} from '../platSpreadWorkflow'

describe('plat spread grouping', () => {
  it('pairs left and right pages that share a spread number', () => {
    const spreads = groupPlatPagesIntoSpreads([
      { id: 'r1', spreadNumber: 1, pageSide: 'right', pageNumber: 2 },
      { id: 'l1', spreadNumber: 1, pageSide: 'left', pageNumber: 1 },
      { id: 'l2', spreadNumber: 2, pageSide: 'left', pageNumber: 3 },
      { id: 'r2', spreadNumber: 2, pageSide: 'right', pageNumber: 4 },
    ])
    expect(spreads).toHaveLength(2)
    expect(spreads[0]).toMatchObject({
      spreadNumber: 1,
      kind: 'pair',
      left: { id: 'l1' },
      right: { id: 'r1' },
    })
    expect(platSpreadStatusLabel(spreads[0]!, 0, 2)).toBe('Spread 1 of 2 (Left 1 + Right 1)')
  })

  it('treats single-page and legacy null spread pages as single-page spreads', () => {
    const spreads = groupPlatPagesIntoSpreads([
      { id: 's1', spreadNumber: 1, pageSide: 'single', pageNumber: 1 },
      { id: 'legacy', spreadNumber: null, pageSide: null, pageNumber: 8 },
    ])
    expect(spreads).toHaveLength(2)
    expect(spreads[0]).toMatchObject({ kind: 'single', pages: [{ id: 's1' }] })
    expect(spreads[1]).toMatchObject({ kind: 'single', pages: [{ id: 'legacy' }] })
    expect(platSpreadStatusLabel(spreads[1]!, 1, 2)).toBe('Spread 2 of 2 (Page 8)')
  })
})

describe('plat page pricing', () => {
  it('bills Left 1 + Right 1 as one $2.50 spread', () => {
    expect(
      platPagePriceEstimate([
        { id: 'l1', spreadNumber: 1, pageSide: 'left', pageNumber: 1 },
        { id: 'r1', spreadNumber: 1, pageSide: 'right', pageNumber: 2 },
      ])
    ).toBe('1 page (2 photos) · $2.50 est.')
  })

  it('bills single-page and unpaired photos as one spread each', () => {
    expect(
      platPagePriceEstimate([
        { id: 's1', spreadNumber: 1, pageSide: 'single', pageNumber: 1 },
        { id: 'legacy', spreadNumber: null, pageSide: null, pageNumber: 8 },
        { id: 'left-only', spreadNumber: 3, pageSide: 'left', pageNumber: 5 },
      ])
    ).toBe('3 pages (3 photos) · $7.50 est.')
  })
})
