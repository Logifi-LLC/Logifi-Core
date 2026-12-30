import { describe, expect, it } from 'vitest'
import { mapAirlineLegToFcvMappedEntry } from '../airlineLeg'
import type { FcvMappedEntry } from '../fcvMap'
import { mapFcvFlightToEntry } from '../fcvMap'
import {
  fcvMappedToMatchShape,
  findHeuristicMatchForFcvFlight,
  logEntryRowToExistingForDedup,
  logEntryRowToMatchShape,
  partitionFcvPreviewDuplicates,
} from '../fcvPreviewDuplicates'

function existingRow(
  overrides: {
    id: string
    date: string
    registration?: string
    departure?: string
    destination?: string
    flight_time?: unknown
    oooi?: unknown
    is_imported?: boolean
    import_source?: string | null
    fcv_flight_id?: string | null
    flight_number?: string | null
  }
) {
  return logEntryRowToExistingForDedup({
    registration: 'N12345',
    departure: 'KSEA',
    destination: 'KPDX',
    flight_time: { total: 1 },
    oooi: { out: '1000' },
    ...overrides,
  })
}

function flight(
  overrides: Partial<FcvMappedEntry> & Pick<FcvMappedEntry, 'fcv_flight_id' | 'date'>
): FcvMappedEntry {
  return {
    fcv_flight_id: overrides.fcv_flight_id,
    date: overrides.date,
    role: 'PIC',
    aircraft_category_class: 'AMEL',
    aircraft_make_model: 'B737',
    registration: 'N12345',
    departure: 'KSEA',
    destination: 'KPDX',
    flight_time: { total: 1.0 },
    oooi: { out: '1000', off: '1010', on: '1100', in: '1110' },
    ...overrides,
  }
}

describe('partitionFcvPreviewDuplicates', () => {
  it('returns empty partition when nothing matches', () => {
    const flights = [flight({ fcv_flight_id: 'new-1', date: '2026-04-17' })]
    const existingShapes = [
      existingRow({
        id: 'ex-1',
        date: '2026-04-16',
        registration: 'N99999',
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.alreadyImportedIndices).toEqual([])
    expect(part.heuristicDuplicateIndices).toEqual([])
    expect(part.duplicateIndices).toEqual([])
  })

  it('classifies exact fcv_flight_id hits as already imported, not heuristic', () => {
    const flights = [
      flight({
        fcv_flight_id: 'fcv-existing',
        date: '2026-04-16',
        registration: 'N12345',
        departure: 'KSEA',
        destination: 'KPDX',
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'ex-2',
        date: '2026-04-16',
      }),
    ]
    const part = partitionFcvPreviewDuplicates(
      flights,
      existingShapes,
      new Set(['fcv-existing'])
    )
    expect(part.alreadyImportedIndices).toEqual([0])
    expect(part.heuristicDuplicateIndices).toEqual([])
    expect(part.alreadyImportedFcvFlightIds).toEqual(['fcv-existing'])
    expect(part.duplicateFcvFlightIds).toEqual([])
  })

  it('uses heuristic when shape matches but fcv id is not already stored', () => {
    const flights = [
      flight({
        fcv_flight_id: 'fcv-brand-new',
        date: '2026-04-16',
        registration: 'N12345',
        departure: 'KSEA',
        destination: 'KPDX',
        oooi: { out: '1000' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'ex-2',
        date: '2026-04-16',
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.alreadyImportedIndices).toEqual([])
    expect(part.heuristicDuplicateIndices).toEqual([0])
    expect(part.duplicateFcvFlightIds).toEqual(['fcv-brand-new'])
  })

  it('handles mixed new, already-imported, and heuristic rows', () => {
    const flights = [
      flight({ fcv_flight_id: 'a', date: '2026-04-17', departure: 'KSEA', destination: 'KLAX' }),
      flight({ fcv_flight_id: 'b', date: '2026-04-16', departure: 'KSEA', destination: 'KPDX' }),
      flight({ fcv_flight_id: 'c', date: '2026-04-16', departure: 'KSEA', destination: 'KPDX' }),
    ]
    const existingShapes = [
      existingRow({
        id: 'ex-2',
        date: '2026-04-16',
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set(['b']))
    expect(part.alreadyImportedIndices).toEqual([1])
    expect(part.heuristicDuplicateIndices).toEqual([2])
    expect(part.duplicateIndices).toEqual([1, 2])
  })

  it('detects heuristic match when manual OOOI uses HH:MM and FC View uses HHMM', () => {
    const flights = [
      flight({
        fcv_flight_id: 'fcv-1',
        date: '2026-04-16',
        oooi: { out: '1430' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'manual-1',
        date: '2026-04-16',
        oooi: { out: '14:30' },
        is_imported: false,
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.heuristicDuplicateIndices).toEqual([0])
    expect(part.heuristicMatches[0]?.existingEntryId).toBe('manual-1')
    expect(part.heuristicMatches[0]?.isImported).toBe(false)
  })

  it('matches empty-tail FLICA row to logbook entry with N-number on same date/route', () => {
    const flights = [
      flight({
        fcv_flight_id: 'FLICA_20260812_4442_LGA',
        date: '2026-08-12',
        registration: '',
        departure: 'LGA',
        destination: 'RIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'log-1',
        date: '2026-08-12',
        registration: 'N12345',
        departure: 'KLGA',
        destination: 'KRIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.alreadyImportedIndices).toEqual([])
    expect(part.heuristicDuplicateIndices).toEqual([0])
    expect(part.heuristicMatches[0]?.existingEntryId).toBe('log-1')
  })

  it('keeps opposite same-day turn distinct (LGA-RIC vs RIC-LGA)', () => {
    const flights = [
      flight({
        fcv_flight_id: 'FLICA_20260812_4442_RIC',
        date: '2026-08-12',
        registration: '',
        departure: 'RIC',
        destination: 'LGA',
        flight_number: '4442',
        oooi: { out: '1310' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'log-1',
        date: '2026-08-12',
        registration: 'N12345',
        departure: 'KLGA',
        destination: 'KRIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.heuristicDuplicateIndices).toEqual([])
  })

  it('matches enriched FLICA row to logbook even when tail and actual OOOI differ', () => {
    const flights = [
      flight({
        fcv_flight_id: 'FLICA_20260812_4442_LGA',
        date: '2026-08-12',
        registration: 'N421YX',
        departure: 'LGA',
        destination: 'RIC',
        flight_number: '4442',
        oooi: { out: '1103' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'log-1',
        date: '2026-08-12',
        registration: '',
        departure: 'KLGA',
        destination: 'KRIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.alreadyImportedIndices).toEqual([])
    expect(part.heuristicDuplicateIndices).toEqual([0])
    expect(part.heuristicMatches[0]?.existingEntryId).toBe('log-1')
  })

  it('matches enriched FLICA row when logbook has a different N-number', () => {
    const flights = [
      flight({
        fcv_flight_id: 'FLICA_20260812_4442_LGA',
        date: '2026-08-12',
        registration: 'N421YX',
        departure: 'LGA',
        destination: 'RIC',
        flight_number: 'YX4442',
        oooi: { out: '1103' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'log-fcv',
        date: '2026-08-12',
        registration: 'N999AA',
        departure: 'KLGA',
        destination: 'KRIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.heuristicDuplicateIndices).toEqual([0])
    expect(part.heuristicMatches[0]?.existingEntryId).toBe('log-fcv')
  })

  it('keeps same-day same-route legs distinct when flight numbers differ', () => {
    const flights = [
      flight({
        fcv_flight_id: 'FLICA_20260812_5770_LGA',
        date: '2026-08-12',
        registration: 'N421YX',
        departure: 'LGA',
        destination: 'RIC',
        flight_number: '5770',
        oooi: { out: '1103' },
      }),
    ]
    const existingShapes = [
      existingRow({
        id: 'log-1',
        date: '2026-08-12',
        registration: 'N421YX',
        departure: 'KLGA',
        destination: 'KRIC',
        flight_number: '4442',
        oooi: { out: '1059' },
      }),
    ]
    const part = partitionFcvPreviewDuplicates(flights, existingShapes, new Set())
    expect(part.heuristicDuplicateIndices).toEqual([])
  })
})

describe('Zulu entry date shift and exact-id dedup', () => {
  it('treats a re-mapped Autofi leg as already imported by external flight id', () => {
    const mapped = mapAirlineLegToFcvMappedEntry({
      external_flight_id: 'FLICA_20260115_9901_BOS',
      import_source: 'flica_aerodatabox',
      flight_number: '9901',
      trip_number: 'T0000',
      role: 'PIC',
      dep_airport: 'BOS',
      arr_airport: 'LGA',
      scheduled_out_local: '2026-01-15 19:50:00',
      scheduled_in_local: '2026-01-15 21:30:00',
      actual_out_local: '2026-01-15 19:55:00',
      actual_in_local: '2026-01-15 21:30:00',
      fcv_tail_number: 'N900ZZ',
      fcv_aircraft_type: 'E75',
      crew: [],
      is_deadhead: false,
      block_minutes: 95,
    })
    expect(mapped.date).toBe('2026-01-16')
    const part = partitionFcvPreviewDuplicates(
      [mapped],
      [],
      new Set(['FLICA_20260115_9901_BOS'])
    )
    expect(part.alreadyImportedIndices).toEqual([0])
    expect(part.duplicateIndices).toEqual([0])
  })

  it('heuristic dedup still sees a row stored on the pre-fix local date', () => {
    const mapped = mapFcvFlightToEntry({
      fcv_flight_id: 'syn-fcv-bos-heuristic',
      flight_number: '9902',
      role: 'PIC',
      actual_out_local: '2026-01-15 19:55:00',
      actual_in_local: '2026-01-15 21:30:00',
      dep_airport_icao: 'KBOS',
      arr_airport_icao: 'KLGA',
      block: '0135',
      fcv_tail_number: 'N900ZZ',
      fcv_aircraft_type: 'E75',
    })
    expect(mapped.date).toBe('2026-01-16')
    const existing = [
      existingRow({
        id: 'log-old-local-date',
        date: '2026-01-15',
        registration: 'N900ZZ',
        departure: 'KBOS',
        destination: 'KLGA',
        flight_number: '9902',
        oooi: { out: '00:55', isZulu: true },
      }),
    ]
    const part = partitionFcvPreviewDuplicates([mapped], existing, new Set())
    expect(part.heuristicDuplicateIndices).toEqual([0])
  })
})

describe('fcvMappedToMatchShape', () => {
  it('maps oooi out and total from preview flight', () => {
    const f = flight({ fcv_flight_id: 'x', date: '2026-01-01' })
    expect(fcvMappedToMatchShape(f).oooiOut).toBe('1000')
    expect(fcvMappedToMatchShape(f).flightTimeTotal).toBe(1)
  })
})

describe('findHeuristicMatchForFcvFlight', () => {
  it('does not heuristic-match a different flight id from the same import source', () => {
    const eveningA = flight({
      fcv_flight_id: 'SYN_EVENING_A',
      import_source: 'flica_aerodatabox',
      date: '2026-04-16',
      flight_number: '9901',
      registration: 'N900ZZ',
      departure: 'KBOS',
      destination: 'KLGA',
      oooi: { out: '2355' },
    })
    const logged = [
      existingRow({
        id: 'log-evening-b',
        date: '2026-04-16',
        registration: 'N900ZZ',
        departure: 'KBOS',
        destination: 'KLGA',
        flight_number: '9901',
        is_imported: true,
        import_source: 'flica_aerodatabox',
        fcv_flight_id: 'SYN_EVENING_B',
        oooi: { out: '2355' },
      }),
    ]
    expect(findHeuristicMatchForFcvFlight(eveningA, logged)).toBeNull()
  })

  it('keeps a second same-route leg when the logged row has a different flight number', () => {
    const second = flight({ fcv_flight_id: 'fcv-4005', date: '2026-04-16', flight_number: '4005' })
    const logged = existingRow({ id: 'ex-4001', date: '2026-04-16', flight_number: '4001' })
    expect(findHeuristicMatchForFcvFlight(second, [logged])).toBeNull()
  })

  it('keeps second same-route leg when manual row has no flight number but different OUT', () => {
    const morning = flight({
      fcv_flight_id: 'fcv-5002',
      date: '2026-08-10',
      departure: 'KLGA',
      destination: 'KDCA',
      flight_number: '5002',
      oooi: { out: '08:00' },
    })
    const afternoon = flight({
      fcv_flight_id: 'fcv-5006',
      date: '2026-08-10',
      departure: 'KLGA',
      destination: 'KDCA',
      flight_number: '5006',
      oooi: { out: '16:00' },
    })
    const manual = existingRow({
      id: 'manual-1',
      date: '2026-08-10',
      departure: 'KLGA',
      destination: 'KDCA',
      oooi: { out: '12:00' },
    })
    const part = partitionFcvPreviewDuplicates([morning, afternoon], [manual], new Set())
    expect(part.heuristicDuplicateIndices).toEqual([])
  })

  it('matches numbered preview to manual row only when OUT times align', () => {
    const second = flight({
      fcv_flight_id: 'fcv-4005',
      date: '2026-04-16',
      flight_number: '4005',
      oooi: { out: '1000' },
    })
    const withoutNumber = existingRow({ id: 'ex-4001', date: '2026-04-16', oooi: { out: '10:00' } })
    expect(findHeuristicMatchForFcvFlight(second, [withoutNumber])?.id).toBe('ex-4001')
    const mismatch = existingRow({ id: 'ex-4002', date: '2026-04-16', oooi: { out: '14:00' } })
    expect(findHeuristicMatchForFcvFlight(second, [mismatch])).toBeNull()
  })
})
