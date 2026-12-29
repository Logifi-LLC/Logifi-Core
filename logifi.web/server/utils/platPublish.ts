import type { Database } from '../../app/types/database'
import { normalizePlatCategoryClass } from '../../app/utils/platOpsView'
import { absorbQualificationTags } from '../../app/utils/qualificationTags'
import { inferCategoryClassFromAircraftHints } from '../../shared/logbookDataBridge/importMappers'

const SIM_PLACEHOLDER = 'SIM'

export type PlatFlightRow = Record<string, unknown>

export type PlatPublishPage = {
  id: string
  user_id: string
  session_id?: string | null
  status: string
  worker_corrections: unknown
  ai_extracted: unknown
}

export type PlatPublishPageError = {
  pageId: string
  messages: string[]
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
    ['ffs', ['ffs']],
    ['ftd', ['ftd']],
    ['atd', ['atd']],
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
  const approachType = readString(
    { ...performance, ...row },
    ['approachType', 'approach_type']
  )
  if (approachType) performance.approachType = approachType
  if (!Array.isArray(performance.approaches) && Array.isArray(row.approachesList)) {
    performance.approaches = row.approachesList
  }
  return performance
}

function readString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function readBool(value: unknown): boolean | null {
  if (value === true) return true
  if (value === false) return false
  return null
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

export function platRowMappingError(row: PlatFlightRow): string | null {
  const date = readString(row, ['date'])
  const aircraft = readString(row, ['aircraft_make_model', 'aircraftMakeModel', 'aircraft'])
  const logbookType =
    readString(row, ['logbook_type', 'logbookType']) === 'simulator' ? 'simulator' : 'flight'
  const registration = readString(row, ['registration', 'tail'])
  const departure = readString(row, ['departure', 'from'])
  const destination = readString(row, ['destination', 'to'])
  const sim = logbookType === 'simulator'
  if (!date) return 'Date is required'
  if (!aircraft) return 'Aircraft is required'
  if (!sim && !registration) return 'Tail is required'
  if (!sim && !destination) return 'Destination is required'
  const category =
    normalizePlatCategoryClass(
      readString(row, ['aircraft_category_class', 'aircraftCategoryClass', 'category'])
    ) || inferCategoryClassFromAircraftHints('', aircraft)
  if (!category) return 'Category is required'
  if (!sim && !departure) return 'Departure is required'
  return null
}

export function preparePlatPagePublish(page: PlatPublishPage): {
  entries: PlatFlightRow[]
  errors: string[]
} {
  if (linkedPrimaryPageId(page.worker_corrections)) {
    return { entries: [], errors: [] }
  }
  const rows = verifiedRowsForPage(page)
  if (rows.length === 0) {
    return { entries: [], errors: ['No flights to publish'] }
  }
  const errors: string[] = []
  for (let i = 0; i < rows.length; i++) {
    const message = platRowMappingError(rows[i]!)
    if (message) errors.push(`Row ${i + 1}: ${message}`)
  }
  return { entries: errors.length ? [] : rows, errors }
}

export function mapPlatRowToLogEntry(input: {
  userId: string
  pageId: string
  batchId: string
  row: PlatFlightRow
}): LogEntryInsert | null {
  if (platRowMappingError(input.row)) return null

  const date = readString(input.row, ['date'])
  const aircraft = readString(input.row, ['aircraft_make_model', 'aircraftMakeModel', 'aircraft'])
  const logbookType =
    readString(input.row, ['logbook_type', 'logbookType']) === 'simulator' ? 'simulator' : 'flight'
  const sim = logbookType === 'simulator'
  const registration = readString(input.row, ['registration', 'tail']) || (sim ? SIM_PLACEHOLDER : '')
  const departure = readString(input.row, ['departure', 'from']) || (sim ? SIM_PLACEHOLDER : '')
  const destination = readString(input.row, ['destination', 'to']) || (sim ? SIM_PLACEHOLDER : '')

  const role = readString(input.row, ['role']) || 'PIC'
  const category =
    normalizePlatCategoryClass(
      readString(input.row, ['aircraft_category_class', 'aircraftCategoryClass', 'category'])
    ) || inferCategoryClassFromAircraftHints('', aircraft)
  const flightTime = buildFlightTime(input.row)
  const performance = buildPerformance(input.row)
  const conditions = readStringList(input.row.flight_conditions ?? input.row.flightConditions)
  const folded = absorbQualificationTags({
    aircraftMakeModel: aircraft,
    tags: readStringList(input.row.tags),
    isTurbine: readBool(input.row.is_turbine ?? input.row.isTurbine),
    isComplex: readBool(input.row.is_complex ?? input.row.isComplex),
  })
  const categoryClassTime = readNumber(input.row, ['category_class_time', 'categoryClassTime'])

  return {
    user_id: input.userId,
    date,
    role,
    aircraft_category_class: category,
    category_class_time: categoryClassTime ?? null,
    aircraft_make_model: aircraft,
    registration,
    departure,
    destination,
    route: readString(input.row, ['route']) || null,
    flight_number: readString(input.row, ['flight_number', 'flightNumber']) || null,
    training_elements: readString(input.row, ['training_elements', 'trainingElements']) || null,
    training_instructor: readString(input.row, ['training_instructor', 'trainingInstructor']) || null,
    remarks: readString(input.row, ['remarks']) || null,
    flight_time: flightTime,
    performance,
    flight_conditions: conditions,
    tags: folded.tags ?? [],
    logbook_type: logbookType,
    is_turbine: folded.isTurbine === true ? true : folded.isTurbine === false ? false : null,
    is_complex: folded.isComplex === true ? true : folded.isComplex === false ? false : null,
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
