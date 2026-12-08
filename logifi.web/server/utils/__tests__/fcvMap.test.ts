import { describe, expect, it } from 'vitest'
import {
  mapFcvFlightToEntry,
  parseFcvLocalDatetimeToHHMM,
  parseFcvBlockToHours,
  gateDurationHoursFromFcvLocalPair,
  resolveFcvBlockHours,
} from '../fcvMap'

describe('parseFcvLocalDatetimeToHHMM', () => {
  it('parses space-separated local datetime', () => {
    expect(parseFcvLocalDatetimeToHHMM('2026-04-01 07:30:00')).toBe('0730')
  })

  it('parses T-separated ISO-like local datetime', () => {
    expect(parseFcvLocalDatetimeToHHMM('2026-04-01T14:05:00')).toBe('1405')
  })

  it('pads single-digit hour', () => {
    expect(parseFcvLocalDatetimeToHHMM('2026-04-01 9:05:00')).toBe('0905')
  })

  it('returns null for invalid input', () => {
    expect(parseFcvLocalDatetimeToHHMM('')).toBeNull()
    expect(parseFcvLocalDatetimeToHHMM(null)).toBeNull()
    expect(parseFcvLocalDatetimeToHHMM('not-a-date')).toBeNull()
  })
})

describe('mapFcvFlightToEntry', () => {
  it('maps OOOI from actual with scheduled fallback for out/in', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: '1',
      role: 'PIC',
      actual_out_local: '2026-04-01 08:00:00',
      actual_off_local: '2026-04-01 08:12:00',
      actual_on_local: '2026-04-01 10:30:00',
      actual_in_local: '2026-04-01 10:45:00',
      scheduled_out_local: '2026-04-01 07:00:00',
      scheduled_in_local: '2026-04-01 09:00:00',
      dep_airport_icao: 'KSEA',
      arr_airport_icao: 'KPDX',
      block: '0135',
      fcv_tail_number: 'N123',
      fcv_aircraft_type: 'B737',
    })
    expect(e.oooi).toEqual({
      out: '15:00',
      off: '15:12',
      on: '17:30',
      in: '17:45',
      isZulu: true,
    })
    // Gate OUT→IN (08:00–10:45) wins over `block` HHMM so Total/XC match OOOI
    const total = 2.8
    expect(e.flight_time).toMatchObject({
      total,
      pic: total,
      crossCountry: total,
    })
    expect(e.flight_conditions).toEqual(['ifr', 'crossCountry'])
    expect(e.route).toBeNull()
    expect(e.remarks).toBeNull()
  })

  it('maps PIC flights with other crew as First Officer', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'pic-role',
      role: 'PIC',
      scheduled_out_local: '2026-04-01 07:00:00',
      dep_airport_icao: 'KSEA',
      arr_airport_icao: 'KPDX',
      block: '0100',
      crew: [
        { name: 'Me Pilot', role: 'PIC', is_me: true },
        { name: 'Jane Doe', role: 'SIC' },
      ],
    })
    expect(e.role).toBe('PIC')
    expect(e.flight_time).toMatchObject({ total: 1, pic: 1, crossCountry: 1 })
    expect((e.flight_time as Record<string, unknown>).sic).toBeUndefined()
    expect(e.training_elements).toBe('Jane Doe')
    expect(e.training_instructor).toBe('First Officer')
  })

  it('maps SIC flights with other crew as Captain and SIC time', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'sic-role',
      role: 'SIC',
      scheduled_out_local: '2026-04-01 07:00:00',
      dep_airport_icao: 'KSEA',
      arr_airport_icao: 'KPDX',
      block: '0100',
      crew_members: [
        { name: 'Me Pilot', role: 'SIC', is_me: true },
        { name: 'John Smith', role: 'PIC' },
      ],
    })
    expect(e.role).toBe('SIC')
    expect(e.flight_time).toMatchObject({ total: 1, sic: 1, crossCountry: 1 })
    expect((e.flight_time as Record<string, unknown>).pic).toBeUndefined()
    expect(e.training_elements).toBe('John Smith')
    expect(e.training_instructor).toBe('Captain')
  })

  it('maps FCV crew_list with CA/FO position codes', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'crew-list-ca-fo',
      role: 'PIC',
      scheduled_out_local: '2026-04-01 16:04:00',
      dep_airport_icao: 'KBUF',
      arr_airport_icao: 'KLGA',
      block: '0121',
      crew_list: [
        { position: 'CA', name: 'EXAMPLE, JANE', id: '900001' },
        { position: 'FO', name: 'ROE, RICHARD', id: '900004' },
      ],
    })
    expect(e.role).toBe('PIC')
    expect(e.flight_time).toMatchObject({
      total: 1 + 21 / 60,
      pic: 1 + 21 / 60,
      crossCountry: 1 + 21 / 60,
    })
    expect(e.training_elements).toBe('ROE, RICHARD')
    expect(e.training_instructor).toBe('First Officer')
  })

  it('does not guess PIC when FC View omits role', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'no-role',
      scheduled_out_local: '2026-04-01 07:00:00',
      dep_airport_icao: 'KSEA',
      arr_airport_icao: 'KPDX',
      block: '0100',
    })
    expect(e.role).toBe('')
    expect(e.flight_time).toMatchObject({ total: 1, crossCountry: 1 })
    expect((e.flight_time as Record<string, unknown>).pic).toBeUndefined()
    expect((e.flight_time as Record<string, unknown>).sic).toBeUndefined()
    expect(e.import_metadata?.own_role_unmatched).toBe(true)
    expect(e.import_metadata?.own_role_unmatched_reason).toBe('unknown_role')
  })

  it('falls back to scheduled out/in when actual missing', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: '2',
      scheduled_out_local: '2026-05-10 06:15:00',
      scheduled_in_local: '2026-05-10 09:20:00',
      dep_airport: 'SEA',
      arr_airport: 'PDX',
    })
    expect(e.oooi).toEqual({
      out: '13:15',
      off: null,
      on: null,
      in: '16:20',
      isZulu: true,
    })
  })

  it('sets oooi null when no times', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: '3',
      scheduled_out_local: 'invalid',
      dep_airport: 'SEA',
      arr_airport: 'PDX',
    })
    expect(e.oooi).toBeNull()
  })

  it('preserves the trimmed flight number when present', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'flight-number',
      flight_number: '  4321  ',
      scheduled_out_local: '2026-05-10 06:15:00',
      dep_airport: 'SEA',
      arr_airport: 'PDX',
    })
    expect(e.flight_number).toBe('4321')
  })

  it('sets IFR only when no XC leg (same airport)', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: '5',
      role: 'PIC',
      scheduled_out_local: '2026-06-01 12:00:00',
      dep_airport_icao: 'KORD',
      arr_airport_icao: 'KORD',
      block: '0100',
      fcv_tail_number: 'N1',
    })
    const total = 1
    expect(e.flight_time).toEqual({ total, pic: total })
    expect(e.flight_conditions).toEqual(['ifr'])
  })

  it('does not throw or set crew fields for malformed crew payload', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'bad-crew',
      role: 'SIC',
      scheduled_out_local: '2026-04-01 07:00:00',
      dep_airport_icao: 'KSEA',
      arr_airport_icao: 'KPDX',
      block: '0100',
      crew: { not: 'an-array' },
    })
    expect(e.role).toBe('SIC')
    expect(e.flight_time).toMatchObject({ total: 1, sic: 1, crossCountry: 1 })
    expect(e.training_elements).toBeNull()
    expect(e.training_instructor).toBeNull()
  })

  it('stores fcv_raw and deadhead tag without route/remarks', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: '4',
      scheduled_out_local: '2026-06-01 12:00:00',
      tail_info: 'Ship 42',
      trip_number: 'T-99',
      is_deadhead: 1,
      extra_field: 'kept',
      dep_airport: 'SEA',
      arr_airport: 'PDX',
    })
    expect(e.route).toBeNull()
    expect(e.remarks).toBeNull()
    expect(e.tags).toEqual(['Deadhead'])
    expect(e.flight_conditions).toEqual([])
    expect(e.import_metadata?.fcv_raw).toMatchObject({
      fcv_flight_id: '4',
      extra_field: 'kept',
      is_deadhead: 1,
    })
  })

  it('parseFcvBlockToHours unchanged', () => {
    expect(parseFcvBlockToHours('0135')).toBeCloseTo(1 + 35 / 60)
  })

  it('gateDurationHoursFromFcvLocalPair matches commercial OOOI rounding', () => {
    expect(
      gateDurationHoursFromFcvLocalPair({
        actual_out_local: '2026-04-17 08:21:00',
        actual_in_local: '2026-04-17 09:59:00',
      })
    ).toBe(1.6)
  })

  it('gateDurationHoursFromFcvLocalPair accounts for cross-timezone OUT/IN', () => {
    expect(
      gateDurationHoursFromFcvLocalPair({
        actual_out_local: '2026-05-12 20:46:00',
        actual_in_local: '2026-05-12 21:34:00',
        dep_airport_icao: 'KDCA',
        arr_airport_icao: 'KBNA',
      })
    ).toBe(1.8)
  })

  it('mapFcvFlightToEntry sets 1.8h total for KDCA→KBNA cross-timezone leg', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'dca-bna',
      actual_out_local: '2026-05-12 20:46:00',
      actual_in_local: '2026-05-12 21:34:00',
      dep_airport_icao: 'KDCA',
      arr_airport_icao: 'KBNA',
      block: '0048',
      role: 'PIC',
    })
    expect(e.flight_time).toMatchObject({
      total: 1.8,
      pic: 1.8,
      crossCountry: 1.8,
    })
    expect(e.oooi).toEqual({
      out: '00:46',
      off: null,
      on: null,
      in: '02:34',
      isZulu: true,
    })
  })

  it('converts FC View local IND→ORD clocks to Zulu without UTC fields', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'ind-ord-local',
      actual_out_local: '2026-11-13 12:00:00',
      actual_off_local: '2026-11-13 12:10:00',
      actual_on_local: '2026-11-13 11:40:00',
      actual_in_local: '2026-11-13 12:00:00',
      dep_airport_icao: 'KIND',
      arr_airport_icao: 'KORD',
      role: 'PIC',
    })
    expect(e.oooi).toEqual({
      out: '17:00',
      off: '17:10',
      on: '17:40',
      in: '18:00',
      isZulu: true,
    })
    expect(e.flight_time).toMatchObject({ total: 1.0 })
  })

  it('stores FC View UTC fields as Zulu even when local clocks disagree across zones', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'ind-ord-utc',
      actual_out_local: '2026-11-13 12:00:00',
      actual_off_local: '2026-11-13 12:10:00',
      actual_on_local: '2026-11-13 11:40:00',
      actual_in_local: '2026-11-13 12:00:00',
      actual_out_utc: '2026-11-13T17:00:00Z',
      actual_off_utc: '2026-11-13T17:10:00Z',
      actual_on_utc: '2026-11-13T17:40:00Z',
      actual_in_utc: '2026-11-13T18:00:00Z',
      dep_airport_icao: 'KIND',
      arr_airport_icao: 'KORD',
      role: 'PIC',
    })
    expect(e.oooi).toEqual({
      out: '17:00',
      off: '17:10',
      on: '17:40',
      in: '18:00',
      isZulu: true,
    })
    expect(e.flight_time).toMatchObject({ total: 1.0 })
    expect(e.import_metadata?.oooi_tz_unresolved).toBeUndefined()
  })

  it('stores Zulu from UTC when local On/In are still in the departure zone', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'ind-ord-one-zone',
      actual_out_local: '2026-11-13 10:54:00',
      actual_off_local: '2026-11-13 11:12:00',
      actual_on_local: '2026-11-13 11:57:00',
      actual_in_local: '2026-11-13 12:17:00',
      actual_out_utc: '2026-11-13T15:54:00Z',
      actual_off_utc: '2026-11-13T16:12:00Z',
      actual_on_utc: '2026-11-13T16:57:00Z',
      actual_in_utc: '2026-11-13T17:17:00Z',
      dep_airport_icao: 'KIND',
      arr_airport_icao: 'KORD',
      block: '0121',
      role: 'PIC',
    })
    expect(e.oooi).toEqual({
      out: '15:54',
      off: '16:12',
      on: '16:57',
      in: '17:17',
      isZulu: true,
    })
    expect(e.flight_time).toMatchObject({ total: 1.4, pic: 1.4, crossCountry: 1.4 })
    expect(e.import_metadata?.oooi_tz_unresolved).toBeUndefined()
  })

  it('marks unresolved local OOOI when airport TZ is unknown', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'unknown-tz',
      actual_out_local: '2026-11-13 12:00:00',
      actual_in_local: '2026-11-13 13:00:00',
      dep_airport: 'ZZZZ',
      arr_airport: 'YYYY',
    })
    expect(e.oooi).toEqual({
      out: '12:00',
      off: null,
      on: null,
      in: '13:00',
      isZulu: false,
      tzUnresolved: true,
    })
    expect(e.import_metadata?.oooi_tz_unresolved).toBe(true)
  })

  it('same-timezone gate duration unchanged when airports share zone', () => {
    expect(
      gateDurationHoursFromFcvLocalPair({
        actual_out_local: '2026-04-01 08:00:00',
        actual_in_local: '2026-04-01 10:45:00',
        dep_airport_icao: 'KSEA',
        arr_airport_icao: 'KPDX',
      })
    ).toBe(2.8)
  })

  it('resolveFcvBlockHours falls back to block HHMM when gate ends missing', () => {
    expect(resolveFcvBlockHours({ block: '0154' })).toBeCloseTo(1 + 54 / 60)
    expect(resolveFcvBlockHours({ scheduled_out_local: '2026-04-01 08:00:00', block: '0135' })).toBeCloseTo(
      1 + 35 / 60
    )
  })

  it('normalizes E75S to canonical ERJ-175 model', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'e75s',
      scheduled_out_local: '2026-06-01 12:00:00',
      dep_airport_icao: 'KORD',
      arr_airport_icao: 'KBOS',
      fcv_aircraft_type: 'E75S',
    })
    expect(e.aircraft_make_model).toBe('ERJ-175')
  })

  it('maps broad AIRPLANE category to AMEL class', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'airplane-class',
      scheduled_out_local: '2026-06-01 12:00:00',
      dep_airport_icao: 'KORD',
      arr_airport_icao: 'KBOS',
      aircraft_category: 'AIRPLANE',
    })
    expect(e.aircraft_category_class).toBe('AMEL')
  })
})

describe('mapFcvFlightToEntry entry date', () => {
  it('uses the block-out date when takeoff is after midnight', () => {
    const e = mapFcvFlightToEntry({
      fcv_flight_id: 'date-1',
      scheduled_out_local: '2026-11-04 23:40:00',
      actual_out_local: '2026-11-04 23:52:00',
      actual_off_local: '2026-11-05 00:15:00',
      dep_airport: 'SEA',
      arr_airport: 'PDX',
    })
    expect(e.date).toBe('2026-11-04')
  })
})
