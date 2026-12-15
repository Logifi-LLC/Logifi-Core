import { describe, expect, it } from 'vitest'
import { oooiBlockHoursFromMinutes } from '../../../../../shared/oooiClock'
import { honeywellMcduFlightTimesParser } from '../honeywellMcduFlightTimes'

const BLOCK_170_MIN_HOURS = oooiBlockHoursFromMinutes(170)

const REF = new Date('2026-08-10T12:00:00Z')

function parse(
  lines: Array<{ text: string; box?: { x: number; y: number; width: number; height: number } }>
) {
  return honeywellMcduFlightTimesParser.parse(lines, { referenceUtc: REF })
}

describe('honeywellMcduFlightTimes spatial Vision grid', () => {
  it('reads separate 2-column bounding boxes (y origin bottom-left)', () => {
    const h = 0.035
    const result = parse([
      { text: 'ACARS FLIGHT TIMES 2/2', box: { x: 0.05, y: 0.88, width: 0.9, height: h } },
      { text: 'FLT NO/DAY', box: { x: 0.06, y: 0.78, width: 0.38, height: h } },
      { text: 'DEP/DEST', box: { x: 0.52, y: 0.78, width: 0.38, height: h } },
      { text: 'TST1234 /10', box: { x: 0.06, y: 0.72, width: 0.38, height: h } },
      { text: 'KAAA/KBBB', box: { x: 0.52, y: 0.72, width: 0.38, height: h } },
      { text: 'OUT/FUEL', box: { x: 0.06, y: 0.62, width: 0.38, height: h } },
      { text: 'OFF/FUEL', box: { x: 0.52, y: 0.62, width: 0.38, height: h } },
      { text: '16:38/ 14.1', box: { x: 0.06, y: 0.56, width: 0.38, height: h } },
      { text: '16:54/ 13.7', box: { x: 0.52, y: 0.56, width: 0.38, height: h } },
      { text: 'IN/FUEL', box: { x: 0.06, y: 0.46, width: 0.38, height: h } },
      { text: 'ON/FUEL', box: { x: 0.52, y: 0.46, width: 0.38, height: h } },
      { text: '19:28/ 3.9', box: { x: 0.06, y: 0.4, width: 0.38, height: h } },
      { text: '19:21/ 4.5', box: { x: 0.52, y: 0.4, width: 0.38, height: h } },
      { text: 'BLOCK', box: { x: 0.06, y: 0.3, width: 0.38, height: h } },
      { text: 'FLIGHT', box: { x: 0.52, y: 0.3, width: 0.38, height: h } },
      { text: '170/ 10.2', box: { x: 0.06, y: 0.24, width: 0.38, height: h } },
      { text: '02:27/ 9.2', box: { x: 0.52, y: 0.24, width: 0.38, height: h } },
    ])

    expect(result.fields.flightNumber).toBe('TST1234')
    expect(result.fields.date).toBe('2026-08-10')
    expect(result.fields.departure).toBe('KAAA')
    expect(result.fields.destination).toBe('KBBB')
    expect(result.fields.oooi.out).toBe('16:38')
    expect(result.fields.oooi.off).toBe('16:54')
    expect(result.fields.oooi.in).toBe('19:28')
    expect(result.fields.oooi.on).toBe('19:21')
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
    expect(result.confidence).toBe('high')
  })

  it('ignores ACARS FLIGHT TIMES and PREVIOUS FLIGHT headers for duration FLIGHT label', () => {
    const h = 0.035
    const result = parse([
      { text: 'ACARS FLIGHT TIMES 2/2', box: { x: 0.05, y: 0.9, width: 0.9, height: h } },
      { text: 'PREVIOUS FLIGHT', box: { x: 0.05, y: 0.85, width: 0.9, height: h } },
      { text: 'FLT NO/DAY', box: { x: 0.06, y: 0.78, width: 0.38, height: h } },
      { text: 'DEP/DEST', box: { x: 0.52, y: 0.78, width: 0.38, height: h } },
      { text: 'TST1234 /10', box: { x: 0.06, y: 0.72, width: 0.38, height: h } },
      { text: 'KAAA/KBBB', box: { x: 0.52, y: 0.72, width: 0.38, height: h } },
      { text: 'OUT/FUEL', box: { x: 0.06, y: 0.62, width: 0.38, height: h } },
      { text: 'OFF/FUEL', box: { x: 0.52, y: 0.62, width: 0.38, height: h } },
      { text: '16:38/ 14.1', box: { x: 0.06, y: 0.56, width: 0.38, height: h } },
      { text: '16:54/ 13.7', box: { x: 0.52, y: 0.56, width: 0.38, height: h } },
      { text: 'BLOCK', box: { x: 0.06, y: 0.3, width: 0.38, height: h } },
      { text: 'FLIGHT', box: { x: 0.52, y: 0.3, width: 0.38, height: h } },
      { text: '170/ 10.2', box: { x: 0.06, y: 0.24, width: 0.38, height: h } },
      { text: '02:27/ 9.2', box: { x: 0.52, y: 0.24, width: 0.38, height: h } },
    ])
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
    expect(result.fields.flightNumber).toBe('TST1234')
  })

  it('reads merged Vision rows for OOOI, IN left and ON right', () => {
    const h = 0.04
    const base = parse([
      { text: 'FLT NO/DAY DEP/DEST', box: { x: 0.05, y: 0.8, width: 0.9, height: h } },
      { text: 'TST1234 /10 KAAA/KBBB', box: { x: 0.05, y: 0.74, width: 0.9, height: h } },
      { text: 'OUT/FUEL OFF/FUEL', box: { x: 0.05, y: 0.62, width: 0.9, height: h } },
      { text: '16:38/ 14.1 16:54/ 13.7', box: { x: 0.05, y: 0.56, width: 0.9, height: h } },
      { text: 'IN/FUEL ON/FUEL', box: { x: 0.05, y: 0.46, width: 0.9, height: h } },
      { text: '19:28/ 3.9 19:21/ 4.5', box: { x: 0.05, y: 0.4, width: 0.9, height: h } },
      { text: 'BLOCK FLIGHT', box: { x: 0.05, y: 0.3, width: 0.9, height: h } },
      { text: '170/ 10.2 02:27/ 9.2', box: { x: 0.05, y: 0.24, width: 0.9, height: h } },
    ])

    expect(base.fields.oooi.out).toBe('16:38')
    expect(base.fields.oooi.off).toBe('16:54')
    expect(base.fields.oooi.in).toBe('19:28')
    expect(base.fields.oooi.on).toBe('19:21')
    expect(base.fields.flightNumber).toBe('TST1234')
    expect(base.fields.departure).toBe('KAAA')
    expect(base.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
  })

  it('parses merged FLT/DEP value row with only single spaces between cells', () => {
    const h = 0.04
    const result = parse([
      { text: 'FLT NO/DAY DEP/DEST', box: { x: 0.05, y: 0.8, width: 0.9, height: h } },
      { text: 'TST1234 /10 KAAA/KBBB', box: { x: 0.05, y: 0.74, width: 0.9, height: h } },
      { text: 'OUT/FUEL OFF/FUEL', box: { x: 0.05, y: 0.62, width: 0.9, height: h } },
      { text: '16:38/ 14.1 16:54/ 13.7', box: { x: 0.05, y: 0.56, width: 0.9, height: h } },
    ])
    expect(result.fields.flightNumber).toBe('TST1234')
    expect(result.fields.departure).toBe('KAAA')
    expect(result.fields.destination).toBe('KBBB')
  })
})

describe('honeywellMcduFlightTimes text fallback', () => {
  it('keeps inline colon format', () => {
    const text = `
FLT NO/DAY: TST1234 /10
DEP/DEST: KAAA/KBBB
OUT 1638 OFF 1654 ON 1921 IN 1928
BLOCK 170
FLIGHT 02:27
`
    const result = parse(text.split('\n').map((line) => ({ text: line.trim() })).filter((l) => l.text))
    expect(result.fields.flightNumber).toBe('TST1234')
    expect(result.fields.oooi.out).toBe('16:38')
    expect(result.fields.oooi.in).toBe('19:28')
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
  })

  it('parses label row then value row without boxes', () => {
    const lines = [
      'FLT NO/DAY        DEP/DEST',
      'TST1234 /10       KAAA/KBBB',
      'OUT/FUEL          OFF/FUEL',
      '16:38/ 14.1       16:54/ 13.7',
      'IN/FUEL           ON/FUEL',
      '19:28/ 3.9        19:21/ 4.5',
      'BLOCK             FLIGHT',
      '170/ 10.2         02:27/ 9.2',
    ].map((text) => ({ text }))

    const result = parse(lines)
    expect(result.fields.oooi.out).toBe('16:38')
    expect(result.fields.oooi.off).toBe('16:54')
    expect(result.fields.oooi.in).toBe('19:28')
    expect(result.fields.oooi.on).toBe('19:21')
    expect(result.fields.blockTimeHours).toBe(BLOCK_170_MIN_HOURS)
  })
})