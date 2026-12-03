import { describe, expect, it } from 'vitest'
import { diffPartnerFlights, reviewFieldChanges } from '../flightDiff'
import type { PartnerFlightSnapshot } from '../flightModel'
import { parsePartnerFlights } from '../flightSchema'

const TODAY = '2026-03-15'

function flight(overrides: Record<string, unknown> = {}): PartnerFlightSnapshot {
  const parsed = parsePartnerFlights(
    {
      externalId: 'nw-leg-1001',
      date: TODAY,
      role: 'PIC',
      aircraftCategoryClass: 'AMEL',
      aircraftMakeModel: 'E175',
      registration: 'N1415L',
      departure: 'KORD',
      destination: 'KMDW',
      route: 'KORD DCT KMDW',
      remarks: 'Trip 1001',
      flightTime: { total: 2.2, pic: 2.2 },
      oooi: { out: '1415', off: '1425', on: '1615', in: '1625', isZulu: true },
      performance: { dayLandings: 1, dayTakeoffs: 1 },
      ...overrides,
    },
    TODAY
  )
  if (!parsed.ok) throw new Error('fixture')
  return parsed.flights[0]!.snapshot
}

describe('partner flight diff', () => {
  it('shows block time and total changes and hides the fields that match', () => {
    const changes = diffPartnerFlights(
      flight(),
      flight({
        oooi: { out: '1430', off: '1425', on: '1615', in: '1700', isZulu: true },
        flightTime: { total: 2.5, pic: 2.2 },
      })
    )
    expect(changes).toEqual([
      { field: 'out', label: 'Out', yours: '1415Z', theirs: '1430Z' },
      { field: 'in', label: 'In', yours: '1625Z', theirs: '1700Z' },
      { field: 'total', label: 'Total', yours: '2.2', theirs: '2.5' },
    ])
  })

  it('treats clock formatting and empty time buckets as the same value', () => {
    const changes = diffPartnerFlights(
      flight({ oooi: { out: '14:15', off: '14:25', on: '16:15', in: '16:25', isZulu: true } }),
      flight({ flightTime: { total: 2.2, pic: 2.2, sic: 0, night: 0 } })
    )
    expect(changes).toEqual([])
  })

  it('shows a zulu change, landings, role, and remarks', () => {
    const changes = diffPartnerFlights(
      flight(),
      flight({
        oooi: { out: '1415', off: '1425', on: '1615', in: '1625', isZulu: false },
        role: 'SIC',
        remarks: 'Block revised',
        performance: { dayLandings: 2, nightLandings: 1, approaches: [{ type: 'ILS', count: 1 }] },
        flightConditions: ['ifr', 'nightVfr'],
        picName: 'Alex Kim',
        sicName: 'Jordan Hale',
      })
    )
    expect(changes.map((change) => change.field)).toEqual([
      'out',
      'off',
      'on',
      'in',
      'dayTakeoffs',
      'dayLandings',
      'nightLandings',
      'approaches',
      'role',
      'picName',
      'sicName',
      'remarks',
      'flightConditions',
    ])
    expect(changes.find((change) => change.field === 'out')).toMatchObject({ yours: '1415Z', theirs: '1415' })
    expect(changes.find((change) => change.field === 'approaches')?.theirs).toBe('ILS 1')
    expect(changes.find((change) => change.field === 'flightConditions')?.theirs).toBe('IFR, Night')
  })

  it('covers the rest of the partner snapshot', () => {
    const changes = diffPartnerFlights(
      flight(),
      flight({
        date: '2026-03-14',
        registration: 'N999ZZ',
        aircraftMakeModel: 'B738',
        aircraftCategoryClass: 'ASEL',
        flightNumber: 'NW100',
        departure: 'KJFK',
        destination: 'KBOS',
        route: 'KJFK MERIT KBOS',
        categoryClassTime: 1.4,
        tags: ['IPC'],
        logbookType: 'simulator',
        originalEntryDate: '2026-03-01T00:00:00.000Z',
        trainingElements: 'Holds',
        trainingInstructor: 'Jordan Hale',
        instructorCertificate: 'CFI-1',
        flightTime: { total: 2.2, pic: 1.0, sic: 1.2, night: 0.4, actualInstrument: 0.3 },
        performance: { dayLandings: 1, dayTakeoffs: 1, approachCount: 2, approachType: 'RNAV' },
      })
    )
    const byField = Object.fromEntries(changes.map((change) => [change.field, change]))
    expect(byField.date).toMatchObject({ yours: '2026-03-15', theirs: '2026-03-14' })
    expect(byField.registration).toMatchObject({ theirs: 'N999ZZ' })
    expect(byField.aircraftMakeModel).toMatchObject({ label: 'Type', theirs: 'B738' })
    expect(byField.departure).toMatchObject({ label: 'From', theirs: 'KJFK' })
    expect(byField.destination).toMatchObject({ label: 'To', theirs: 'KBOS' })
    expect(byField.route).toMatchObject({ theirs: 'KJFK MERIT KBOS' })
    expect(byField.pic).toMatchObject({ yours: '2.2', theirs: '1.0' })
    expect(byField.sic).toMatchObject({ yours: '', theirs: '1.2' })
    expect(byField.categoryClassTime).toMatchObject({ theirs: '1.4' })
    expect(byField.approaches).toMatchObject({ theirs: 'RNAV 2' })
    expect(byField.tags).toMatchObject({ theirs: 'IPC' })
    expect(byField.logbookType).toMatchObject({ yours: 'Flight', theirs: 'Simulator' })
    expect(byField.originalEntryDate).toMatchObject({ theirs: '2026-03-01 00:00:00Z' })
    expect(byField.trainingInstructor).toMatchObject({ theirs: 'Jordan Hale' })
  })

  it('ignores external id and reports no differences for an identical payload', () => {
    const current = flight()
    const proposed = flight()
    proposed.externalId = 'other-leg'
    expect(diffPartnerFlights(current, proposed)).toEqual([])
  })

  it('keeps multi-candidate duplicate reviews on the summary', () => {
    const current = flight()
    const proposed = flight({ remarks: 'Changed' })
    expect(reviewFieldChanges('heuristic_duplicate', ['a', 'b'], current, proposed)).toBeNull()
    expect(reviewFieldChanges('heuristic_duplicate', ['a'], current, proposed)?.map((change) => change.field)).toEqual(['remarks'])
    expect(reviewFieldChanges('partner_update', [], current, proposed)?.map((change) => change.field)).toEqual(['remarks'])
    expect(reviewFieldChanges('partner_update', [], null, proposed)).toBeNull()
  })
})
