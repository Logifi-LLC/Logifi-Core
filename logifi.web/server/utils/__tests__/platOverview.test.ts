import { describe, expect, it } from 'vitest'
import { buildPlatJobGroups, platOpsSummary } from '../platOverview'

const PILOT = '11111111-1111-4111-8111-111111111111'
const WORKER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const SESSION = '22222222-2222-4222-8222-222222222222'

describe('plat admin job grouping', () => {
  it('groups active sessions by pilot with identity, counts, and upload link', () => {
    const jobs = buildPlatJobGroups({
      sessions: [
        {
          id: SESSION,
          user_id: PILOT,
          status: 'active',
          created_at: '2026-12-19T00:00:00.000Z',
          expires_at: '2026-12-26T00:00:00.000Z',
          token: 'tok_fictional',
          max_photos: 500,
          pilot_notes: 'Please start with the totals pages',
        },
      ],
      pages: [
        { user_id: PILOT, session_id: SESSION, assigned_worker_id: WORKER, status: 'uploaded' },
        { user_id: PILOT, session_id: SESSION, assigned_worker_id: WORKER, status: 'in_review' },
        {
          user_id: PILOT,
          session_id: SESSION,
          assigned_worker_id: null,
          status: 'approved',
          worker_corrections: { pageNote: 'Check date', rows: [{ note: 'Tail?' }] },
        },
      ],
      people: {
        [PILOT]: { name: 'Fictional Pilot', email: 'pilot@example.test' },
        [WORKER]: { name: 'Fictional Worker', email: 'worker@example.test' },
      },
      mobileUrlForToken: (token) => `https://example.test/plat-upload/${token}`,
    })

    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({
      userId: PILOT,
      pilotName: 'Fictional Pilot',
      pilotEmail: 'pilot@example.test',
    })
    expect(jobs[0]?.sessions[0]).toMatchObject({
      id: SESSION,
      mobileUrl: 'https://example.test/plat-upload/tok_fictional',
      assignedWorkerId: WORKER,
      assignedWorkerName: 'Fictional Worker',
      counts: {
        uploaded: 1,
        extracted: 0,
        in_review: 1,
        approved: 1,
        imported: 0,
        rejected: 0,
        total: 3,
      },
      notesCount: 1,
      billableSpreads: 3,
      pilotNotes: 'Please start with the totals pages',
    })
    expect(platOpsSummary(jobs)).toEqual({
      activeJobs: 1,
      pagesWaiting: 2,
      approvedReady: 1,
    })
  })

  it('falls back to email when the pilot name is missing', () => {
    const jobs = buildPlatJobGroups({
      sessions: [
        {
          id: SESSION,
          user_id: PILOT,
          status: 'active',
          created_at: '2026-12-19T00:00:00.000Z',
          expires_at: '2026-12-26T00:00:00.000Z',
          token: 'tok_fictional',
          max_photos: 500,
        },
      ],
      pages: [],
      people: { [PILOT]: { name: null, email: 'pilot@example.test' } },
      mobileUrlForToken: (token) => token,
    })
    expect(jobs[0]?.pilotName).toBe('pilot@example.test')
  })

  it('counts a left and right pair as one billable spread', () => {
    const jobs = buildPlatJobGroups({
      sessions: [
        {
          id: SESSION,
          user_id: PILOT,
          status: 'active',
          created_at: '2026-12-19T00:00:00.000Z',
          expires_at: '2026-12-26T00:00:00.000Z',
          token: 'tok_fictional',
          max_photos: 500,
        },
      ],
      pages: [
        {
          id: 'left-1',
          user_id: PILOT,
          session_id: SESSION,
          assigned_worker_id: null,
          page_number: 1,
          spread_number: 1,
          page_side: 'left',
          status: 'uploaded',
        },
        {
          id: 'right-1',
          user_id: PILOT,
          session_id: SESSION,
          assigned_worker_id: null,
          page_number: 2,
          spread_number: 1,
          page_side: 'right',
          status: 'uploaded',
        },
      ],
      people: { [PILOT]: { name: 'Fictional Pilot', email: 'pilot@example.test' } },
      mobileUrlForToken: (token) => token,
    })
    expect(jobs[0]?.sessions[0]?.counts.total).toBe(2)
    expect(jobs[0]?.sessions[0]?.billableSpreads).toBe(1)
  })

  it('attaches other documents to the active session without affecting page counts', () => {
    const jobs = buildPlatJobGroups({
      sessions: [
        {
          id: SESSION,
          user_id: PILOT,
          status: 'active',
          created_at: '2026-12-19T00:00:00.000Z',
          expires_at: '2026-12-26T00:00:00.000Z',
          token: 'tok_fictional',
          max_photos: 500,
        },
      ],
      pages: [
        { user_id: PILOT, session_id: SESSION, assigned_worker_id: null, status: 'uploaded' },
      ],
      documents: [
        {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          session_id: SESSION,
          file_name: 'foreflight.csv',
          mime_type: 'text/csv',
          size_bytes: 1200,
          pilot_note: 'Combine with photos',
          created_at: '2026-12-22T00:00:00.000Z',
        },
      ],
      people: { [PILOT]: { name: 'Fictional Pilot', email: 'pilot@example.test' } },
      mobileUrlForToken: (token) => token,
    })
    expect(jobs[0]?.sessions[0]?.counts.total).toBe(1)
    expect(jobs[0]?.sessions[0]?.documents).toHaveLength(1)
    expect(jobs[0]?.sessions[0]?.documents[0]?.fileName).toBe('foreflight.csv')
  })
})
