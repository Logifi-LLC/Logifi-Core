import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  fetchFlightAwareActuals,
  resetFlightAwareClientStateForTests,
  selectMatchingFlight,
  setFlightAwareMinIntervalForTests,
} from '../flightAware'
import {
  readFlightLookupCache,
  setFlightLookupCacheStoreForTests,
  writeFlightLookupCache,
  type FlightLookupCacheRecord,
  type FlightLookupCacheStore,
} from '../flightLookupCache'

vi.mock('../flightAwareEnv', () => ({
  getFlightAwareEnv: () => ({
    apiKey: 'test-key',
    apiBase: 'https://aeroapi.flightaware.com/aeroapi',
  }),
}))

function memoryStore() {
  const rows = new Map<string, FlightLookupCacheRecord>()
  const keyOf = (key: {
    ident: string
    departureDate: string
    depAirport: string
    arrAirport: string
  }) => `${key.ident}|${key.departureDate}|${key.depAirport}|${key.arrAirport}`
  const store: FlightLookupCacheStore & { rows: Map<string, FlightLookupCacheRecord> } = {
    rows,
    async read(key) {
      return rows.get(keyOf(key)) ?? null
    },
    async write(record) {
      rows.set(keyOf(record), { ...record })
    },
  }
  return store
}

describe('flightAware expectedOutUtc shuttle turns', () => {
  beforeEach(() => {
    resetFlightAwareClientStateForTests()
    setFlightAwareMinIntervalForTests(0)
  })

  afterEach(() => {
    setFlightLookupCacheStoreForTests(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    resetFlightAwareClientStateForTests()
  })

  it('selects the leg closest to expected OUT among same-day same-route flights', () => {
    const date = '2026-08-04'
    const flights = [
      {
        ident: 'RPA1234',
        origin: { code_iata: 'BOS' },
        destination: { code_iata: 'LGA' },
        scheduled_out: `${date}T12:05:00Z`,
        actual_out: `${date}T12:08:00Z`,
        registration: 'N111SYN',
      },
      {
        ident: 'RPA1234',
        origin: { code_iata: 'BOS' },
        destination: { code_iata: 'LGA' },
        scheduled_out: `${date}T20:05:00Z`,
        actual_out: `${date}T20:10:00Z`,
        registration: 'N222SYN',
      },
    ]
    const leg2 = selectMatchingFlight(flights, date, 'BOS', 'LGA', `${date}T20:08:00Z`)
    expect(leg2?.registration).toBe('N222SYN')
    const leg1 = selectMatchingFlight(flights, date, 'BOS', 'LGA', `${date}T12:07:00Z`)
    expect(leg1?.registration).toBe('N111SYN')
  })

  it('ignores a final cache row when actual OUT is outside the 60 minute window', async () => {
    const store = memoryStore()
    setFlightLookupCacheStoreForTests(store)
    const date = '2026-08-04'
    await writeFlightLookupCache({
      ident: 'RPA1234',
      departureDate: date,
      depAirport: 'BOS',
      arrAirport: 'LGA',
      registration: 'N111SYN',
      aircraftType: 'E75L',
      actualOut: `${date}T12:08:00Z`,
      actualOff: null,
      actualOn: null,
      actualIn: `${date}T13:30:00Z`,
      scheduledOut: `${date}T12:05:00Z`,
      faFlightId: 'leg-1',
      source: 'flightaware',
      fetchedAt: '2026-08-05T00:00:00.000Z',
      isFinal: true,
    })

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        flights: [
          {
            ident: 'RPA1234',
            origin: { code_iata: 'BOS' },
            destination: { code_iata: 'LGA' },
            scheduled_out: `${date}T20:05:00Z`,
            actual_out: `${date}T20:10:00Z`,
            actual_in: `${date}T21:40:00Z`,
            registration: 'N222SYN',
            aircraft_type: 'E75L',
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchFlightAwareActuals(
      '1234',
      date,
      'BOS',
      'LGA',
      'RJET',
      `${date}T20:08:00Z`
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result?.registration).toBe('N222SYN')
    const row = await readFlightLookupCache({
      ident: 'RPA1234',
      departureDate: date,
      depAirport: 'BOS',
      arrAirport: 'LGA',
    })
    expect(row?.registration).toBe('N222SYN')
  })
})