import { describe, expect, it } from 'vitest'
import { addPaperTotals, emptyPaperTotals, formatPaperHours } from '../logbookPrintLayout'
import {
  aggregateHourStyle,
  effectiveHours,
  entryHasOooi,
  formatClockHours,
  formatDecimalDown,
  formatEntryHour,
  hourStyleFor,
} from '../timeDisplay'

const oooi = { out: '1402', off: '1410', on: '1654', in: '1702', isZulu: true }

describe('time display', () => {
  it('shows an OOOI row as H:MM and a decimal row as tenths rounded down', () => {
    expect(entryHasOooi({ oooi })).toBe(true)
    expect(entryHasOooi({})).toBe(false)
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
})
