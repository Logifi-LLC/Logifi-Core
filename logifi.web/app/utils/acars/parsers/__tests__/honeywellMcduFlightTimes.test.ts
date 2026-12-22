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

describe('honeywellMcduFlightTimes Republic ACARS FLIGHT TIMES 1/2 header', () => {
  const REF_DEC_22 = new Date('2026-12-22T12:00:00Z')

  function parseDec22(
    lines: Array<{ text: string; box?: { x: number; y: number; width: number; height: number } }>
  ) {
    return honeywellMcduFlightTimesParser.parse(lines, { referenceUtc: REF_DEC_22 })
  }

  const republicTextLines = [
    'ACARS FLIGHT TIMES 1/2',
    'CURRENT FLIGHT',
    'FLT NO/DAY         DEP/DEST',
    'RPA4552 /22      KIND/KLGA',
    'OUT/FUEL           OFF/FUEL',
    '17:21/ 10.8    17:37/ 10.4',
    'IN/FUEL             ON/FUEL',
    '19:15/  4.8    19:09/  5.1',
    'BLOCK              FLIGHT',
    '114/  6.0      01:45/  5.3',
    '<RETURN                1918.0',
  ].map((text) => ({ text }))

  it('does not treat TIMES 1/2 page indicator as flight number MES1', () => {
    const result = parseDec22(republicTextLines)
    expect(result.fields.flightNumber).toBe('RPA4552')
    expect(result.fields.date).toBe('2026-12-22')
    expect(result.fields.departure).toBe('KIND')
    expect(result.fields.destination).toBe('KLGA')
    expect(result.fields.oooi.out).toBe('17:21')
    expect(result.fields.oooi.off).toBe('17:37')
    expect(result.fields.oooi.on).toBe('19:09')
    expect(result.fields.oooi.in).toBe('19:15')
    expect(result.fields.blockTimeHours).toBe(oooiBlockHoursFromMinutes(114))
  })

  it('ignores ACARS FLIGHT TIMES 2/2 page header in spatial layout', () => {
    const h = 0.035
    const result = parseDec22([
      { text: 'ACARS FLIGHT TIMES 2/2', box: { x: 0.05, y: 0.9, width: 0.9, height: h } },
      { text: 'CURRENT FLIGHT', box: { x: 0.05, y: 0.85, width: 0.9, height: h } },
      { text: 'FLT NO/DAY', box: { x: 0.06, y: 0.78, width: 0.38, height: h } },
      { text: 'DEP/DEST', box: { x: 0.52, y: 0.78, width: 0.38, height: h } },
      { text: 'RPA4552 /22', box: { x: 0.06, y: 0.72, width: 0.38, height: h } },
      { text: 'KIND/KLGA', box: { x: 0.52, y: 0.72, width: 0.38, height: h } },
      { text: 'OUT/FUEL', box: { x: 0.06, y: 0.62, width: 0.38, height: h } },
      { text: 'OFF/FUEL', box: { x: 0.52, y: 0.62, width: 0.38, height: h } },
      { text: '17:21/ 10.8', box: { x: 0.06, y: 0.56, width: 0.38, height: h } },
      { text: '17:37/ 10.4', box: { x: 0.52, y: 0.56, width: 0.38, height: h } },
      { text: 'IN/FUEL', box: { x: 0.06, y: 0.46, width: 0.38, height: h } },
      { text: 'ON/FUEL', box: { x: 0.52, y: 0.46, width: 0.38, height: h } },
      { text: '19:15/ 4.8', box: { x: 0.06, y: 0.4, width: 0.38, height: h } },
      { text: '19:09/ 5.1', box: { x: 0.52, y: 0.4, width: 0.38, height: h } },
      { text: 'BLOCK', box: { x: 0.06, y: 0.3, width: 0.38, height: h } },
      { text: 'FLIGHT', box: { x: 0.52, y: 0.3, width: 0.38, height: h } },
      { text: '114/ 6.0', box: { x: 0.06, y: 0.24, width: 0.38, height: h } },
      { text: '01:45/ 5.3', box: { x: 0.52, y: 0.24, width: 0.38, height: h } },
    ])
    expect(result.fields.flightNumber).toBe('RPA4552')
    expect(result.fields.date).toBe('2026-12-22')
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