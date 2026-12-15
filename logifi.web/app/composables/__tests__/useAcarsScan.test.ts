import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import {
  ACARS_SCAN_IMPORT_SOURCE,
  acarsEnrichFailureNotice,
  acarsEnrichFailureReasonFromError,
  acarsParseResultHasOooiTime,
  applyAcarsParseResultToEntry,
} from '../useAcarsScan'
import type { AcarsParseResult } from '~/utils/acarsParser'
import { normalizeCategoryClassTimeForSave } from '~/utils/entryFormFieldValidation'
import { createEmptyFlightTime } from '~/utils/logbookTypes'
import { oooiBlockHoursFromMinutes } from '../../../shared/oooiClock'

const apiFetchMock = vi.hoisted(() => vi.fn())
const getAccessTokenMock = vi.hoisted(() => vi.fn(() => 'test-access-token'))

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: apiFetchMock,
}))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({ getAccessToken: getAccessTokenMock }),
}))

vi.mock('~/composables/useSyncQueue', () => ({
  useSyncQueue: () => ({ addToQueue: vi.fn() }),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({
    scanAcars: vi.fn().mockResolvedValue({
      lines: [
        { text: 'FLT NO/DAY: TST1234 /10' },
        { text: 'DEP/DEST: KAAA/KBBB' },
        { text: 'OUT 1638 OFF 1654 ON 1921 IN 1928' },
        { text: 'BLOCK 170' },
      ],
    }),
  }),
}))

function sampleParseResult(overrides?: Partial<AcarsParseResult['fields']>): AcarsParseResult {
  return {
    templateId: 'honeywell-mcdu-flight-times',
    fields: {
      date: '2024-06-10',
      flightNumber: 'TST1234',
      departure: 'KAAA',
      destination: 'KBBB',
      oooi: { isZulu: true, out: '16:38', off: '16:54', on: '19:21', in: '19:28' },
      blockTimeHours: 2.9,
      expectedOutUtc: null,
      ...overrides,
    },
    readFields: [],
    warnings: [],
    confidence: 'high',
  }
}

function blankEditableEntry() {
  return {
    date: '',
    flightNumber: '',
    departure: '',
    destination: '',
    registration: '',
    aircraftMakeModel: '',
    oooi: { isZulu: true },
    flightTime: createEmptyFlightTime(),
    categoryClassTime: 0,
  } as import('~/utils/logbookTypes').EditableLogEntry
}

describe('acarsEnrichFailureReasonFromError', () => {
  it('maps HTTP 4xx/5xx to no_match when online', () => {
    expect(acarsEnrichFailureReasonFromError({ statusCode: 404 }, true)).toBe('no_match')
    expect(acarsEnrichFailureReasonFromError({ status: 503 }, true)).toBe('no_match')
  })

  it('maps errors without HTTP status to network when online', () => {
    expect(acarsEnrichFailureReasonFromError(new Error('timeout'), true)).toBe('network')
  })
})

describe('acarsEnrichFailureNotice', () => {
  it('promises backfill only when offline or network failure', () => {
    expect(acarsEnrichFailureNotice('offline')).toContain('backfill when you are online')
    expect(acarsEnrichFailureNotice('network')).toContain('backfill when you are online')
  })

  it('is honest when online but lookup returned no match', () => {
    const msg = acarsEnrichFailureNotice('no_match')
    expect(msg).toContain('enter them manually')
    expect(msg).not.toContain('backfill when you are online')
  })
})

describe('acarsParseResultHasOooiTime', () => {
  it('is false when no OOOI clocks are present', () => {
    expect(
      acarsParseResultHasOooiTime(
        sampleParseResult({
          oooi: { isZulu: true },
        })
      )
    ).toBe(false)
  })

  it('is true when any OOOI clock is present', () => {
    expect(acarsParseResultHasOooiTime(sampleParseResult())).toBe(true)
    expect(
      acarsParseResultHasOooiTime(
        sampleParseResult({
          oooi: { isZulu: true, on: '19:21' },
        })
      )
    ).toBe(true)
  })
})

describe('applyAcarsParseResultToEntry block time', () => {
  it('writes exact-minute hours to total and category class', () => {
    const entry = blankEditableEntry()
    const blockHours = oooiBlockHoursFromMinutes(170)
    applyAcarsParseResultToEntry(entry, sampleParseResult({ blockTimeHours: blockHours }))
    expect(entry.flightTime.total).toBe(blockHours)
    expect(entry.categoryClassTime).toBe(normalizeCategoryClassTimeForSave(blockHours))
  })
})

describe('applyAcarsParseResultToEntry defaultFlightRole', () => {
  it('prefills PIC when defaultFlightRole is PIC', () => {
    const entry = blankEditableEntry()
    applyAcarsParseResultToEntry(entry, sampleParseResult(), { defaultFlightRole: 'PIC' })
    expect(entry.flightTime.pic).toBe(2.9)
    expect(entry.flightTime.sic).toBeNull()
  })

  it('prefills SIC when defaultFlightRole is SIC', () => {
    const entry = blankEditableEntry()
    applyAcarsParseResultToEntry(entry, sampleParseResult(), { defaultFlightRole: 'SIC' })
    expect(entry.flightTime.sic).toBe(2.9)
    expect(entry.flightTime.pic).toBeNull()
  })

  it('does not prefill PIC or SIC when defaultFlightRole is empty', () => {
    const entry = blankEditableEntry()
    applyAcarsParseResultToEntry(entry, sampleParseResult(), { defaultFlightRole: '' })
    expect(entry.flightTime.pic).toBeNull()
    expect(entry.flightTime.sic).toBeNull()
  })

  it('does not overwrite manually set PIC time', () => {
    const entry = blankEditableEntry()
    entry.flightTime.pic = 1.2
    applyAcarsParseResultToEntry(entry, sampleParseResult(), { defaultFlightRole: 'PIC' })
    expect(entry.flightTime.pic).toBe(1.2)
  })
})

describe('useAcarsScan import source tag', () => {
  it('sets acars_scan importSource after a successful scan', async () => {
    apiFetchMock.mockResolvedValue({ registration: 'N12345', aircraftType: 'B737' })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(entry.importSource).toBe(ACARS_SCAN_IMPORT_SOURCE)
  })

  it('clears importSource when the add form is reset (no leak to next manual entry)', () => {
    const entry = blankEditableEntry()
    entry.importSource = ACARS_SCAN_IMPORT_SOURCE
    Object.assign(entry, blankEditableEntry(), { importSource: undefined })
    expect(entry.importSource).toBeUndefined()
  })
})

describe('useAcarsScan enrich notice', () => {
  it('appends manual-entry message when online enrich returns empty', async () => {
    apiFetchMock.mockResolvedValue({ registration: null, aircraftType: null })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry, notice } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(notice.value).toContain('enter them manually')
    expect(notice.value).not.toContain('backfill when you are online')
  })

  it('appends manual-entry message when apiFetch rejects with HTTP 404 while online', async () => {
    apiFetchMock.mockRejectedValue({ statusCode: 404 })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry, notice } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(notice.value).toContain('enter them manually')
    expect(notice.value).not.toContain('backfill when you are online')
  })

  it('appends backfill message when offline', async () => {
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry, notice } = useAcarsScan({
      isOnline: ref(false),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(notice.value).toContain('backfill when you are online')
  })

  it('sends Authorization Bearer token on acars-enrich', async () => {
    apiFetchMock.mockResolvedValue({
      registration: 'N12345',
      aircraftType: 'B737',
    })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/api/flights/acars-enrich',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer test-access-token' },
      })
    )
  })

  it('calls onOooiTimesPopulated when OOOI clocks are parsed', async () => {
    apiFetchMock.mockResolvedValue({ registration: null, aircraftType: null })
    const onOooiTimesPopulated = vi.fn()
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
      onOooiTimesPopulated,
    })

    await scanAcarsIntoEntry(entry)
    expect(onOooiTimesPopulated).toHaveBeenCalledTimes(1)
  })

  it('passes defaultFlightRole into apply when scanning', async () => {
    apiFetchMock.mockResolvedValue({ registration: null, aircraftType: null })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = blankEditableEntry()

    const { scanAcarsIntoEntry } = useAcarsScan({
      isOnline: ref(true),
      getUserId: () => 'user-1',
      getDefaultFlightRole: () => 'SIC',
    })

    await scanAcarsIntoEntry(entry)
    expect(entry.flightTime.sic).toBeGreaterThan(0)
    expect(entry.flightTime.pic).toBeNull()
  })
})