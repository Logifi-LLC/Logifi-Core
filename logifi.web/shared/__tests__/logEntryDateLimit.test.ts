import { describe, expect, it } from 'vitest'
import {
  isLogEntryYmdWithinDbLimit,
  maxAllowedLogEntryYmd,
  scheduledLegsLeftOutMessage,
} from '../logEntryDateLimit'

describe('logEntryDateLimit', () => {
  it('allows UTC today and tomorrow, matching date <= CURRENT_DATE + 1', () => {
    const now = new Date('2026-12-29T18:00:00.000Z')
    expect(maxAllowedLogEntryYmd(now)).toBe('2026-12-30')
    expect(isLogEntryYmdWithinDbLimit('2026-12-29', now)).toBe(true)
    expect(isLogEntryYmdWithinDbLimit('2026-12-30', now)).toBe(true)
    expect(isLogEntryYmdWithinDbLimit('2026-12-31', now)).toBe(false)
  })

  it('rejects blank or non-ISO dates', () => {
    const now = new Date('2026-12-29T18:00:00.000Z')
    expect(isLogEntryYmdWithinDbLimit('', now)).toBe(false)
    expect(isLogEntryYmdWithinDbLimit('12/31/2026', now)).toBe(false)
    expect(isLogEntryYmdWithinDbLimit(null, now)).toBe(false)
  })
})

describe('scheduledLegsLeftOutMessage', () => {
  it('tells the pilot how many legs were left out', () => {
    expect(scheduledLegsLeftOutMessage(0)).toBeNull()
    expect(scheduledLegsLeftOutMessage(1)).toBe(
      '1 scheduled leg was left out because its date is after the allowed logbook date.'
    )
    expect(scheduledLegsLeftOutMessage(3)).toBe(
      '3 scheduled legs were left out because their dates are after the allowed logbook date.'
    )
  })
})
