import { describe, expect, it } from 'vitest'
import { oooiBlockHoursFromMinutes } from '../../../shared/oooiClock'
import {
  formatExactLogifiHours,
  parseExactLogifiHours,
  resolveRestoredTotalHours,
} from '../logifiHourPrecision'
import { restoreLogifiNativeJsonEntry } from '../restoreLogifiNativeEntry'
import { mapEntryToLogifiNativeRow, LOGIFI_NATIVE_HEADERS } from '../../../shared/logbookDataBridge/exportMappers'
import { buildHeaderRowObject } from '../../../shared/logbookDataBridge/exportService'
import {
  createEmptyFlightTime,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'

describe('parseExactLogifiHours', () => {
  it('keeps JSON numbers at minute precision instead of tenths', () => {
    expect(parseExactLogifiHours(1.3833)).toBe(1.3833)
    expect(parseExactLogifiHours(1.4)).toBe(1.4)
    expect(parseExactLogifiHours('1:23')).toBe(oooiBlockHoursFromMinutes(83))
    expect(parseExactLogifiHours('1.3833')).toBe(1.3833)
    expect(parseExactLogifiHours(1234.56)).toBe(1234.56)
  })
})

describe('formatExactLogifiHours', () => {
  it('exports four-decimal minute hours and keeps tenth-style wholes', () => {
    expect(formatExactLogifiHours(1.3833)).toBe('1.3833')
    expect(formatExactLogifiHours(2)).toBe('2.0')
    expect(formatExactLogifiHours(1.9)).toBe('1.9')
    expect(formatExactLogifiHours(1234.56)).toBe('1234.56')
    expect(formatExactLogifiHours(null)).toBe('')
  })
})

describe('resolveRestoredTotalHours', () => {
  it('uses out-to-in minutes when the stored tenth is within 0.1 h', () => {
    expect(
      resolveRestoredTotalHours(1.4, { out: '10:00', in: '11:23', isZulu: true })
    ).toBe(oooiBlockHoursFromMinutes(83))
  })

  it('keeps the stored total when it is not within a tenth of out-to-in', () => {
    expect(
      resolveRestoredTotalHours(4.7, { out: '10:00', in: '17:00', isZulu: true })
    ).toBe(4.7)
  })
})

function nativeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'entry-1',
    date: '2025-03-06',
    role: 'PIC',
    aircraftCategoryClass: 'AMEL',
    categoryClassTime: null,
    aircraftMakeModel: 'E170',
    registration: 'N9900F',
    flightNumber: null,
    departure: 'KSEA',
    destination: 'KPDX',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    picName: null,
    sicName: null,
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: {
      ...createEmptyFlightTime(),
      total: 1.3833,
      pic: 1.3833,
    },
    performance: createEmptyPerformance(),
    oooi: { out: '10:00', in: '11:23', isZulu: true },
    meters: { hobbsOut: 1234.56, hobbsIn: 1235.94, tachOut: 988.72, tachIn: 990.1 },
    flagged: false,
    isVoid: false,
    amendsEntryId: null,
    signaturePending: false,
    ...overrides,
  }
}

describe('restoreLogifiNativeJsonEntry hour precision', () => {
  it('restores 1:23 JSON hours and hobbs without tenth rounding', () => {
    const restored = restoreLogifiNativeJsonEntry(nativeEntry())
    expect(restored?.flightTime.total).toBe(1.3833)
    expect(restored?.flightTime.pic).toBe(1.3833)
    expect(restored?.meters?.hobbsOut).toBe(1234.56)
    expect(restored?.meters?.tachOut).toBe(988.72)
  })

  it('replaces a stored tenth with matching out-to-in minutes', () => {
    const restored = restoreLogifiNativeJsonEntry(
      nativeEntry({
        flightTime: {
          ...createEmptyFlightTime(),
          total: 1.4,
          pic: 1.4,
        },
      })
    )
    expect(restored?.flightTime.total).toBe(oooiBlockHoursFromMinutes(83))
  })
})

describe('native CSV hour export', () => {
  it('writes exact minutes instead of tenths', () => {
    const obj = buildHeaderRowObject(LOGIFI_NATIVE_HEADERS, mapEntryToLogifiNativeRow(nativeEntry()))
    expect(obj['Total Flight Time']).toBe('1.3833')
    expect(obj.PIC).toBe('1.3833')
    expect(obj['Hobbs Out']).toBe('1234.56')
    expect(obj['Tach Out']).toBe('988.72')
  })
})
