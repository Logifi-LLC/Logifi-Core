import { Capacitor, registerPlugin } from '@capacitor/core'
import { ref, watch, type Ref } from 'vue'
import type { EditableLogEntry, LogEntry } from '~/utils/logbookTypes'
import { parseAcarsLines, type AcarsOcrLine, type AcarsParseResult } from '~/utils/acarsParser'
import { apiFetch } from '~/utils/apiFetch'
import {
  dequeueAcarsEnrichPending,
  enqueueAcarsEnrichPending,
  readAcarsEnrichPending,
  type AcarsEnrichPendingItem,
} from '~/utils/acarsEnrichPending'
import {
  getEntryFromIndexedDB,
  updateEntryInIndexedDB,
} from '~/utils/indexedDB'
import {
  normalizeCategoryClassTimeForSave,
  normalizeEntryFlightTimeForSave,
} from '~/utils/entryFormFieldValidation'
import { withTimeout } from '~/utils/promiseTimeout'

const ACARS_ENRICH_TIMEOUT_MS = 6_000

/** Quiet provenance tag for entries prefilled via iOS ACARS scan (not a file import). */
export const ACARS_SCAN_IMPORT_SOURCE = 'acars_scan'
import { useAuth } from '~/composables/useAuth'
import { useSyncQueue } from '~/composables/useSyncQueue'

type ScanSource = 'prompt' | 'camera' | 'photos'

interface AcarsScannerPlugin {
  scanAcars(options?: { source?: ScanSource }): Promise<{
    lines: AcarsOcrLine[]
    fullText?: string
    cancelled?: boolean
  }>
}

function isIosNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'
}

let acarsScannerPlugin: AcarsScannerPlugin | null = null

function getAcarsScanner(): AcarsScannerPlugin {
  if (!acarsScannerPlugin) {
    acarsScannerPlugin = registerPlugin<AcarsScannerPlugin>('AcarsScanner')
  }
  return acarsScannerPlugin
}

function normalizeAirport(code: string | null | undefined): string {
  const c = (code ?? '').trim().toUpperCase()
  if (c.length === 4 && c.startsWith('K')) return c.slice(1)
  return c
}

function airportDisplay(code: string | null | undefined): string {
  const c = (code ?? '').trim().toUpperCase()
  if (c.length === 3 && /^[A-Z]{3}$/.test(c)) return `K${c}`
  return c
}

export type AcarsScanNotice = string | null

export type AcarsEnrichFailureReason = 'offline' | 'network' | 'no_match'

export function acarsEnrichFailureNotice(reason: AcarsEnrichFailureReason): string {
  if (reason === 'offline' || reason === 'network') {
    return 'Tail and aircraft type will backfill when you are online.'
  }
  return 'Could not look up tail and aircraft type right now — enter them manually.'
}

export function acarsEnrichFailureReasonFromError(
  err: unknown,
  isOnline: boolean
): AcarsEnrichFailureReason {
  if (!isOnline) return 'offline'
  if (err && typeof err === 'object') {
    const e = err as {
      statusCode?: number
      status?: number
      response?: { status?: number }
    }
    const httpStatus = e.statusCode ?? e.status ?? e.response?.status
    if (typeof httpStatus === 'number' && httpStatus >= 400) return 'no_match'
  }
  return 'network'
}

export interface AcarsEnrichContext {
  flightNumber: string
  departureDate: string
  depAirport: string
  arrAirport: string
  expectedOutUtc?: string
}

export type DefaultFlightRolePref = '' | 'PIC' | 'SIC'

function isFlightTimeSeatUnset(value: number | null | undefined): boolean {
  return value == null || value === 0
}

export function acarsParseResultHasOooiTime(result: AcarsParseResult): boolean {
  const { oooi } = result.fields
  return Boolean(oooi.out || oooi.off || oooi.on || oooi.in)
}

export function applyAcarsParseResultToEntry(
  entry: EditableLogEntry,
  result: AcarsParseResult,
  opts?: { defaultFlightRole?: DefaultFlightRolePref }
): AcarsEnrichContext | null {
  const { fields } = result
  if (fields.date) entry.date = fields.date
  if (fields.flightNumber) entry.flightNumber = fields.flightNumber
  if (fields.departure) entry.departure = airportDisplay(fields.departure)
  if (fields.destination) entry.destination = airportDisplay(fields.destination)
  if (!entry.oooi) entry.oooi = { isZulu: true }
  entry.oooi.isZulu = true
  if (fields.oooi.out) entry.oooi.out = fields.oooi.out
  if (fields.oooi.off) entry.oooi.off = fields.oooi.off
  if (fields.oooi.on) entry.oooi.on = fields.oooi.on
  if (fields.oooi.in) entry.oooi.in = fields.oooi.in
  const blockHours =
    fields.blockTimeHours != null
      ? normalizeEntryFlightTimeForSave(fields.blockTimeHours)
      : entry.flightTime.total
  if (fields.blockTimeHours != null) {
    entry.flightTime.total = blockHours
    entry.categoryClassTime = normalizeCategoryClassTimeForSave(fields.blockTimeHours)
  }
  const defaultFlightRole = opts?.defaultFlightRole ?? ''
  if (defaultFlightRole === 'PIC' && blockHours != null && isFlightTimeSeatUnset(entry.flightTime.pic)) {
    entry.flightTime.pic = blockHours
  } else if (
    defaultFlightRole === 'SIC' &&
    blockHours != null &&
    isFlightTimeSeatUnset(entry.flightTime.sic)
  ) {
    entry.flightTime.sic = blockHours
  }

  if (!fields.flightNumber || !fields.date || !fields.departure || !fields.destination) {
    return null
  }
  return {
    flightNumber: fields.flightNumber,
    departureDate: fields.date,
    depAirport: normalizeAirport(fields.departure),
    arrAirport: normalizeAirport(fields.destination),
    expectedOutUtc: fields.expectedOutUtc ?? undefined,
  }
}

export function useAcarsScan(options: {
  isOnline: Ref<boolean>
  getUserId: () => string | null
  getDefaultFlightRole?: () => DefaultFlightRolePref
  onOooiTimesPopulated?: () => void
}) {
  const { getAccessToken } = useAuth()
  const notice = ref<AcarsScanNotice>(null)
  const scanning = ref(false)
  let lastEnrichContext: AcarsEnrichContext | null = null
  const { addToQueue } = useSyncQueue()

  function buildNotice(result: AcarsParseResult): string {
    if (result.confidence === 'none') {
      return 'Could not read this ACARS screen. Enter the flight manually.'
    }
    const readCount = result.readFields.length
    const missing =
      result.warnings.length > 0 ? ` Missing: ${result.warnings.join('; ')}.` : ''
    return `Read ${readCount} field${readCount === 1 ? '' : 's'} from ACARS. Review and add Crew, Actual, Holds, or Approaches before saving.${missing}`
  }

  function authHeaders(): Record<string, string> {
    const token = getAccessToken()
    if (!token) return {}
    return { Authorization: `Bearer ${token}` }
  }

  async function enrichTailAndType(
    entry: EditableLogEntry,
    context: AcarsEnrichContext
  ): Promise<{ ok: true } | { ok: false; reason: AcarsEnrichFailureReason }> {
    if (!options.isOnline.value) return { ok: false, reason: 'offline' }
    try {
      const response = await withTimeout(
        apiFetch<{
          registration: string | null
          aircraftType: string | null
        }>('/api/flights/acars-enrich', {
          method: 'POST',
          headers: authHeaders(),
          body: {
            flightNumber: context.flightNumber,
            departureDate: context.departureDate,
            depAirport: context.depAirport,
            arrAirport: context.arrAirport,
            expectedOutUtc: context.expectedOutUtc,
          },
        }),
        ACARS_ENRICH_TIMEOUT_MS,
        'ACARS enrich'
      )
      let filled = false
      if (response.registration && !entry.registration.trim()) {
        entry.registration = response.registration.toUpperCase()
        filled = true
      }
      if (response.aircraftType && !entry.aircraftMakeModel.trim()) {
        entry.aircraftMakeModel = response.aircraftType.toUpperCase()
        filled = true
      }
      return filled ? { ok: true } : { ok: false, reason: 'no_match' }
    } catch (err) {
      return {
        ok: false,
        reason: acarsEnrichFailureReasonFromError(err, options.isOnline.value),
      }
    }
  }

  async function scanAcarsIntoEntry(entry: EditableLogEntry): Promise<void> {
    if (!isIosNative()) return
    scanning.value = true
    notice.value = null
    lastEnrichContext = null
    try {
      const scan = await getAcarsScanner().scanAcars({ source: 'prompt' })
      if (scan.cancelled) return
      const result = parseAcarsLines(scan.lines ?? [])
      notice.value = buildNotice(result)
      if (acarsParseResultHasOooiTime(result)) {
        options.onOooiTimesPopulated?.()
      }
      const context = applyAcarsParseResultToEntry(entry, result, {
        defaultFlightRole: options.getDefaultFlightRole?.() ?? '',
      })
      if (result.confidence !== 'none') {
        entry.importSource = ACARS_SCAN_IMPORT_SOURCE
      }
      if (!context) return
      lastEnrichContext = context
      const enriched = await enrichTailAndType(entry, context)
      if (!enriched.ok) {
        notice.value = `${notice.value ?? ''} ${acarsEnrichFailureNotice(enriched.reason)}`.trim()
      }
    } catch (err) {
      console.warn('[useAcarsScan] scan failed', err)
      notice.value = 'ACARS scan failed. Try again or enter the flight manually.'
    } finally {
      scanning.value = false
    }
  }

  function queueBackfillAfterSave(entry: LogEntry, userId: string): void {
    const needsTail = !entry.registration?.trim()
    const needsType = !entry.aircraftMakeModel?.trim()
    if (!needsTail && !needsType) {
      lastEnrichContext = null
      return
    }
    const context =
      lastEnrichContext ??
      (entry.flightNumber && entry.date && entry.departure && entry.destination
        ? {
            flightNumber: entry.flightNumber,
            departureDate: entry.date,
            depAirport: normalizeAirport(entry.departure),
            arrAirport: normalizeAirport(entry.destination),
          }
        : null)
    if (!context) return
    enqueueAcarsEnrichPending(userId, {
      entryId: entry.id,
      flightNumber: context.flightNumber,
      departureDate: context.departureDate,
      depAirport: context.depAirport,
      arrAirport: context.arrAirport,
      expectedOutUtc: context.expectedOutUtc,
      createdAt: new Date().toISOString(),
    })
    lastEnrichContext = null
  }

  async function processPendingBackfillForUser(userId: string): Promise<void> {
    if (!options.isOnline.value) return
    const pending = readAcarsEnrichPending(userId)
    for (const item of pending) {
      await applyPendingItem(item, userId)
    }
  }

  async function applyPendingItem(item: AcarsEnrichPendingItem, userId: string): Promise<void> {
    try {
      const response = await withTimeout(
        apiFetch<{
          registration: string | null
          aircraftType: string | null
        }>('/api/flights/acars-enrich', {
          method: 'POST',
          headers: authHeaders(),
          body: {
            flightNumber: item.flightNumber,
            departureDate: item.departureDate,
            depAirport: item.depAirport,
            arrAirport: item.arrAirport,
            expectedOutUtc: item.expectedOutUtc,
          },
        }),
        ACARS_ENRICH_TIMEOUT_MS,
        'ACARS enrich'
      )
      const stored = await getEntryFromIndexedDB(item.entryId)
      if (!stored) {
        dequeueAcarsEnrichPending(userId, item.entryId)
        return
      }
      const entry = { ...stored }
      let changed = false
      if (response.registration && !entry.registration?.trim()) {
        entry.registration = response.registration.toUpperCase()
        changed = true
      }
      if (response.aircraftType && !entry.aircraftMakeModel?.trim()) {
        entry.aircraftMakeModel = response.aircraftType.toUpperCase()
        changed = true
      }
      if (!changed) {
        dequeueAcarsEnrichPending(userId, item.entryId)
        return
      }
      await updateEntryInIndexedDB(entry, { userId, synced: false })
      await addToQueue(
        'update',
        entry.id,
        {
          id: entry.id,
          registration: entry.registration,
          aircraft_make_model: entry.aircraftMakeModel,
        },
        userId
      )
      dequeueAcarsEnrichPending(userId, item.entryId)
    } catch {
      // keep in queue for a later reconnect
    }
  }

  watch(
    () => options.isOnline.value,
    (online) => {
      const userId = options.getUserId()
      if (online && userId) void processPendingBackfillForUser(userId)
    }
  )

  return {
    notice,
    scanning,
    scanAcarsIntoEntry,
    queueBackfillAfterSave,
    processPendingBackfillForUser,
    isIosAcarsAvailable: isIosNative(),
  }
}