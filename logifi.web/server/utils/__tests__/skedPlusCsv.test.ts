import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  parseSkedPlusCsv,
  parseSkedPlusCsvToPreview,
  stripSkedPlusEmployeePrefix,
} from '../skedPlusCsv'
import { SKYWEST_SKEDPLUS_IMPORT_SOURCE } from '../../../shared/skywest'
import { oooiBlockHoursFromMinutes } from '../../../shared/oooiClock'
import { importDedupDatesForMappedFlight } from '../fcvMap'
import { partitionFcvPreviewDuplicates } from '../fcvPreviewDuplicates'

const fixtureDir = dirname(fileURLToPath(import.meta.url))
const syntheticCsv = readFileSync(join(fixtureDir, 'fixtures', 'skedplus-synthetic.csv'), 'utf8')

describe('stripSkedPlusEmployeePrefix', () => {
  it('removes leading employee numbers', () => {
    expect(stripSkedPlusEmployeePrefix('000001 Jane Doe')).toBe('Jane Doe')
    expect(stripSkedPlusEmployeePrefix('000002 John Smith')).toBe('John Smith')
  })
})

describe('parseSkedPlusCsv', () => {
  const pilot = 'Jane Doe'
  const nowMs = Date.parse('2025-12-15T12:00:00.000Z')

  it('parses standard and star-prefixed flights with block-based times', () => {
    const { legs, stats } = parseSkedPlusCsv(syntheticCsv, { pilotFullName: pilot, nowMs })
    expect(stats.skippedNonFlight).toBeGreaterThanOrEqual(1)
    expect(stats.skippedFuture).toBe(1)
    expect(legs.length).toBeGreaterThanOrEqual(3)
    const star = legs.find((l) => l.flight_number === '6236')
    expect(star).toBeTruthy()
    expect(legs[0]?.fcv_tail_number).toBe('N100SW')
  })

  it('sets PIC/SIC from pilot name and strips employee ids from crew metadata', () => {
    const { flights } = parseSkedPlusCsvToPreview(syntheticCsv, {
      pilotFullName: pilot,
      nowMs,
    })
    const janeAsPic = flights.find((f) => f.flight_number === '6235')
    expect(janeAsPic?.role).toBe('PIC')
    const janeAsSic = flights.find((f) => f.flight_number === '5100')
    expect(janeAsSic?.role).toBe('SIC')
    for (const f of flights) {
      const crew = (f.import_metadata?.crew_listed as Array<{ name: string; employeeId?: string }>) ?? []
      for (const m of crew) {
        expect(m.employeeId).toBeUndefined()
        expect(m.name).not.toMatch(/^\d/)
      }
    }
  })

  it('uses Block not Credit for flight time (Block < Credit case)', () => {
    const { flights } = parseSkedPlusCsvToPreview(syntheticCsv, {
      pilotFullName: pilot,
      nowMs,
    })
    const leg = flights.find((f) => f.flight_number === '6235')
    const total = (leg?.flight_time as { total?: number })?.total
    expect(total).toBe(oooiBlockHoursFromMinutes(57))
  })

  it('does not fabricate OFF/ON from Depart/Arrive', () => {
    const { legs } = parseSkedPlusCsv(syntheticCsv, { pilotFullName: pilot, nowMs })
    const leg = legs.find((l) => l.flight_number === '6235')
    expect(leg?.actual_off_local).toBeNull()
    expect(leg?.actual_on_local).toBeNull()
    expect(leg?.actual_out_local).toMatch(/08:15/)
    expect(leg?.actual_in_local).toMatch(/09:12/)

    const { flights } = parseSkedPlusCsvToPreview(syntheticCsv, {
      pilotFullName: pilot,
      nowMs,
    })
    const preview = flights.find((f) => f.flight_number === '6235')
    expect(preview?.oooi?.off).toBeFalsy()
    expect(preview?.oooi?.on).toBeFalsy()
    expect(preview?.oooi?.out).toBeTruthy()
    expect(preview?.oooi?.in).toBeTruthy()
  })

  it('preserves exact block minutes in flight_time (not rounded tenths)', () => {
    const { flights } = parseSkedPlusCsvToPreview(syntheticCsv, {
      pilotFullName: pilot,
      nowMs,
    })
    const leg = flights.find((f) => f.flight_number === '6235')
    const minutes = (
      leg?.import_metadata as { airline_leg_raw?: { block_minutes?: number } } | undefined
    )?.airline_leg_raw?.block_minutes
    expect(minutes).toBe(57)
    const total = (leg?.flight_time as { total?: number })?.total
    expect(total).toBe(oooiBlockHoursFromMinutes(57))
    expect(total).not.toBe(Math.round((57 / 60) * 10) / 10)
  })

  it('handles overnight and DST spring-forward leg', () => {
    const { legs } = parseSkedPlusCsv(syntheticCsv, { pilotFullName: pilot, nowMs })
    const overnight = legs.find((l) => l.flight_number === '5100')
    expect(overnight?.scheduled_in_local).toMatch(/2025-12-03/)
    const dst = legs.find((l) => l.flight_number === '5101')
    expect(dst?.dep_airport).toBeTruthy()
    expect(dst?.arr_airport).toBeTruthy()
  })

  it('deduplicates by external flight id', () => {
    const duplicateRow =
      '\n6235,12/01/2025,CRJ,N100SW,ORD,PIA,08:15,09:12,00:57,01:05,000001 Jane Doe,000002 John Smith,'
    const { legs } = parseSkedPlusCsv(`${syntheticCsv}${duplicateRow}`, {
      pilotFullName: pilot,
      nowMs,
    })
    const ids = legs.filter((l) => l.flight_number === '6235')
    expect(ids.length).toBe(1)
  })

  it('maps preview rows for import deduplication pipeline', () => {
    const { flights } = parseSkedPlusCsvToPreview(syntheticCsv, {
      pilotFullName: pilot,
      nowMs,
    })
    expect(flights[0]?.import_source).toBe(SKYWEST_SKEDPLUS_IMPORT_SOURCE)
    expect(flights[0]?.fcv_flight_id).toMatch(/^SKW_/)
    const dup = partitionFcvPreviewDuplicates(flights, [], new Set())
    expect(dup.duplicateIndices).toEqual([])
    expect(importDedupDatesForMappedFlight(flights[0]!).length).toBeGreaterThan(0)
  })
})