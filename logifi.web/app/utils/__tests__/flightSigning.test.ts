import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  importedEntryBlocksElectronicSign,
  matchesPendingInstructorInbox,
  partnerUnsignedDraftLabel,
  requiresInstructorSignature,
} from '../flightSigning'
import type { FlightTimeBreakdown } from '../logbookTypes'

const dualTime = (dual: number): FlightTimeBreakdown =>
  ({
    dual,
    total: dual,
  }) as FlightTimeBreakdown

describe('requiresInstructorSignature', () => {
  it('requires signature when dual received > 0', () => {
    expect(requiresInstructorSignature({ flightTime: dualTime(1.2) })).toBe(true)
  })

  it('does not require signature when dual is 0', () => {
    expect(requiresInstructorSignature({ flightTime: dualTime(0) })).toBe(false)
  })

  it('skips signing for imported entries even with dual time', () => {
    expect(
      requiresInstructorSignature({ flightTime: dualTime(2), isImported: true })
    ).toBe(false)
  })

  it('skips signing for void amendments', () => {
    expect(
      requiresInstructorSignature({ flightTime: dualTime(2), isVoid: true })
    ).toBe(false)
  })

  it('requires a signature for a partner lesson with dual received', () => {
    expect(
      requiresInstructorSignature({
        flightTime: dualTime(1.3),
        isImported: true,
        importSource: 'partner:northwind',
      })
    ).toBe(true)
  })

  it('does not require a signature for a partner flight with no dual', () => {
    expect(
      requiresInstructorSignature({
        flightTime: dualTime(0),
        isImported: true,
        importSource: 'partner:northwind',
      })
    ).toBe(false)
  })

  it('still skips CSV and paper imports, including when import source is omitted', () => {
    expect(
      requiresInstructorSignature({
        flightTime: dualTime(2),
        isImported: true,
        importSource: 'csv',
      })
    ).toBe(false)
    expect(
      requiresInstructorSignature({
        flightTime: dualTime(2),
        isImported: true,
        importSource: 'paper',
      })
    ).toBe(false)
    expect(
      requiresInstructorSignature({ flightTime: dualTime(2), isImported: true })
    ).toBe(false)
  })

  it('does not require a signature for a void partner lesson', () => {
    expect(
      requiresInstructorSignature({
        flightTime: dualTime(1.3),
        isImported: true,
        isVoid: true,
        importSource: 'partner:northwind',
      })
    ).toBe(false)
  })

  it('labels a partner draft without treating the slug as HTML', () => {
    expect(partnerUnsignedDraftLabel('partner:northwind')).toBe(
      'Unsigned draft from Northwind. Sign in Logifi.'
    )
    expect(partnerUnsignedDraftLabel('csv')).toBeNull()
    expect(partnerUnsignedDraftLabel('partner:<script>')).toBeNull()
  })

  it('includes a partner lesson in the instructor inbox filter', () => {
    const instructorId = '66666666-6666-4666-8666-666666666666'
    const row = {
      signaturePending: true,
      pendingInstructorId: instructorId,
      signed: false,
      isImported: true,
      importSource: 'partner:northwind',
      flightTime: dualTime(1.3),
    }
    expect(requiresInstructorSignature(row)).toBe(true)
    expect(matchesPendingInstructorInbox(row, instructorId)).toBe(true)
    expect(matchesPendingInstructorInbox({ ...row, signed: true }, instructorId)).toBe(false)
    expect(matchesPendingInstructorInbox(row, '55555555-5555-4555-8555-555555555555')).toBe(false)
  })

  it('keeps the live inbox and PIN signer from skipping partner rows or accepting a student PIN', () => {
    const inbox = readFileSync(
      join(process.cwd(), 'supabase/migrations/20240101000067_substitute_cfi_relationships.sql'),
      'utf8'
    )
    const listStart = inbox.lastIndexOf('CREATE OR REPLACE FUNCTION list_pending_signatures_for_instructor()')
    const list = inbox.slice(listStart, inbox.indexOf('CREATE OR REPLACE FUNCTION get_pending_signature_entry', listStart))
    expect(list).toContain('le.signature_pending = true')
    expect(list).toContain('le.pending_instructor_id = v_caller')
    expect(list).toContain('flight_signatures')
    expect(list).not.toContain('is_imported')

    const pin = readFileSync(
      join(process.cwd(), 'supabase/migrations/20240101000080_flight_signature_cfi_identity.sql'),
      'utf8'
    )
    expect(pin).toContain('v_caller IS DISTINCT FROM p_instructor_id')
    expect(pin).not.toContain("'partner'")
  })
})

describe('importedEntryBlocksElectronicSign', () => {
  it('blocks paper and CSV imports from electronic signing', () => {
    expect(importedEntryBlocksElectronicSign(true, 'csv')).toBe(true)
    expect(importedEntryBlocksElectronicSign(true, 'paper')).toBe(true)
    expect(importedEntryBlocksElectronicSign(true, null)).toBe(true)
    expect(importedEntryBlocksElectronicSign(true, undefined)).toBe(true)
  })

  it('allows partner lesson drafts even when is_imported is true', () => {
    expect(importedEntryBlocksElectronicSign(true, 'partner:northwind')).toBe(false)
    expect(importedEntryBlocksElectronicSign(true, 'partner:acme-aviation')).toBe(false)
  })

  it('does not block hand-entered flights', () => {
    expect(importedEntryBlocksElectronicSign(false, null)).toBe(false)
    expect(importedEntryBlocksElectronicSign(false, 'partner:northwind')).toBe(false)
    expect(importedEntryBlocksElectronicSign(null, 'csv')).toBe(false)
  })
})
