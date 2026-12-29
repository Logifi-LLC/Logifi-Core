import { describe, expect, it } from 'vitest'
import { createEmptyFlightTime, createEmptyPerformance, type LogEntry } from '../../../../app/utils/logbookTypes'
import { calculateTotalsReport } from '../../../../app/utils/totalsReport'
import { __setAirportClientDbForTests } from '../../../../shared/airportClientDb'
import { loadAirportClientDbFixture } from '../../../../shared/__tests__/airportTestDb'
import { currencyFor, pageEndorsements, pageEntries, totalsFor, toPublicEntry, type EndorsementRow } from '../readLogbook'
import { decodeCursor, encodeCursor, parseReadQuery } from '../readQuery'

const AS_OF = '2026-12-07'
const PIC_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const NINE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const OTHER_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

function entry(overrides: Partial<LogEntry> & { id: string; date: string }): LogEntry {
  return {
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'Cessna 172S',
    registration: 'N123AB',
    flightNumber: null,
    departure: 'KORD',
    destination: 'KMDW',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: 'Pattern work for Alex Kim.',
    flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
    performance: createEmptyPerformance(),
    ...overrides,
  }
}

const book: LogEntry[] = [
  entry({
    id: NINE_ID,
    date: '2026-03-01',
    flightNumber: '9100',
    remarks: 'Line trip for Alex Kim.',
    importSource: 'flica',
    flightTime: { ...createEmptyFlightTime(), total: 1.2, pic: 1.2 },
  }),
  entry({
    id: PIC_ID,
    date: '2026-03-02',
    flightNumber: '214',
    route: 'KORD KMDW',
    flightTime: { ...createEmptyFlightTime(), total: 2, pic: 2 },
  }),
  entry({
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    date: '2026-03-03',
    role: 'SIC',
    flightNumber: '300',
    flightTime: { ...createEmptyFlightTime(), total: 3, sic: 3, pic: 0 },
  }),
]

describe('partner read query', () => {
  it('ignores a caller-supplied user id and rejects a bad date', () => {
    const parsed = parseReadQuery({ user_id: OTHER_USER, userId: OTHER_USER, from: '2026-01-01' })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(JSON.stringify(parsed.query)).not.toContain(OTHER_USER)
    expect(parsed.query.from).toBe('2026-01-01')
    expect(parseReadQuery({ from: '2026-13-40' }).ok).toBe(false)
    expect(parseReadQuery({ role: 'Captain' }).ok).toBe(false)
    expect(parseReadQuery({ excludeFlightNumberPrefix: '9*' }).ok).toBe(false)
  })

  it('accepts an integer limit from MCP and a numeric string from REST', () => {
    const asNumber = parseReadQuery({ limit: 5 })
    const asString = parseReadQuery({ limit: '5' })
    expect(asNumber.ok).toBe(true)
    expect(asString.ok).toBe(true)
    if (!asNumber.ok || !asString.ok) return
    expect(asNumber.query.limit).toBe(5)
    expect(asString.query.limit).toBe(5)
    const omitted = parseReadQuery({})
    expect(omitted.ok && omitted.query.limit).toBe(50)
    expect(parseReadQuery({ limit: 0 }).ok).toBe(false)
    expect(parseReadQuery({ limit: 101 }).ok).toBe(false)
    expect(parseReadQuery({ limit: 5.5 }).ok).toBe(false)
    expect(parseReadQuery({ limit: '0' }).ok).toBe(false)
    expect(parseReadQuery({ limit: '101' }).ok).toBe(false)
    expect(parseReadQuery({ limit: '5.5' }).ok).toBe(false)
  })

  it('round-trips a cursor and rejects a crafted one', () => {
    const cursor = encodeCursor('2026-03-02', PIC_ID)
    expect(decodeCursor(cursor)).toEqual({ date: '2026-03-02', id: PIC_ID })
    expect(decodeCursor(Buffer.from(`2026-03-02|${OTHER_USER.slice(0, 8)}`, 'utf8').toString('base64url'))).toBeNull()
  })
})

describe('partner read pages and totals', () => {
  it('filters PIC rows whose flight number starts with 9, then pages', () => {
    const later = entry({
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      date: '2026-03-04',
      flightNumber: '100',
      route: 'KORD KPWK',
    })
    const parsed = parseReadQuery({ role: 'PIC', excludeFlightNumberPrefix: '9', limit: '1' })
    if (!parsed.ok) throw new Error('query')
    const first = pageEntries([later, ...book], parsed.query)
    expect(first.entries).toHaveLength(1)
    expect(first.entries[0]?.id).toBe(later.id)
    expect(first.entries[0]?.flightNumber).toBe('100')
    expect(first.nextCursor).toBeTruthy()
    const cursor = decodeCursor(first.nextCursor || '')
    const second = pageEntries([later, ...book], { ...parsed.query, cursor })
    expect(second.entries.map((row) => row.id)).toEqual([PIC_ID])
    expect(second.entries[0]?.route).toBe('KORD KMDW')
    expect(second.nextCursor).toBeNull()

    const open = JSON.stringify(first.entries[0])
    expect(open).not.toContain('user_id')
    expect(open).not.toContain('importBatch')
    expect(open).not.toContain('dataHash')
  })

  it('does not resurrect a superseded row when an amendment is outside a role filter', () => {
    const original = entry({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
      date: '2026-05-01',
      role: 'PIC',
      flightTime: { ...createEmptyFlightTime(), total: 5, pic: 5 },
    })
    const amend = entry({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02',
      date: '2026-05-02',
      role: 'SIC',
      amendsEntryId: original.id,
      flightTime: { ...createEmptyFlightTime(), total: 5, sic: 5, pic: 0 },
    })
    const parsed = parseReadQuery({ role: 'PIC', window: 'all' })
    if (!parsed.ok) throw new Error('query')
    const report = totalsFor([original, amend], parsed.query, AS_OF)
    expect(report.grandTotal.airplane.pic).toBe(0)
    expect(report.includedCount).toBe(0)
  })

  it('does not pool night currency across simulator sessions and aircraft classes', () => {
    const sims = [1, 2, 3].map((n) =>
      entry({
        id: `11111111-1111-4111-8111-11111111111${n}`,
        date: '2026-09-29',
        logbookType: 'simulator',
        aircraftCategoryClass: 'FFS',
        aircraftMakeModel: 'CAE 7000 FFS',
        performance: { ...createEmptyPerformance(), nightLandings: 1 },
      })
    )
    const mix = ['ASEL', 'AMEL', 'HELI'].map((cls, n) =>
      entry({
        id: `22222222-2222-4222-8222-22222222222${n}`,
        date: '2026-09-29',
        aircraftCategoryClass: cls,
        performance: { ...createEmptyPerformance(), nightLandings: 1 },
      })
    )
    const night = currencyFor([...sims, ...mix], AS_OF).night
    expect(night.isCurrent).toBe(false)
  })

  it('uses calculateTotalsReport on the filtered entries', () => {
    const parsed = parseReadQuery({ role: 'PIC', excludeFlightNumberPrefix: '9', window: 'all' })
    if (!parsed.ok) throw new Error('query')
    const report = totalsFor(book, parsed.query, AS_OF)
    const direct = calculateTotalsReport(
      book.filter((row) => row.role === 'PIC' && !(row.flightNumber || '').startsWith('9')),
      'all',
      AS_OF
    )
    expect(report.grandTotal.airplane.pic).toBe(2)
    expect(report.grandTotal.airplane.pic).toBe(direct.grandTotal.airplane.pic)
    expect(report.includedCount).toBe(1)
  })

  it('zones a local KBNA-KLGA block through the server totals path', () => {
    // Server processes start with an empty shared catalog. The client fixture
    // is already loaded in this worker, so clear it and let totalsFor install
    // the static server catalog.
    __setAirportClientDbForTests(null)
    try {
      const leg = entry({
        id: '12121212-1212-4121-8121-121212121212',
        date: '2026-06-15',
        departure: 'KBNA',
        destination: 'KLGA',
        route: 'KBNA-KLGA',
        remarks: 'Synthetic local-clock leg.',
        flightTime: { ...createEmptyFlightTime(), total: 2.3, pic: 2.3 },
        oooi: { out: '1427', off: null, on: null, in: '1743', isZulu: false },
      })
      const parsed = parseReadQuery({ window: 'all' })
      if (!parsed.ok) throw new Error('query')
      const report = totalsFor([leg], parsed.query, '2026-06-15')
      expect(report.includedCount).toBe(1)
      expect(report.grandTotal.airplane.total).toBeCloseTo(136 / 60, 6)
    } finally {
      __setAirportClientDbForTests(loadAirportClientDbFixture())
    }
  })

  it('keeps a blank flight number when the prefix filter is set', () => {
    const blank = entry({ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', date: '2026-04-01', flightNumber: null })
    const parsed = parseReadQuery({ excludeFlightNumberPrefix: '9' })
    if (!parsed.ok) throw new Error('query')
    const page = pageEntries([blank, book[0]!], parsed.query)
    expect(page.entries.map((row) => row.id)).toEqual([blank.id])
  })

  it('builds a public entry without internal fields', () => {
    const row = toPublicEntry(book[1]!)
    expect(row).toMatchObject({
      id: PIC_ID,
      date: '2026-03-02',
      entryType: 'flight',
      simDevice: null,
      aircraft: 'Cessna 172S',
      tail: 'N123AB',
      times: { total: 2, pic: 2, ffs: null, ftd: null, atd: null },
      importSource: null,
    })
    expect(row).not.toHaveProperty('userId')
    expect(row).not.toHaveProperty('amendsEntryId')
  })

  it('marks an FFS simulator session and keeps session length on times.total', () => {
    const sim = entry({
      id: '99999999-9999-4999-8999-999999999999',
      date: '2026-03-10',
      logbookType: 'simulator',
      aircraftMakeModel: 'CAE 7000 FFS',
      registration: 'SIM1',
      flightTime: { ...createEmptyFlightTime(), total: 1.5, ffs: 1.5 },
    })
    const row = toPublicEntry(sim)
    expect(row.entryType).toBe('simulator')
    expect(row.simDevice).toBe('FFS')
    expect(row.times.total).toBe(1.5)
    expect(row.times.ffs).toBe(1.5)
    expect(row.times.ftd).toBeNull()
    expect(row.times.atd).toBeNull()
  })

  it('keeps exact hours and adds the clock string for an OOOI row', () => {
    const oooi = entry({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      date: '2026-03-03',
      flightTime: { ...createEmptyFlightTime(), total: 2.8667, pic: 2.8667 },
      oooi: { out: '1400', off: '1408', on: '1648', in: '1652', isZulu: true },
    })
    const row = toPublicEntry(oooi, 'auto')
    const block = 172 / 60
    expect(row.times.total).toBeCloseTo(block, 6)
    expect(row.times.pic).toBeCloseTo(block, 6)
    expect(row.timeDisplay.total?.display).toBe('2:52')
    expect(row.timeDisplay.total?.mode).toBe('clock')
    expect(row.timeDisplay.total?.hours).toBeCloseTo(block, 6)
    expect(toPublicEntry(oooi, 'decimal').timeDisplay.total?.display).toBe('2.8')

    const storedTenth = entry({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      date: '2026-03-04',
      flightTime: { ...createEmptyFlightTime(), total: 2.8, pic: 2.8, night: 0.4 },
      oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
    })
    const recovered = toPublicEntry(storedTenth, 'auto')
    expect(recovered.times.total).toBeCloseTo(block, 6)
    expect(recovered.times.pic).toBeCloseTo(block, 6)
    expect(recovered.times.night).toBe(0.4)
    expect(recovered.timeDisplay.total?.display).toBe('2:52')
  })

  it('shows clock block time when only Out and In are present', () => {
    const gate = entry({
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      date: '2026-03-05',
      flightTime: { ...createEmptyFlightTime(), total: 0.9, pic: 0.9, night: 0.2 },
      oooi: { out: '1200', off: null, on: null, in: '1254', isZulu: true },
    })
    const row = toPublicEntry(gate, 'auto')
    expect(row.times.total).toBeCloseTo(54 / 60, 6)
    expect(row.times.pic).toBeCloseTo(54 / 60, 6)
    expect(row.times.night).toBe(0.2)
    expect(row.timeDisplay.total?.display).toBe('0:54')
    expect(row.timeDisplay.total?.mode).toBe('clock')
  })
})

describe('partner currency and endorsements', () => {
  it('returns night, flight review, and instrument currency without logbook rows', () => {
    const currency = currencyFor(book, AS_OF)
    const body = JSON.stringify(currency)
    expect(currency.night).toBeTruthy()
    expect(currency.flightReview.status).toBe('missing')
    expect(currency.instrument).toBeTruthy()
    expect(body).not.toContain('Alex Kim')
    expect(body).not.toContain(PIC_ID)
    expect(body).not.toContain('qualifyingEntries')
  })

  it('pages the owner endorsements and drops another student', () => {
    const rows: EndorsementRow[] = [
      {
        id: PIC_ID,
        student_id: '11111111-1111-4111-8111-111111111111',
        title: 'A.6 Solo flight',
        template_code: 'A.6',
        regulation_refs: '61.87(n)',
        status: 'signed',
        rendered_body: 'I certify that Alex Kim has received the required training.',
        signed_at: '2026-03-02T00:00:00.000Z',
        expires_at: null,
        import_source: null,
        created_at: '2026-03-02T00:00:00.000Z',
      },
      {
        id: NINE_ID,
        student_id: OTHER_USER,
        title: 'Other student',
        template_code: 'A.1',
        regulation_refs: '61.87',
        status: 'signed',
        rendered_body: 'Secret endorsement for someone else.',
        signed_at: null,
        expires_at: null,
        import_source: null,
        created_at: '2026-03-03T00:00:00.000Z',
      },
    ]
    const parsed = parseReadQuery({ from: '2026-03-01', to: '2026-03-31' })
    if (!parsed.ok) throw new Error('query')
    const page = pageEndorsements(rows, parsed.query, '11111111-1111-4111-8111-111111111111')
    expect(page.endorsements).toHaveLength(1)
    expect(page.endorsements[0]?.title).toBe('A.6 Solo flight')
    expect(JSON.stringify(page)).not.toContain('Secret endorsement')
    expect(JSON.stringify(page)).not.toContain('student_id')
  })
})
