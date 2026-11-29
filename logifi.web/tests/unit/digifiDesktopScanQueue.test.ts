import { describe, expect, it } from 'vitest'
import {
  assignDigifiPageFiles,
  pickNextDesktopScanJob,
} from '~/utils/digifiDesktopScanQueue'

function fileNamed(name: string) {
  return new File(['x'], name, { type: 'image/jpeg' })
}

describe('digifiDesktopScanQueue', () => {
  it('prefers left jobs from companion and local queues', () => {
    const next = pickNextDesktopScanJob(
      [{ photoId: 'p1', pageSide: 'right', createdAt: '2020-01-01T00:00:00Z' }],
      [{ pageSide: 'left', file: fileNamed('left.jpg') }],
      'two-page',
      true
    )
    expect(next?.source).toBe('local')
    expect(next && 'pageSide' in next && next.pageSide).toBe('left')
  })

  it('holds right until left page is scanned in two-page layout', () => {
    const next = pickNextDesktopScanJob(
      [],
      [{ pageSide: 'right', file: fileNamed('right.jpg') }],
      'two-page',
      false
    )
    expect(next).toBeNull()
  })

  it('assigns two dropped files to left then right on a spread', () => {
    const assigned = assignDigifiPageFiles(
      [fileNamed('a.jpg'), fileNamed('b.jpg')],
      'two-page',
      'left'
    )
    expect(assigned).toEqual([
      { pageSide: 'left', file: expect.objectContaining({ name: 'a.jpg' }) },
      { pageSide: 'right', file: expect.objectContaining({ name: 'b.jpg' }) },
    ])
  })

  it('companion left runs before local right', () => {
    const next = pickNextDesktopScanJob(
      [{ photoId: 'p1', pageSide: 'left', createdAt: '2020-01-01T00:00:00Z' }],
      [{ pageSide: 'right', file: fileNamed('right.jpg') }],
      'two-page',
      true
    )
    expect(next?.source).toBe('companion')
  })
})