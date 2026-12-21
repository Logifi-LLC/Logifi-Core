import type { Database } from '../../app/types/database'

export type PlatFlightRow = Record<string, unknown>

export type PlatPublishPage = {
  id: string
  user_id: string
  status: string
  worker_corrections: unknown
  ai_extracted: unknown
}

type LogEntryInsert = Database['public']['Tables']['log_entries']['Insert']

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readNumber(row: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = row[key]
    if (value === '' || value === null || value === undefined) continue
    const n = typeof value === 'number' ? value : Number(value)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function numbersOnly(
  source: Record<string, unknown>,
  fallbackTotal: unknown
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(source)) {
    const n = typeof value === 'number' ? value : Number(value)
    if (Number.isFinite(n)) out[key] = n
  }
  if (out.total === undefined) {
    const n = typeof fallbackTotal === 'number' ? fallbackTotal : Number(fallbackTotal)
    if (Number.isFinite(n)) out.total = n
  }
  return out
}

function buildFlightTime(row: PlatFlightRow): Record<string, number> {
  const flightTime = numbersOnly(
    asRecord(row.flight_time) ?? asRecord(row.flightTime) ?? {},
    row.total
  )
  const aliases: Array<[string, string[]]> = [
    ['pic', ['pic']],
    ['sic', ['sic']],
    ['night', ['night']],
    ['crossCountry', ['crossCountry', 'cross_country', 'xc']],
    ['actualInstrument', ['actualInstrument', 'actual_instrument', 'instrument']],
    ['simulatedInstrument', ['simulatedInstrument', 'simulated_instrument']],
    ['dual', ['dual', 'dualReceived', 'dual_received', 'dualR']],
    ['dualGiven', ['dualGiven', 'dual_given', 'dualG']],
    ['solo', ['solo']],
    ['nvg', ['nvg']],
  ]
  for (const [dest, keys] of aliases) {
    if (flightTime[dest] !== undefined) continue
    const n = readNumber(row, keys)
    if (n !== undefined) flightTime[dest] = n
  }
  return flightTime
}

function buildPerformance(row: PlatFlightRow): Record<string, unknown> {
  const performance = { ...(asRecord(row.performance) ?? {}) }
  const dayLandings = readNumber(
    { ...performance, ...row },
    ['dayLandings', 'day_landings']
  )
  const nightLandings = readNumber(
    { ...performance, ...row },
    ['nightLandings', 'night_landings']
  )
  if (dayLandings !== undefined) performance.dayLandings = dayLandings
  if (nightLandings !== undefined) performance.nightLandings = nightLandings
  const approachCount = readNumber(
    { ...performance, ...row },
    ['approachCount', 'approach_count', 'approaches', 'approach']
  )
  if (approachCount !== undefined) performance.approachCount = approachCount
  return performance
}

function readString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

export function extractPlatFlightRows(source: unknown): PlatFlightRow[] {
  if (Array.isArray(source)) {
    return source.filter((row): row is PlatFlightRow => !!asRecord(row))
  }
  const record = asRecord(source)
  if (!record) return []
  for (const key of ['rows', 'flights', 'entries']) {
    if (Array.isArray(record[key])) {
      return (record[key] as unknown[]).filter((row): row is PlatFlightRow => !!asRecord(row))
    }
  }
  return []
}

export function linkedPrimaryPageId(corrections: unknown): string | null {
  const record = asRecord(corrections)
  const value = record?.linkedPrimaryPageId
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function verifiedRowsForPage(page: PlatPublishPage): PlatFlightRow[] {
  if (linkedPrimaryPageId(page.worker_corrections)) return []
  const corrections = extractPlatFlightRows(page.worker_corrections)
  if (corrections.length > 0) return corrections
  return extractPlatFlightRows(page.ai_extracted)
}

export function collectImportedPlatPageIds(
  pages: PlatPublishPage[],
  importedPrimaryIds: string[]
): string[] {
  const imported = new Set(importedPrimaryIds)
  const ids = [...importedPrimaryIds]
  for (const page of pages) {
    if (imported.has(page.id) || page.status !== 'approved') continue
    const primaryId = linkedPrimaryPageId(page.worker_corrections)
    if (primaryId && imported.has(primaryId)) {
      imported.add(page.id)
      ids.push(page.id)
    }
  }
  return ids
}

export function selectPagesToPublish(pages: PlatPublishPage[]): PlatPublishPage[] {
  return pages.filter((page) => page.status === 'approved')
}

export function mapPlatRowToLogEntry(input: {
  userId: string
  pageId: string
  batchId: string
  row: PlatFlightRow
}): LogEntryInsert | null {
  const date = readString(input.row, ['date'])
  const aircraft = readString(input.row, ['aircraft_make_model', 'aircraftMakeModel', 'aircraft'])
  const registration = readString(input.row, ['registration', 'tail'])
  const departure = readString(input.row, ['departure', 'from'])
  const destination = readString(input.row, ['destination', 'to'])
  if (!date || !aircraft || !registration || !departure || !destination) return null

  const role = readString(input.row, ['role']) || 'PIC'
  const category = readString(input.row, ['aircraft_category_class', 'aircraftCategoryClass', 'category']) || 'ASEL'
  const flightTime = buildFlightTime(input.row)
  const performance = buildPerformance(input.row)
  const conditions = Array.isArray(input.row.flight_conditions)
    ? input.row.flight_conditions.filter((item): item is string => typeof item === 'string')
    : Array.isArray(input.row.flightConditions)
      ? input.row.flightConditions.filter((item): item is string => typeof item === 'string')
      : []

  return {
    user_id: input.userId,
    date,
    role,
    aircraft_category_class: category,
    aircraft_make_model: aircraft,
    registration,
    departure,
    destination,
    route: readString(input.row, ['route']) || null,
    flight_number: readString(input.row, ['flight_number', 'flightNumber']) || null,
    remarks: readString(input.row, ['remarks']) || null,
    flight_time: flightTime,
    performance,
    flight_conditions: conditions,
    is_imported: true,
    import_source: 'plat',
    import_batch_id: input.batchId,
    is_plat: true,
    plat_page_id: input.pageId,
    import_metadata: { source: 'plat', plat_page_id: input.pageId },
  }
}

export function pagesShareOnePilot(pages: PlatPublishPage[]): string | null {
  if (pages.length === 0) return null
  const userId = pages[0]?.user_id
  if (!userId) return null
  return pages.every((page) => page.user_id === userId) ? userId : null
}
