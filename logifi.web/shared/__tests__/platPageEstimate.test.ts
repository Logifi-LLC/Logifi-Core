import { describe, expect, it } from 'vitest'
import {
  PLAT_FLIGHT_HOURS_PER_LOG_PAGE,
  estimatePlatPagesFromFlightHours,
} from '../platPageEstimate'

describe('platPageEstimate', () => {
  it('uses about one page per ten flight hours', () => {
    expect(PLAT_FLIGHT_HOURS_PER_LOG_PAGE).toBe(10)
    expect(estimatePlatPagesFromFlightHours(1000)).toBe(100)
    expect(estimatePlatPagesFromFlightHours(250)).toBe(25)
    expect(estimatePlatPagesFromFlightHours(5)).toBe(1)
  })

  it('rejects invalid hours', () => {
    expect(estimatePlatPagesFromFlightHours(0)).toBeNull()
    expect(estimatePlatPagesFromFlightHours(-10)).toBeNull()
    expect(estimatePlatPagesFromFlightHours('')).toBeNull()
  })
})