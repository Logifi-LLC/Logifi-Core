import { describe, expect, it } from 'vitest'
import { inferAirlineCodeFromFlightNumber } from '../acars-enrich.post'

describe('acars-enrich validation helpers', () => {
  it('infers RJET for RPA and YX flight numbers', () => {
    expect(inferAirlineCodeFromFlightNumber('RPA4460')).toBe('RJET')
    expect(inferAirlineCodeFromFlightNumber('YX1234')).toBe('RJET')
  })

  it('infers airline prefix for other operators', () => {
    expect(inferAirlineCodeFromFlightNumber('AA5770')).toBe('AA')
  })
})