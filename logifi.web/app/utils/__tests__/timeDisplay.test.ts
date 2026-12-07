import { describe, expect, it } from 'vitest'
import { addPaperTotals, emptyPaperTotals, formatPaperHours } from '../logbookPrintLayout'
import {
  aggregateHourStyle,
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
})
