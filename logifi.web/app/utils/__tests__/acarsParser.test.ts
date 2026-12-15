import { DateTime } from 'luxon'
import { describe, expect, it } from 'vitest'
import { oooiBlockHoursFromMinutes } from '../../../shared/oooiClock'
import { parseAcarsLines, resolveAcarsDayOfMonth } from '../acarsParser'

const BLOCK_170_MIN_HOURS = oooiBlockHoursFromMinutes(170)
const BLOCK_80_MIN_HOURS = oooiBlockHoursFromMinutes(80)

function linesFromText(text: string) {
  return text.split('\n').map((line) => ({ text: line, confidence: 0.9 }))
}

describe('acarsParser honeywell MCDU', () => {
  const inlineSample = `
FLT NO/DAY: TST1234 /10
DEP/DEST: KAAA/KBBB
OUT 1234 OFF 1245 ON 1502 IN 1515
BLOCK 170
FLIGHT 02:27
`

  it('parses a synthetic Honeywell MCDU inline sample', () => {
    const result = parseAcarsLines(linesFromText(inlineSample), {
      referenceUtc: new Date('2026-08-10T12:00:00Z'),
    })
    expect(result.fields.flightNumber).toBe('TST1234')
    expect(result.fields.date).toBe('2026-08-10')
    expect(result.fields.departure).toBe('KAAA')
    expect(result.fields.destination).toBe('KBBB')
    expect(result.fields.oooi.out).toBe('12:34')
    expect(result.fields.oooi.off).toBe('12:45')
    expect(result.fields.oooi.on).toBe('15:02')
    expect(result.fields.oooi.in).toBe('15:15')
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
    expect(result.confidence).toBe('high')
  })

  it('tolerates missing IN before brake-set', () => {
    const text = `
FLT NO/DAY: TST1234/10
DEP/DEST: KAAA/KBBB
OUT 1234 OFF 1245 ON 1502 IN
BLOCK 02:50
`
    const result = parseAcarsLines(linesFromText(text), {
      referenceUtc: new Date('2026-08-10T12:00:00Z'),
    })
    expect(result.fields.oooi.in).toBeNull()
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
    expect(result.readFields).not.toContain('oooi.in')
  })

  it('normalizes OCR O vs 0 in clocks', () => {
    const text = `
FLT NO/DAY: TST1234/10
DEP/DEST: KAAA/KBBB
OUT 12O4 OFF 1245 ON 1502 IN 1515
`
    const result = parseAcarsLines(linesFromText(text), {
      referenceUtc: new Date('2026-08-10T12:00:00Z'),
    })
    expect(result.fields.oooi.out).toBe('12:04')
  })

  it('parses HH:MM block time', () => {
    const text = `
FLT NO/DAY: TST001/15
DEP/DEST: KCCC/KDDD
OUT 1800 OFF 1810 ON 1910 IN 1920
BLOCK 01:20
`
    const result = parseAcarsLines(linesFromText(text), {
      referenceUtc: new Date('2026-03-15T20:00:00Z'),
    })
    expect(result.fields.blockTimeHours).toBe(BLOCK_80_MIN_HOURS)
  })

  it('resolves month rollover for /31 scanned on the 1st', () => {
    const ref = DateTime.utc(2026, 2, 1, 8, 0)
    expect(resolveAcarsDayOfMonth(31, ref.toJSDate())).toBe('2026-01-31')
  })
})