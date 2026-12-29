import { describe, expect, it } from 'vitest'
import { normalizeImportedEntry } from '../normalizeImportedEntry'

describe('normalizeImportedEntry LogTen totals', () => {
  it('keeps flight_totalTime when Out/In are present', async () => {
    const entry = await normalizeImportedEntry(
      {
        flight_flightDate: '2025-11-11',
        aircraft_aircraftID: 'N430YX',
        flight_from: 'KLGA',
        flight_to: 'KDCA',
        flight_totalTime: '4.7',
        flight_sic: '4.7',
        flight_actualDepartureTime: '10:00',
        flight_actualArrivalTime: '17:00',
      },
      'logten'
    )

    expect(entry).not.toBeNull()
    expect(entry!.flightTime.total).toBe(4.7)
    expect(entry!.flightTime.sic).toBe(4.7)
  })
})
