import { describe, expect, it } from 'vitest'
import {
  PILOT_NOTE_MAX,
  PILOT_NOTES_MAX,
  canPilotDeletePlatPage,
  canPilotEditPlatPage,
  platPortalFlagsFromSessions,
  sanitizePilotNote,
  summarizePlatPortalPages,
} from '../platPortal'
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
