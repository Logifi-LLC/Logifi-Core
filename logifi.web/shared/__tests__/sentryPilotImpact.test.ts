import { describe, expect, it } from 'vitest'
import {
  isPilotImpactHttpStatus,
  pickPilotImpactExtra,
  pilotImpactDedupeKey,
  shouldDedupePilotImpact,
} from '../sentryPilotImpact'

describe('sentryPilotImpact', () => {
  it('only keeps allow-listed extras', () => {
    expect(
      pickPilotImpactExtra({
        operation: 'insert',
        registration: 'N12345',
        remarks: 'secret',
        statusCode: 500,
      })
    ).toEqual({ operation: 'insert', statusCode: 500 })
  })

  it('treats 5xx as pilot-impact HTTP failures', () => {
    expect(isPilotImpactHttpStatus(500)).toBe(true)
    expect(isPilotImpactHttpStatus(502)).toBe(true)
    expect(isPilotImpactHttpStatus(401)).toBe(false)
    expect(isPilotImpactHttpStatus(402)).toBe(false)
  })

  it('dedupes within the window', () => {
    const map = new Map<string, number>()
    const key = pilotImpactDedupeKey(['sync_queue', 'permanent'])
    expect(shouldDedupePilotImpact(map, key, 0)).toBe(false)
    expect(shouldDedupePilotImpact(map, key, 1000)).toBe(true)
    expect(shouldDedupePilotImpact(map, key, 60 * 60 * 1000 + 1)).toBe(false)
  })
})