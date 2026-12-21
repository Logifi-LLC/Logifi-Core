import { describe, expect, it } from 'vitest'
import { derivePlatTracker, nextUploadsSubmittedAt } from '../platPortal'

const ACTIVE = {
  status: 'active',
  uploads_submitted_at: null as string | null,
}

describe('platTracker stage derivation', () => {
  it('returns null when there is no session', () => {
    expect(derivePlatTracker(null, [])).toBeNull()
  })

  it('starts in uploading until the pilot submits pages', () => {
    expect(derivePlatTracker(ACTIVE, [])).toMatchObject({
      stage: 'uploading',
      totalPages: 0,
      completedPages: 0,
      importedPages: 0,
      uploadsSubmittedAt: null,
    })
    expect(
      derivePlatTracker(ACTIVE, [{ status: 'uploaded' }, { status: 'uploaded' }])
    ).toMatchObject({ stage: 'uploading', totalPages: 2 })
  })

  it('moves to received after submit while pages are still only uploaded', () => {
    expect(
      derivePlatTracker(
        { status: 'active', uploads_submitted_at: '2026-12-21T18:00:00.000Z' },
        [{ status: 'uploaded' }, { status: 'uploaded' }]
      )
    ).toMatchObject({
      stage: 'received',
      totalPages: 2,
      uploadsSubmittedAt: '2026-12-21T18:00:00.000Z',
    })
  })

  it('moves to digitizing once any page is in review, approved, or imported', () => {
    expect(
      derivePlatTracker(
        { status: 'active', uploads_submitted_at: '2026-12-21T18:00:00.000Z' },
        [{ status: 'in_review' }, { status: 'approved' }, { status: 'uploaded' }]
      )
    ).toMatchObject({
      stage: 'digitizing',
      totalPages: 3,
      completedPages: 1,
      importedPages: 0,
    })
  })

  it('marks done when the session is closed or every page is imported after submit', () => {
    expect(
      derivePlatTracker(
        { status: 'closed', uploads_submitted_at: '2026-12-21T18:00:00.000Z' },
        [{ status: 'imported' }]
      )?.stage
    ).toBe('done')
    expect(
      derivePlatTracker(
        { status: 'active', uploads_submitted_at: '2026-12-21T18:00:00.000Z' },
        [{ status: 'imported' }, { status: 'imported' }]
      )?.stage
    ).toBe('done')
  })
})

describe('plat publish completion', () => {
  it('returns the session when imported pages remain and no uploaded, in-review, or approved pages are left', async () => {
    const { platPublishCompletion } = await import('../platPortal')
    expect(
      platPublishCompletion('sess-1', [
        { status: 'imported' },
        { status: 'imported' },
        { status: 'rejected' },
      ])
    ).toEqual({ sessionId: 'sess-1', importedPages: 2 })
    expect(
      platPublishCompletion('sess-1', [{ status: 'imported' }, { status: 'approved' }])
    ).toBeNull()
    expect(platPublishCompletion('sess-1', [{ status: 'uploaded' }])).toBeNull()
  })
})

describe('uploads_submitted_at toggle', () => {
  it('sets now when submitted and clears when reopened', () => {
    expect(nextUploadsSubmittedAt(true, '2026-12-21T18:00:00.000Z')).toBe(
      '2026-12-21T18:00:00.000Z'
    )
    expect(nextUploadsSubmittedAt(false, '2026-12-21T18:00:00.000Z')).toBeNull()
    expect(nextUploadsSubmittedAt(undefined, '2026-12-21T18:00:00.000Z')).toBeUndefined()
  })
})
