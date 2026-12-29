import { describe, expect, it } from 'vitest'
import { guestSignHoursFromFlightTime } from '../guestSign'

describe('guestSignHoursFromFlightTime', () => {
  it('returns dual and total so a guest can see the numbers they sign', () => {
    expect(guestSignHoursFromFlightTime({ dual: 1.2, total: 1.5, pic: 0.3 })).toEqual({
      dual: 1.2,
      total: 1.5,
    })
  })

  it('returns null hours when flight time is missing or not numeric', () => {
    expect(guestSignHoursFromFlightTime(null)).toEqual({ dual: null, total: null })
    expect(guestSignHoursFromFlightTime({})).toEqual({ dual: null, total: null })
    expect(guestSignHoursFromFlightTime({ dual: 'x', total: 2 })).toEqual({
      dual: null,
      total: 2,
    })
  })
})
