import { describe, expect, it } from 'vitest'
import { withAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'
import { addPaperTotals, emptyPaperTotals, formatPaperHours } from '../logbookPrintLayout'
import {
  aggregateHourStyle,
  effectiveHours,
  entryDurationPlaceholder,
  entryHasOooi,
  formatClockHours,
  formatDecimalDown,
  formatEntryHour,
  hasBlockClock,
  hasFullOooi,
  hourStyleFor,
} from '../timeDisplay'

const oooi = { out: '1402', off: '1410', on: '1654', in: '1702', isZulu: true }

describe('time display', () => {
  withAirportClientDbFixture()

  it('shows an OOOI row as H:MM and a decimal row as tenths rounded down', () => {
    expect(entryHasOooi({ oooi })).toBe(true)
    expect(hasFullOooi({ oooi })).toBe(true)
    expect(hasBlockClock({ oooi })).toBe(true)
    expect(entryHasOooi({})).toBe(false)
    expect(hasBlockClock({})).toBe(false)
    expect(formatEntryHour(2.8667, hourStyleFor('auto', true))).toBe('2:52')
    expect(formatEntryHour(1.35, hourStyleFor('auto', false))).toBe('1.3')
    expect(formatEntryHour(1.4, hourStyleFor('auto', false))).toBe('1.4')
  })

  it('lets the setting override Auto', () => {
    expect(hourStyleFor('clock', false)).toBe('clock')
    expect(hourStyleFor('decimal', true)).toBe('decimal')
    expect(formatEntryHour(2.8667, hourStyleFor('decimal', true))).toBe('2.8')
    expect(formatEntryHour(1.35, hourStyleFor('clock', false))).toBe('1:21')
    expect(aggregateHourStyle('auto')).toBe('decimal')
    expect(aggregateHourStyle('clock')).toBe('clock')
  })

  it('uses matching empty placeholders for entry form duration fields', () => {
    expect(entryDurationPlaceholder('clock', null)).toBe('0:00')
    expect(entryDurationPlaceholder('decimal', { oooi })).toBe('0.0')
    expect(entryDurationPlaceholder('auto', { oooi })).toBe('0:00')
    expect(entryDurationPlaceholder('auto', null)).toBe('0.0')
  })

  it('sums exact hours, then rounds the decimal total down and keeps clock minutes exact', () => {
    let sum = emptyPaperTotals()
    for (const total of [2.8667, 1.35, 1.4]) {
      sum = addPaperTotals(sum, { ...emptyPaperTotals(), total, pic: total })
    }
    expect(sum.total).toBeCloseTo(5.6167, 4)
    expect(formatDecimalDown(sum.total)).toBe('5.6')
    expect(formatClockHours(sum.total)).toBe('5:37')
    expect(formatPaperHours(sum.total)).toBe('5.6')
    expect(formatPaperHours(sum.total, { style: 'clock' })).toBe('5:37')
  })

  it('uses the OOOI block when the stored tenth is that block', () => {
    const row = {
      date: '2026-01-01',
      departure: 'KPAO',
      destination: 'KSFO',
      oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
      flightTime: { total: 2.8, pic: 2.8, crossCountry: 2.8, night: 0.5 },
    }
    const block = 172 / 60
    expect(effectiveHours(row, 'total')).toBeCloseTo(block, 6)
    expect(effectiveHours(row, 'pic')).toBeCloseTo(block, 6)
    expect(effectiveHours(row, 'crossCountry')).toBeCloseTo(block, 6)
    expect(effectiveHours(row, 'night')).toBe(0.5)
    expect(formatEntryHour(effectiveHours(row, 'total'), hourStyleFor('auto', true))).toBe('2:52')

    const overnight = {
      ...row,
      oooi: { out: '2202', off: '2210', on: '0048', in: '0054', isZulu: true },
    }
    expect(effectiveHours(overnight, 'total')).toBeCloseTo(block, 6)
    expect(formatClockHours(effectiveHours(overnight, 'total') ?? 0)).toBe('2:52')
  })

  it('uses the OOOI block when flight_time stores exact four-decimal hours', () => {
    const block = 172 / 60
    const row = {
      oooi: { out: '1402', in: '1654', isZulu: true },
      flightTime: { total: 2.8667, pic: 2.8667 },
    }
    expect(effectiveHours(row, 'total')).toBeCloseTo(block, 6)
    expect(formatClockHours(effectiveHours(row, 'total') ?? 0)).toBe('2:52')
  })

  it('keeps a hand-edited tenth and leaves a non-OOOI row unchanged', () => {
    const edited = {
      oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
      flightTime: { total: 2.5, pic: 2.5 },
    }
    expect(effectiveHours(edited, 'total')).toBe(2.5)
    expect(effectiveHours(edited, 'pic')).toBe(2.5)

    const decimal = { flightTime: { total: 2.8, pic: 2.8 } }
    expect(effectiveHours(decimal, 'total')).toBe(2.8)
    expect(entryHasOooi(decimal)).toBe(false)
  })

  it('uses the plain clock when local OOOI is one zone and the stored total matches it', () => {
    const manual = {
      date: '2026-11-13',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: '1510', on: '1806', in: '1816', isZulu: false },
      flightTime: { total: 3.3, pic: 3.3 },
    }
    expect(effectiveHours(manual, 'total')).toBeCloseTo(196 / 60, 6)
    expect(effectiveHours(manual, 'pic')).toBeCloseTo(196 / 60, 6)
    expect(manual.flightTime.total).toBe(3.3)
    expect(manual.oooi.in).toBe('1816')

    const imported = {
      date: '2026-11-13',
      departure: 'IND',
      destination: 'ORD',
      oooi: { out: '1054', off: '1112', on: '1157', in: '1217', isZulu: false },
      flightTime: { total: 1.35, pic: 1.35, night: 0.2 },
    }
    expect(effectiveHours(imported, 'total')).toBeCloseTo(83 / 60, 6)
    expect(effectiveHours(imported, 'pic')).toBeCloseTo(83 / 60, 6)
    expect(effectiveHours(imported, 'night')).toBe(0.2)
    expect(imported.flightTime.total).toBe(1.35)

    const hundredth = {
      ...manual,
      flightTime: { total: 3.27, pic: 3.27 },
    }
    expect(effectiveHours(hundredth, 'total')).toBeCloseTo(196 / 60, 6)

    const overnight = {
      date: '2026-11-13',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '2300', off: '2310', on: '0106', in: '0116', isZulu: false },
      flightTime: { total: 2.3, pic: 2.3 },
    }
    expect(effectiveHours(overnight, 'total')).toBeCloseTo(136 / 60, 6)

    // July still has a one-hour Eastern/Central gap (both zones are on daylight time).
    const dstSameZoneClocks = {
      date: '2026-07-15',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: '1510', on: '1806', in: '1816', isZulu: false },
      flightTime: { total: 3.3, pic: 3.3 },
    }
    expect(effectiveHours(dstSameZoneClocks, 'total')).toBeCloseTo(196 / 60, 6)

    // 2026-03-08 spring-forward: Chicago is still CST and New York is already EDT,
    // so the per-airport gap is two hours (01:30 → 04:30 is 1:00 zoned, 3:00 on the clock).
    const springForwardSameZone = {
      date: '2026-03-08',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '0130', off: '0140', on: '0420', in: '0430', isZulu: false },
      flightTime: { total: 3, pic: 3 },
    }
    expect(effectiveHours(springForwardSameZone, 'total')).toBeCloseTo(180 / 60, 6)
    // The lost hour makes the true Eastern elapsed 2:00, which matches neither clock.
    expect(
      effectiveHours(
        { ...springForwardSameZone, flightTime: { total: 2, pic: 2 } },
        'total'
      )
    ).toBe(2)

    const edited = {
      date: '2026-11-13',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: '1510', on: '1806', in: '1816', isZulu: false },
      flightTime: { total: 4, pic: 4 },
    }
    expect(effectiveHours(edited, 'total')).toBe(4)
  })

  it('keeps per-airport math for a real cross-zone leg, including DST', () => {
    const eastbound = {
      date: '2026-01-15',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: '1510', on: '1706', in: '1716', isZulu: false },
      flightTime: { total: 1.3, pic: 1.3 },
    }
    expect(effectiveHours(eastbound, 'total')).toBeCloseTo(76 / 60, 6)

    const westbound = {
      date: '2026-11-13',
      departure: 'IND',
      destination: 'ORD',
      oooi: { out: '1054', off: '1102', on: '1107', in: '1117', isZulu: false },
      flightTime: { total: 1.4, pic: 1.4 },
    }
    expect(effectiveHours(westbound, 'total')).toBeCloseTo(83 / 60, 6)

    const dstCrossZone = {
      date: '2026-07-15',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: '1510', on: '1706', in: '1716', isZulu: false },
      flightTime: { total: 1.3, pic: 1.3 },
    }
    expect(effectiveHours(dstCrossZone, 'total')).toBeCloseTo(76 / 60, 6)

    const springForwardCrossZone = {
      date: '2026-03-08',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '0130', off: '0140', on: '0420', in: '0430', isZulu: false },
      flightTime: { total: 1, pic: 1 },
    }
    expect(effectiveHours(springForwardCrossZone, 'total')).toBeCloseTo(60 / 60, 6)
  })

  it('still rounds an Auto decimal total down once when an OOOI row recovers block minutes', () => {
    const oooi = {
      oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
      flightTime: { total: 2.8, pic: 2.8 },
    }
    const sum =
      (effectiveHours(oooi, 'total') ?? 0) + 1.35 + 1.4
    expect(sum).toBeCloseTo(172 / 60 + 1.35 + 1.4, 4)
    expect(formatDecimalDown(sum)).toBe('5.6')
    expect(formatClockHours(sum)).toBe('5:37')
    expect(aggregateHourStyle('auto')).toBe('decimal')
  })

  it('shows block time from Out and In when Off and On are empty', () => {
    const gateOnly = {
      date: '2026-11-13',
      departure: 'KORD',
      destination: 'KIND',
      oooi: { out: '1200', off: null, on: '', in: '1254', isZulu: true },
      flightTime: { total: 0.9, pic: 0.9, night: 0.2 },
    }
    expect(hasBlockClock(gateOnly)).toBe(true)
    expect(hasFullOooi(gateOnly)).toBe(false)
    expect(entryHasOooi(gateOnly)).toBe(false)
    expect(effectiveHours(gateOnly, 'total')).toBeCloseTo(54 / 60, 6)
    expect(effectiveHours(gateOnly, 'pic')).toBeCloseTo(54 / 60, 6)
    expect(effectiveHours(gateOnly, 'night')).toBe(0.2)
    expect(gateOnly.flightTime.total).toBe(0.9)
    expect(
      formatEntryHour(effectiveHours(gateOnly, 'total'), hourStyleFor('auto', hasBlockClock(gateOnly)))
    ).toBe('0:54')

    const overnight = {
      ...gateOnly,
      oooi: { out: '2330', off: null, on: null, in: '0024', isZulu: true },
    }
    expect(effectiveHours(overnight, 'total')).toBeCloseTo(54 / 60, 6)

    const edited = { ...gateOnly, flightTime: { total: 1.2, pic: 1.2 } }
    expect(effectiveHours(edited, 'total')).toBe(1.2)

    const outOnly = {
      ...gateOnly,
      oooi: { out: '1200', off: null, on: null, in: null, isZulu: true },
    }
    expect(hasBlockClock(outOnly)).toBe(false)
    expect(effectiveHours(outOnly, 'total')).toBe(0.9)

    const airOnly = {
      ...gateOnly,
      oooi: { out: null, off: '1200', on: '1254', in: null, isZulu: true },
    }
    expect(hasBlockClock(airOnly)).toBe(false)
    expect(hasFullOooi(airOnly)).toBe(false)
    expect(effectiveHours(airOnly, 'total')).toBe(0.9)
  })

  it('keeps airport-local math for an Out and In cross-zone leg', () => {
    const genuine = {
      date: '2026-01-15',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: null, on: null, in: '1716', isZulu: false },
      flightTime: { total: 1.3, pic: 1.3 },
    }
    expect(effectiveHours(genuine, 'total')).toBeCloseTo(76 / 60, 6)
    expect(genuine.flightTime.total).toBe(1.3)

    const oneZone = {
      date: '2026-11-13',
      departure: 'ORD',
      destination: 'LGA',
      oooi: { out: '1500', off: null, on: null, in: '1816', isZulu: false },
      flightTime: { total: 3.3, pic: 3.3 },
    }
    expect(effectiveHours(oneZone, 'total')).toBeCloseTo(196 / 60, 6)
    expect(oneZone.oooi.in).toBe('1816')
  })
})
