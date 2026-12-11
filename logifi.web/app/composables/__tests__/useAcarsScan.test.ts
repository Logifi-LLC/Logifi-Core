import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import {
  acarsEnrichFailureNotice,
  acarsEnrichFailureReasonFromError,
} from '../useAcarsScan'

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: apiFetchMock,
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

describe('useAcarsScan enrich notice', () => {
  it('appends manual-entry message when online enrich returns empty', async () => {
    apiFetchMock.mockResolvedValue({ registration: null, aircraftType: null })
    const { useAcarsScan } = await import('../useAcarsScan')
    const entry = {
      date: '',
      flightNumber: '',
      departure: '',
      destination: '',
      registration: '',
      aircraftMakeModel: '',
      oooi: { isZulu: true },
      flightTime: { total: 0 },
      categoryClassTime: 0,
    } as import('~/utils/logbookTypes').EditableLogEntry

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
    const entry = {
      date: '',
      flightNumber: '',
      departure: '',
      destination: '',
      registration: '',
      aircraftMakeModel: '',
      oooi: { isZulu: true },
      flightTime: { total: 0 },
      categoryClassTime: 0,
    } as import('~/utils/logbookTypes').EditableLogEntry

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
    const entry = {
      date: '',
      flightNumber: '',
      departure: '',
      destination: '',
      registration: '',
      aircraftMakeModel: '',
      oooi: { isZulu: true },
      flightTime: { total: 0 },
      categoryClassTime: 0,
    } as import('~/utils/logbookTypes').EditableLogEntry

    const { scanAcarsIntoEntry, notice } = useAcarsScan({
      isOnline: ref(false),
      getUserId: () => 'user-1',
    })

    await scanAcarsIntoEntry(entry)
    expect(notice.value).toContain('backfill when you are online')
  })
})