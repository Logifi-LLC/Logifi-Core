import { describe, expect, it } from 'vitest'
import { isPartnerPilotEdited, isPartnerUniqueViolation } from '../flightDb'

describe('partner commit unique violations', () => {
  it('recognizes the flight-id unique index whether or not the code is attached', () => {
    expect(isPartnerUniqueViolation({ code: '23505', message: 'conflict' })).toBe(true)
    expect(
      isPartnerUniqueViolation({
        message: 'duplicate key value violates unique constraint "idx_log_entries_user_source_fcv_flight_id_unique"',
      })
    ).toBe(true)
    expect(isPartnerUniqueViolation({ code: 'P0001', message: 'partner_hash_unread' })).toBe(false)
    expect(isPartnerUniqueViolation(null)).toBe(false)
  })

  it('recognizes a partner_pilot_edited abort', () => {
    expect(isPartnerPilotEdited({ message: 'partner_pilot_edited' })).toBe(true)
    expect(isPartnerPilotEdited({ message: 'partner_hash_unread' })).toBe(false)
    expect(isPartnerPilotEdited(null)).toBe(false)
  })
})