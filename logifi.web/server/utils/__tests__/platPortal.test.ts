import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  PILOT_NOTE_MAX,
  PILOT_NOTES_MAX,
  canPilotDeletePlatPage,
  canPilotEditPlatPage,
  pickPlatPortalSession,
  pickPlatSessionToReissue,
  platPortalFlagsFromSessions,
  platSessionReissuePatch,
  sanitizePilotNote,
  summarizePlatPortalPages,
} from '../platPortal'
import { PLAT_UPLOAD_SESSION_TTL_MS } from '../platUpload'
import { mapPlatRowToLogEntry, verifiedRowsForPage } from '../platPublish'

const NOW = Date.parse('2026-12-21T12:00:00.000Z')

describe('plat portal eligibility', () => {
  it('is false when the pilot has no upload sessions', () => {
    expect(platPortalFlagsFromSessions([], NOW)).toEqual({
      hasPlatPortal: false,
      hasActivePlatSession: false,
    })
  })

  it('opens the portal when any session exists and marks an unexpired active session', () => {
    expect(
      platPortalFlagsFromSessions(
        [{ status: 'closed', expires_at: '2026-12-28T00:00:00.000Z' }],
        NOW
      )
    ).toEqual({ hasPlatPortal: true, hasActivePlatSession: false })

    expect(
      platPortalFlagsFromSessions(
        [{ status: 'active', expires_at: '2026-12-28T00:00:00.000Z' }],
        NOW
      )
    ).toEqual({ hasPlatPortal: true, hasActivePlatSession: true })
  })

  it('does not treat an expired active session as active', () => {
    expect(
      platPortalFlagsFromSessions(
        [{ status: 'active', expires_at: '2026-12-20T00:00:00.000Z' }],
        NOW
      )
    ).toEqual({ hasPlatPortal: true, hasActivePlatSession: false })
  })
})

describe('plat portal page rules', () => {
  it('allows delete only while status is uploaded', () => {
    expect(canPilotDeletePlatPage('uploaded')).toBe(true)
    expect(canPilotDeletePlatPage('in_review')).toBe(false)
    expect(canPilotDeletePlatPage('approved')).toBe(false)
    expect(canPilotDeletePlatPage('imported')).toBe(false)
  })

  it('allows note and page number edits until the page is imported', () => {
    expect(canPilotEditPlatPage('uploaded')).toBe(true)
    expect(canPilotEditPlatPage('in_review')).toBe(true)
    expect(canPilotEditPlatPage('imported')).toBe(false)
  })

  it('trims notes and rejects values over the max length', () => {
    expect(sanitizePilotNote('  hello  ', PILOT_NOTES_MAX)).toEqual({ ok: true, value: 'hello' })
    expect(sanitizePilotNote('   ', PILOT_NOTE_MAX)).toEqual({ ok: true, value: null })
    expect(sanitizePilotNote('x'.repeat(PILOT_NOTE_MAX + 1), PILOT_NOTE_MAX).ok).toBe(false)
  })

  it('counts uploaded, in review, approved, and imported pages', () => {
    expect(
      summarizePlatPortalPages([
        { status: 'uploaded' },
        { status: 'in_review' },
        { status: 'approved' },
        { status: 'imported' },
        { status: 'extracted' },
      ])
    ).toEqual({
      uploaded: 1,
      in_review: 1,
      approved: 1,
      imported: 1,
      total: 5,
    })
  })
})

describe('plat publish isolation for pilot notes', () => {
  it('never copies session or page pilot notes into log_entries', () => {
    const page = {
      id: '33333333-3333-4333-8333-333333333333',
      user_id: '11111111-1111-4111-8111-111111111111',
      status: 'approved',
      worker_corrections: {
        pageNote: 'Internal page note',
        rows: [
          {
            date: '2024-06-15',
            aircraft_make_model: 'C172',
            registration: 'N000FICT',
            departure: 'KAAA',
            destination: 'KBBB',
            remarks: 'Night XC',
          },
        ],
      },
      ai_extracted: null,
      pilot_note: 'Please digitize the totals page too',
    }
    const insert = mapPlatRowToLogEntry({
      userId: page.user_id,
      pageId: page.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: verifiedRowsForPage(page)[0]!,
    })
    const serialized = JSON.stringify(insert)
    expect(insert?.remarks).toBe('Night XC')
    expect(serialized).not.toContain('Please digitize')
    expect(serialized).not.toContain('Internal page note')
    expect(insert).not.toHaveProperty('pilot_note')
    expect(insert).not.toHaveProperty('pilot_notes')
  })
})

describe('plat upload session reissue', () => {
  it('prefers the newest session that already has pages', () => {
    const emptyNewer = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      created_at: '2026-12-28T00:00:00.000Z',
      page_count: 0,
    }
    const withPages = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      created_at: '2026-12-20T00:00:00.000Z',
      page_count: 3,
    }
    expect(pickPlatSessionToReissue([emptyNewer, withPages])).toEqual(withPages)
  })

  it('breaks created_at ties with id and keeps a 7-day TTL', () => {
    const a = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      created_at: '2026-12-21T00:00:00.000Z',
      page_count: 1,
    }
    const b = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      created_at: '2026-12-21T00:00:00.000Z',
      page_count: 1,
    }
    expect(pickPlatSessionToReissue([a, b])).toEqual(b)
    expect(
      pickPlatPortalSession(
        [
          { ...a, status: 'active', expires_at: '2099-01-01T00:00:00.000Z' },
          { ...b, status: 'active', expires_at: '2099-01-01T00:00:00.000Z' },
        ],
        NOW
      )?.id
    ).toBe(b.id)
    const now = Date.parse('2026-12-21T12:00:00.000Z')
    expect(platSessionReissuePatch(now, 'token-1')).toEqual({
      token: 'token-1',
      status: 'active',
      expires_at: new Date(now + PLAT_UPLOAD_SESSION_TTL_MS).toISOString(),
    })
    expect(PLAT_UPLOAD_SESSION_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000)
  })

  it('extends an existing session instead of inserting a new empty one', () => {
    const source = readFileSync(resolve(__dirname, '../../api/plat/upload/session.post.ts'), 'utf8')
    const admin = readFileSync(resolve(__dirname, '../../../app/pages/admin/index.vue'), 'utf8')
    expect(source).toContain('pickPlatSessionToReissue')
    expect(source).toContain('platSessionReissuePatch')
    expect(source).toContain('extended: true')
    expect(admin).toContain('Upload link extended for')
  })
})
