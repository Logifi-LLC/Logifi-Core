import { describe, expect, it } from 'vitest'
import type { ApproachRecord, LogEntry } from '../../app/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../../app/utils/logbookTypes'
import {
  FOREFLIGHT_FLIGHT_HEADERS,
  LOGTEN_HEADERS,
  MYFLIGHTBOOK_HEADERS,
  mapEntryToForeFlightFlightRow,
  mapEntryToLogTenRow,
  mapEntryToMyFlightbookRow,
} from '../logbookDataBridge/exportMappers'
import {
  buildHeaderRowObject,
  exportToForeFlight,
  exportToMyFlightbook,
} from '../logbookDataBridge/exportService'
import { parseBridgeFile } from '../logbookDataBridge/fileParser'
import { ingestBridgeFile } from '../logbookDataBridge/importService'

/** Fictional flight. Never copy a real logbook into this repo. */
function fictionalEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'fiction-1',
    date: '2024-06-13',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'Cessna 172',
    registration: 'N9900F',
    flightNumber: null,
    departure: 'KAPA',
    destination: 'KCOS',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 },
    performance: { ...createEmptyPerformance(), dayLandings: 1 },
    flagged: false,
    ...overrides,
  } as LogEntry
}

function withApproaches(approaches: ApproachRecord[]): LogEntry {
  return fictionalEntry({
    performance: { ...createEmptyPerformance(), dayLandings: 1, approaches },
  })
}

const foreFlight = (entry: LogEntry) =>
  buildHeaderRowObject(FOREFLIGHT_FLIGHT_HEADERS, mapEntryToForeFlightFlightRow(entry))
const myFlightbook = (entry: LogEntry) =>
  buildHeaderRowObject(MYFLIGHTBOOK_HEADERS, mapEntryToMyFlightbookRow(entry))
const logTen = (entry: LogEntry) =>
  buildHeaderRowObject(LOGTEN_HEADERS, mapEntryToLogTenRow(entry))

const foreFlightApproaches = (entry: LogEntry) => {
  const row = foreFlight(entry)
  return [1, 2, 3, 4, 5, 6].map((slot) => row[`Approach${slot}`]).filter(Boolean)
}

const countOf = (cells: (string | undefined)[]) =>
  cells.reduce((sum, cell) => sum + Number(cell?.split(';')[0]), 0)

describe('ForeFlight and MyFlightbook export: approaches', () => {
  it('keeps an approach whose type was never written down', () => {
    const entry = withApproaches([
      { type: '', count: 2 },
      { type: 'ILS', count: 1 },
    ])
    expect(foreFlightApproaches(entry)).toEqual(['2;Unknown', '1;ILS'])
    expect(logTen(entry).flight_selectedApproach1).toBe('2;Unknown')
    expect(myFlightbook(entry).Approaches).toBe('3')
    expect(myFlightbook(entry)['Approach Name(s)']).toBe('1-ILS')
  })

  it('exports a bare approach count with no list behind it', () => {
    const entry = fictionalEntry({
      performance: { ...createEmptyPerformance(), approachCount: 3, approachType: null },
    })
    expect(foreFlightApproaches(entry)).toEqual(['3;Unknown'])
    expect(myFlightbook(entry).Approaches).toBe('3')
    expect(myFlightbook(entry)['Approach Name(s)']).toBe('')
  })

  it('does not invent an approach from a zero count', () => {
    const entry = withApproaches([{ type: 'ILS', count: 0 }])
    expect(foreFlightApproaches(entry)).toEqual([])
    expect(myFlightbook(entry)['Approach Name(s)']).toBe('')
  })

  it('writes approach types for MyFlightbook, not only the count', () => {
    const row = myFlightbook(withApproaches([
      { type: 'ILS', count: 2 },
      { type: 'RNAV', count: 1 },
    ]))
    expect(row.Approaches).toBe('3')
    expect(row['Approach Name(s)']).toBe('2-ILS, 1-RNAV')
  })

  it('uses only the six columns ForeFlight reads', () => {
    expect(FOREFLIGHT_FLIGHT_HEADERS.filter((header) => /^Approach\d+$/.test(header))).toHaveLength(6)
  })

  it('merges repeated types before running out of ForeFlight columns', () => {
    const cells = foreFlightApproaches(withApproaches([
      { type: 'ILS', count: 1 },
      { type: 'RNAV', count: 1 },
      { type: 'ILS', count: 1 },
      { type: 'VOR', count: 1 },
      { type: 'RNAV', count: 1 },
      { type: 'LOC', count: 1 },
      { type: 'ILS', count: 1 },
    ]))
    expect(cells).toEqual(['3;ILS', '2;RNAV', '1;VOR', '1;LOC'])
  })

  it('never loses a count when there are more types than columns', () => {
    const types = ['ILS', 'RNAV', 'VOR', 'LOC', 'NDB', 'LDA', 'SDF', 'GLS']
    const entry = withApproaches(types.map((type) => ({ type, count: 1 })))
    const cells = foreFlightApproaches(entry)
    expect(cells).toHaveLength(6)
    expect(cells[5]).toBe('3;LDA/SDF/GLS')
    expect(countOf(cells)).toBe(8)
    expect(logTen(entry).flight_selectedApproach8).toBe('1;GLS')
  })
})

describe('ForeFlight and MyFlightbook export: minutes', () => {
  it('returns every minute of the hour to the minute', () => {
    for (let minutes = 1; minutes < 60; minutes += 1) {
      const hours = 1 + minutes / 60
      const entry = fictionalEntry({
        flightTime: { ...createEmptyFlightTime(), total: hours, pic: hours, night: minutes / 60 },
      })
      const ff = foreFlight(entry)
      const mfb = myFlightbook(entry)
      for (const cell of [ff.TotalTime, ff.PIC, mfb['Total Flight Time'], mfb.PIC]) {
        expect(Math.round(Number(cell) * 60)).toBe(60 + minutes)
      }
      expect(Math.round(Number(ff.Night) * 60)).toBe(minutes)
      expect(Math.round(Number(mfb.Night) * 60)).toBe(minutes)
    }
  })

  it('keeps tenths readable and unused times blank', () => {
    const row = foreFlight(fictionalEntry())
    expect(row.TotalTime).toBe('1.5')
    expect(row.Night).toBe('')
    expect(myFlightbook(fictionalEntry()).Night).toBe('')
  })

  it('keeps a two minute time instead of rounding it to nothing', () => {
    const row = foreFlight(fictionalEntry({
      flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1, actualInstrument: 2 / 60 },
    }))
    expect(Math.round(Number(row.ActualInstrument) * 60)).toBe(2)
  })

  it('keeps simulator minutes', () => {
    const entry = fictionalEntry({
      logbookType: 'simulator',
      flightTime: { ...createEmptyFlightTime(), ffs: 2 + 20 / 60 },
    })
    expect(foreFlight(entry).SimulatedFlight).toBe('2.3333')
    expect(foreFlight(entry).TotalTime).toBe('')
  })
})

describe('ForeFlight and MyFlightbook files', () => {
  const entry = fictionalEntry({
    flightTime: { ...createEmptyFlightTime(), total: 1 + 23 / 60, pic: 1 + 23 / 60 },
    performance: {
      ...createEmptyPerformance(),
      dayLandings: 1,
      approaches: [
        { type: 'ILS', count: 2 },
        { type: 'RNAV', count: 1 },
      ],
    },
  })

  it('starts with the row ForeFlight requires, then titles both tables', () => {
    const lines = exportToForeFlight([entry]).content.split(/\r?\n/)
    expect(lines[0]).toBe(
      'ForeFlight Logbook Import,This row is required for importing into ForeFlight. Do not delete or modify.'
    )
    expect(lines).toContain('Aircraft Table')
    expect(lines[lines.indexOf('Flights Table') + 1]).toMatch(/^Date,AircraftID,/)
  })

  it('writes 1:23 to the file as 83 minutes', () => {
    const ff = parseBridgeFile(exportToForeFlight([entry]).content)
    expect(ff.source).toBe('foreflight')
    expect(ff.rows).toHaveLength(1)
    expect(Math.round(Number(ff.rows[0]?.TotalTime) * 60)).toBe(83)

    const mfb = parseBridgeFile(exportToMyFlightbook([entry]).content)
    expect(Math.round(Number(mfb.rows[0]?.['Total Flight Time']) * 60)).toBe(83)
  })

  it('comes back from a ForeFlight file with approaches intact', () => {
    const { entries } = ingestBridgeFile(exportToForeFlight([entry]).content)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.performance.approaches).toEqual([
      { type: 'ILS', count: 2 },
      { type: 'RNAV', count: 1 },
    ])
  })

  it('comes back from a MyFlightbook file with the approach count intact', () => {
    const { entries } = ingestBridgeFile(exportToMyFlightbook([entry]).content)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.performance.approachCount).toBe(3)
  })
})
