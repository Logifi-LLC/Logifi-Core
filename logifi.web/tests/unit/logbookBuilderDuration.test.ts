import { describe, expect, it } from 'vitest'
import { gridToEntries } from '../../app/composables/useLogbookBuilderImport'
import { buildLogTenFlightEntity, buildLogTenFlightKeys } from '../../app/utils/logtenHandoff'
import type { BuilderColumn, BuilderRow } from '../../app/utils/logbookBuilderTypes'

describe('logbook builder import durations', () => {
  it('parses H:MM flight time and leaves landing counts whole', () => {
    const columns: BuilderColumn[] = [
      { id: 'date', fieldKey: 'date', label: 'Date', order: 0 },
      { id: 'ident', fieldKey: 'identification', label: 'Ident', order: 1 },
      { id: 'from', fieldKey: 'departure', label: 'From', order: 2 },
      { id: 'to', fieldKey: 'destination', label: 'To', order: 3 },
      { id: 'total', fieldKey: 'total', label: 'Total', order: 4 },
      { id: 'pic', fieldKey: 'pic', label: 'PIC', order: 5 },
      { id: 'ldg', fieldKey: 'dayLandings', label: 'Day Ldg', order: 6 },
    ]
    const rows: BuilderRow[] = [
      {
        cells: {
          date: '2024-06-13',
          ident: 'N172SP',
          from: 'KIND',
          to: 'KORD',
          total: '0:48',
          pic: '1:17',
          ldg: '2',
        },
      },
    ]

    const [entry] = gridToEntries({ columns, rows })
    expect(entry?.flightTime.total).toBe(0.8)
    expect(entry?.flightTime.pic).toBe(1.3)
    expect(entry?.performance.dayLandings).toBe(2)
  })

  it('keeps the rolled year after a Dec→Jan rollover on a locked page', () => {
    const columns: BuilderColumn[] = [
      { id: 'date', fieldKey: 'date', label: 'Date', order: 0 },
      { id: 'total', fieldKey: 'total', label: 'Total', order: 1 },
    ]
    const rows: BuilderRow[] = ['12/28', '1/31', '2/1', '2/5'].map((date) => ({
      cells: { date, total: '1.0' },
    }))

    const dates = gridToEntries({ columns, rows, defaultYear: 2023 }).map((e) => e.date)
    expect(dates).toEqual(['2023-12-28', '2024-01-31', '2024-02-01', '2024-02-05'])
  })

  const durationColumns: BuilderColumn[] = [
    { id: 'date', fieldKey: 'date', label: 'Date', order: 0 },
    { id: 'ident', fieldKey: 'identification', label: 'Ident', order: 1 },
    { id: 'from', fieldKey: 'departure', label: 'From', order: 2 },
    { id: 'to', fieldKey: 'destination', label: 'To', order: 3 },
    { id: 'total', fieldKey: 'total', label: 'Total', order: 4 },
    { id: 'pic', fieldKey: 'pic', label: 'PIC', order: 5 },
  ]

  it('exactImportDurations preserves H:MM minutes for LogTen without changing default import', () => {
    const rows: BuilderRow[] = [
      {
        cells: {
          date: '2024-06-13',
          ident: 'N172SP',
          from: 'KIND',
          to: 'KORD',
          total: '1:23',
          pic: '0:20',
        },
      },
    ]

    const [defaultEntry] = gridToEntries({ columns: durationColumns, rows })
    expect(defaultEntry?.flightTime.total).toBe(1.4)
    expect(defaultEntry?.flightTime.pic).toBe(0.3)

    const [exactEntry] = gridToEntries({
      columns: durationColumns,
      rows,
      exactImportDurations: true,
    })
    expect(exactEntry?.flightTime.total).toBeCloseTo(1 + 23 / 60, 8)
    expect(exactEntry?.flightTime.pic).toBeCloseTo(20 / 60, 8)

    const entity = buildLogTenFlightEntity(exactEntry!)
    expect(entity.flight_totalTime).toBe('1:23')
    expect(entity.flight_pic).toBe('0:20')
  })

  it('exactImportDurations keeps decimal tenths as equivalent H:MM and stable flight_key', () => {
    const rows: BuilderRow[] = [
      {
        cells: {
          date: '2024-01-15',
          ident: 'N12345',
          from: 'KPHX',
          to: 'KSDL',
          total: '1.5',
        },
      },
    ]
    const [entry] = gridToEntries({
      columns: durationColumns,
      rows,
      exactImportDurations: true,
    })
    expect(entry?.flightTime.total).toBe(1.5)
    const entity = buildLogTenFlightEntity(entry!)
    expect(entity.flight_totalTime).toBe('1:30')
    expect(buildLogTenFlightKeys([entry!])[0]).toBe(
      'digifi-2024-01-15|N12345|KPHX|KSDL|1:30',
    )
  })

  it('exactImportDurations handles H+MM and simulator totals', () => {
    const columns: BuilderColumn[] = [
      ...durationColumns.slice(0, 4),
      { id: 'sim', fieldKey: 'simulator', label: 'Sim', order: 4 },
      { id: 'total', fieldKey: 'total', label: 'Total', order: 5 },
    ]
    const rows: BuilderRow[] = [
      {
        cells: {
          date: '2024-06-01',
          ident: 'N123',
          from: 'KPHX',
          to: 'KPHX',
          sim: 'FTD',
          total: '1+30',
        },
      },
    ]
    const [entry] = gridToEntries({ columns, rows, exactImportDurations: true })
    expect(entry?.logbookType).toBe('simulator')
    expect(entry?.flightTime.total).toBe(1.5)
    const entity = buildLogTenFlightEntity(entry!)
    expect(entity.flight_totalTime).toBeUndefined()
    expect(entity.flight_simulator).toBe('1:30')
    expect(entity.flight_type).toBe(3)
  })

  it('formats zero-minute LogTen durations as 0:00', () => {
    const columns: BuilderColumn[] = durationColumns.slice(0, 5)
    const rows: BuilderRow[] = [
      {
        cells: {
          date: '2024-06-13',
          ident: 'N172SP',
          from: 'KIND',
          to: 'KORD',
          total: '0:00',
        },
      },
    ]
    const [entry] = gridToEntries({ columns, rows, exactImportDurations: true })
    expect(entry?.flightTime.total).toBe(0)
    expect(buildLogTenFlightEntity(entry!).flight_totalTime).toBe('0:00')
  })
})

