import {
  createEmptyFlightTime,
  createEmptyPerformance,
  type FlightTimeBreakdown,
  type LogEntry,
} from './logbookTypes'
import { calculateTotalsReport, type AirplaneTotals } from './totalsReport'

export type AdminPilotPendingEntry = LogEntry & {
  pendingPublish: true
  pageId: string
  spreadNumber: number | null
}

export type AdminPilotApprovedPage = {
  id: string
  status: string
  spread_number?: number | null
  worker_corrections?: unknown
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function extractRows(source: unknown): Record<string, unknown>[] {
  if (Array.isArray(source)) {
    return source.filter((row): row is Record<string, unknown> => !!asRecord(row))
  }
  const record = asRecord(source)
  if (!record) return []
  for (const key of ['rows', 'flights', 'entries']) {
    if (Array.isArray(record[key])) {
      return (record[key] as unknown[]).filter((row): row is Record<string, unknown> => !!asRecord(row))
    }
  }
  return []
}

function readString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function readNumber(row: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key]
    if (value === '' || value === null || value === undefined) continue
    const n = typeof value === 'number' ? value : Number(value)
    if (Number.isFinite(n)) return n
  }
  return null
}

function flightTimeFromRow(row: Record<string, unknown>): FlightTimeBreakdown {
  const nested = asRecord(row.flight_time) ?? asRecord(row.flightTime) ?? {}
  const source = { ...nested, ...row }
  return {
    ...createEmptyFlightTime(),
    total: readNumber(source, ['total']),
    pic: readNumber(source, ['pic']),
    sic: readNumber(source, ['sic']),
    night: readNumber(source, ['night']),
    crossCountry: readNumber(source, ['crossCountry', 'cross_country', 'xc']),
    actualInstrument: readNumber(source, ['actualInstrument', 'actual_instrument', 'instrument']),
    simulatedInstrument: readNumber(source, ['simulatedInstrument', 'simulated_instrument']),
    dual: readNumber(source, ['dual']),
    solo: readNumber(source, ['solo']),
  }
}

function compareEntries(a: LogEntry, b: LogEntry): number {
  const dateCmp = (b.date || '').localeCompare(a.date || '')
  if (dateCmp !== 0) return dateCmp
  return (b.createdAt || '').localeCompare(a.createdAt || '')
}

export function pendingEntriesFromApprovedPages(
  pages: readonly AdminPilotApprovedPage[]
): AdminPilotPendingEntry[] {
  const pending: AdminPilotPendingEntry[] = []
  for (const page of pages) {
    if (page.status !== 'approved') continue
    const rows = extractRows(page.worker_corrections)
    rows.forEach((row, index) => {
      pending.push({
        id: `pending:${page.id}:${index}`,
        date: readString(row, ['date']),
        role: readString(row, ['role']) || 'PIC',
        aircraftCategoryClass:
          readString(row, ['aircraft_category_class', 'aircraftCategoryClass', 'category']) || 'ASEL',
        categoryClassTime: null,
        aircraftMakeModel: readString(row, ['aircraft_make_model', 'aircraftMakeModel', 'aircraft']),
        registration: readString(row, ['registration', 'tail']),
        flightNumber: readString(row, ['flight_number', 'flightNumber']) || null,
        departure: readString(row, ['departure', 'from']),
        destination: readString(row, ['destination', 'to']),
        route: readString(row, ['route']),
        trainingElements: '',
        trainingInstructor: '',
        instructorCertificate: '',
        flightConditions: [],
        remarks: readString(row, ['remarks']),
        flightTime: flightTimeFromRow(row),
        performance: createEmptyPerformance(),
        isPlat: true,
        pendingPublish: true,
        pageId: page.id,
        spreadNumber: page.spread_number ?? null,
      })
    })
  }
  return pending.sort(compareEntries)
}

export function filterAdminPilotLogbookEntries(input: {
  entries: readonly LogEntry[]
  pendingEntries: readonly AdminPilotPendingEntry[]
  platOnly: boolean
  includePending: boolean
}): Array<LogEntry | AdminPilotPendingEntry> {
  const pending = input.includePending ? [...input.pendingEntries] : []
  const published = [...input.entries]
  const combined = [...pending, ...published]
  const filtered = input.platOnly
    ? combined.filter((entry) => entry.isPlat === true || ('pendingPublish' in entry && entry.pendingPublish === true))
    : combined
  return filtered.sort(compareEntries)
}

export function computeAdminPilotLogbookTotals(entries: readonly LogEntry[]): AirplaneTotals {
  return calculateTotalsReport(entries, 'all').grandTotal.airplane
}
