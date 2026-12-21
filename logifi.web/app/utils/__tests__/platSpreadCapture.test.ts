import { describe, expect, it } from 'vitest'
import {
  nextPlatCaptureTarget,
  platPageListLabel,
  platPageNumberForSpreadSide,
  platSpreadLabel,
  resumePlatCaptureTarget,
} from '../platSpreadCapture'

describe('plat spread capture', () => {
  it('maps spread sides to sequential page numbers', () => {
    expect(platPageNumberForSpreadSide(1, 'left')).toBe(1)
    expect(platPageNumberForSpreadSide(1, 'right')).toBe(2)
    expect(platPageNumberForSpreadSide(2, 'left')).toBe(3)
    expect(platSpreadLabel(1, 'left')).toBe('Spread 1 · Left')
    expect(platSpreadLabel(1, 'right')).toBe('Spread 1 · Right')
    expect(platPageListLabel({ spreadNumber: 1, pageSide: 'left', pageNumber: 1 })).toBe(
      'Spread 1 · Left · Page 1'
    )
  })

  it('auto-advances S1 Left to S1 Right to S2 Left', () => {
    expect(nextPlatCaptureTarget({ spreadNumber: 1, pageSide: 'left' })).toEqual({
      spreadNumber: 1,
      pageSide: 'right',
      pageNumber: 2,
    })
    expect(nextPlatCaptureTarget({ spreadNumber: 1, pageSide: 'right' })).toEqual({
      spreadNumber: 2,
      pageSide: 'left',
      pageNumber: 3,
    })
  })

  it('resumes at the next uncaptured side from existing pages', () => {
    expect(resumePlatCaptureTarget([])).toEqual({
      spreadNumber: 1,
      pageSide: 'left',
      pageNumber: 1,
    })
    expect(
      resumePlatCaptureTarget([{ spread_number: 1, page_side: 'left', page_number: 1 }])
    ).toEqual({
      spreadNumber: 1,
      pageSide: 'right',
      pageNumber: 2,
    })
    expect(
      resumePlatCaptureTarget([
        { spread_number: 1, page_side: 'left', page_number: 1 },
        { spread_number: 1, page_side: 'right', page_number: 2 },
      ])
    ).toEqual({
      spreadNumber: 2,
      pageSide: 'left',
      pageNumber: 3,
    })
  })
})
