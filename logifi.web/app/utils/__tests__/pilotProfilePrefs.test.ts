import { describe, expect, it, beforeEach } from 'vitest'
import { readScopedPilotProfileTimeDisplay } from '../pilotProfilePrefs'
import { ACCOUNT_SCOPED_STORAGE_KEYS, scopedKey } from '../userScopedStorage'

describe('readScopedPilotProfileTimeDisplay', () => {
  const userId = 'user-offline-totals'

  beforeEach(() => {
    localStorage.clear()
  })

  it('returns auto when no pilot profile is stored', () => {
    expect(readScopedPilotProfileTimeDisplay(userId)).toBe('auto')
  })

  it('reads timeDisplay from scoped pilot profile JSON', () => {
    localStorage.setItem(
      scopedKey(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId),
      JSON.stringify({ timeDisplay: 'decimal', fullName: 'Test Pilot' })
    )
    expect(readScopedPilotProfileTimeDisplay(userId)).toBe('decimal')
  })

  it('falls back to auto for invalid JSON', () => {
    localStorage.setItem(
      scopedKey(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId),
      'not-json'
    )
    expect(readScopedPilotProfileTimeDisplay(userId)).toBe('auto')
  })
})