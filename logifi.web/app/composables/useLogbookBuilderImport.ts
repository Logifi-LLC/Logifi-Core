import { unref } from 'vue'
import type { LogEntry } from '~/utils/logbookTypes'
import { absorbQualificationTags } from '~/utils/qualificationTags'
import {
  createEmptyFlightTime,
  createEmptyPerformance,
  createEmptyOOOI,
  getApproachesFromPerformance,
} from '~/utils/logbookTypes'
import {
  buildDigifiFeedbackContextFromRow,
  buildDigifiFeedbackContextKey,
  normalizeDigifiFeedbackValue,
} from '~/utils/digifiFeedback'
import { createEmptyBuilderRow, type BuilderRow, type BuilderColumn } from '~/utils/logbookBuilderTypes'
import type { LogbookColumnKey } from '~/utils/logbookTypes'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { useValidation } from '~/composables/useValidation'
import { useAuth } from '~/composables/useAuth'
import { supabase } from '~/lib/supabase'
import {
  saveEntryToIndexedDB,
  initIndexedDB,
  getAllEntriesFromIndexedDB,
  getSyncQueue,
  updateSyncQueueEntry,
  getEntryFromIndexedDB,
  updateEntryInIndexedDB,
} from '~/utils/indexedDB'
import { useSyncQueue } from '~/composables/useSyncQueue'
import { clearBuilderDraft } from '~/composables/useLogbookBuilderDraft'
import {
  buildAircraftTailIndex,
  type AircraftTailIndex,
  resolveAircraftByTail,
} from '../../shared/aircraftTailIndex'
import {
  applySimulatorImport,
  inferLogbookType,
  parseSimDeviceType,
  type SimDeviceType,
} from '~/utils/importSimulator'
import { sanitizeFlightConditions } from '~/utils/flightConditions'
import { isDigifiDateIsoResolved, normalizeDigifiDateCell } from '~/utils/digifiDateNormalize'
import type { DigifiSpreadYearState } from '~/utils/digifiSpreadYear'
import {
  customColumnTagsOnRows,
  deriveNightFromDayAndTotal,
  mergeEntryTags,
  tagsForCustomColumns,
  userTagPresetsToCreate,
} from '~/utils/digifiDayAndCustomColumns'
import {
  normalizeImportNumber,
  parseImportDuration,
} from '../../shared/logbookDataBridge/formatters'
import { buildDigifiColumnCorrectionCounts } from '../../shared/digifiColumnCorrectionCounts'
import { apiFetch } from '~/utils/apiFetch'

function generateEntryId(): string {
  return crypto.randomUUID?.() ?? `entry-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function parseDurationCell(
  val: string | undefined,
  exactImportDurations?: boolean
): number | null {
  return parseImportDuration(val, exactImportDurations ? { exactMinutes: true } : undefined)
}

function parseCountCell(val: string | undefined): number | null {
  return normalizeImportNumber(val)
}

function parseFromTo(val: string): { departure: string; destination: string; route: string } {
  const raw = (val || '').trim()
  const parts = raw.split(/\s*[→\-–]\s*|\s+/).map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) {
    return {
      departure: parts[0] || 'UNKNOWN',
      destination: parts[1] || 'UNKNOWN',
      route: parts.slice(2).join(' ') || '',
    }
  }
  if (parts.length === 1) {
    return { departure: parts[0] || 'UNKNOWN', destination: 'UNKNOWN', route: '' }
  }
  return { departure: 'UNKNOWN', destination: 'UNKNOWN', route: '' }
}

export interface GridToEntriesOptions {
  columns: BuilderColumn[]
  rows: BuilderRow[]
  /** Default role when no Role column value (e.g. 'Dual Received'). */
  defaultRole?: string
  /** Default year when date is partial (e.g. MM/DD). Null = use current year. */
  defaultYear?: number | null
  /** Known tail → make/model index from existing logbook entries. */
  tailIndex?: AircraftTailIndex
  /** Preserve H:MM minutes for LogTen handoff (default import still rounds to tenths). */
  exactImportDurations?: boolean
}

async function loadTailIndexForImport(userId: string): Promise<AircraftTailIndex> {
  await initIndexedDB()
  const entries = await getAllEntriesFromIndexedDB(userId)
  return buildAircraftTailIndex(entries)
}

/** Parse YYYY-MM-DD to { y, m, d } or null. */
function parseIsoDate(iso: string): { y: number; m: number; d: number } | null {
  const match = (iso || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!match) return null
  const y = parseInt(match[1], 10)
  const m = parseInt(match[2], 10)
  const d = parseInt(match[3], 10)
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || m < 1 || m > 12 || d < 1 || d > 31) return null
  return { y, m, d }
}

const normalizeDateWithRollover = normalizeDigifiDateCell

/** Normalize role from builder cell (e.g. "Student" -> "Dual Received"). */
function normalizeRoleFromCell(val: string): string {
  const v = (val || '').trim()
  if (!v) return ''
  if (/student|dual\s*received/i.test(v)) return 'Dual Received'
  return v
}

/** Rows gridToEntries turns into entries, in the same order (one entry per row). */
export function builderRowsWithData(columns: BuilderColumn[], rows: BuilderRow[]): BuilderRow[] {
  return rows.filter((row) => columns.some((col) => (row.cells?.[col.id] ?? '').trim() !== ''))
}

/** Build LogEntry[] from grid rows using column mapping. Only includes rows that have at least one non-empty cell. */
export function gridToEntries(options: GridToEntriesOptions): LogEntry[] {
  const {
    columns,
    rows,
    defaultRole = 'PIC',
    defaultYear,
    tailIndex,
    exactImportDurations,
  } = options
  const parseDuration = (val: string | undefined) =>
    parseDurationCell(val, exactImportDurations)
  const sortedCols = [...columns].sort((a, b) => a.order - b.order)
  const entries: LogEntry[] = []
  let lastDateIso: string | null = null
  const spreadYear: DigifiSpreadYearState = { year: null }

  for (const row of builderRowsWithData(columns, rows)) {
    const cells = row.cells ?? {}

    const flightTime = createEmptyFlightTime()
    const performance = createEmptyPerformance()
    let date = ''
    let departure = 'UNKNOWN'
    let destination = 'UNKNOWN'
    let route = ''
    let aircraftMakeModel = 'Unknown'
    let registration = ''
    let aircraftCategoryClass = ''
    let remarks = ''
    let flightNumber: string | null = null
    let flightConditions: string[] = []
    let isSimulator = false
    let simulatorCellValue = ''
    let simDeviceType: SimDeviceType | null = null
    let rowRole = ''
    let trainingElements = ''
    let trainingInstructor = ''
    let dayRaw = ''
    let nightBlank = true

    for (const col of sortedCols) {
      const val = (cells[col.id] ?? '').trim()
      if (col.columnKind === 'day' && val && !dayRaw) dayRaw = val
      const key = col.fieldKey
      if (!key) continue
      switch (key) {
        case 'date':
          date = val || date
          break
        case 'fromTo': {
          const ft = parseFromTo(val)
          if (ft.departure !== 'UNKNOWN' || ft.destination !== 'UNKNOWN') {
            departure = ft.departure
            destination = ft.destination
            route = ft.route
          }
          break
        }
        case 'departure':
          if (val) departure = val
          break
        case 'destination':
          if (val) destination = val
          break
        case 'route':
          if (val) route = val
          break
        case 'simulator':
          if (val.trim()) {
            isSimulator = true
            simulatorCellValue = val
            const fromCell = parseSimDeviceType(val)
            if (fromCell) simDeviceType = fromCell
          }
          break
        case 'role':
          if (val) rowRole = normalizeRoleFromCell(val) || val.trim()
          break
        case 'categoryClass': {
          const ccVal = (col as { categoryClassValue?: string }).categoryClassValue
          if (ccVal && val) {
            aircraftCategoryClass = ccVal
            flightTime.total = parseDuration(val) ?? flightTime.total
          } else if (val) {
            aircraftCategoryClass = val.trim()
          }
          const fromCategory = parseSimDeviceType(aircraftCategoryClass)
          if (fromCategory && !isSimulator) {
            isSimulator = true
            simDeviceType = fromCategory
          }
          break
        }
        case 'aircraft':
          if (val) aircraftMakeModel = val
          break
        case 'identification':
          if (val) registration = val
          break
        case 'flightNumber':
          if (val) flightNumber = val
          break
        case 'conditions':
          if (val) {
            const tokens = val.split(/[;,]/).map((c) => c.trim()).filter(Boolean)
            flightConditions = sanitizeFlightConditions(tokens)
          }
          break
        case 'remarks':
          if (val) remarks = val
          break
        case 'pic':
          flightTime.pic = parseDuration(val) ?? flightTime.pic
          break
        case 'sic':
          flightTime.sic = parseDuration(val) ?? flightTime.sic
          break
        case 'dualR':
          flightTime.dual = parseDuration(val) ?? flightTime.dual
          break
        case 'solo':
          flightTime.solo = parseDuration(val) ?? flightTime.solo
          break
        case 'night':
          if (val) nightBlank = false
          flightTime.night = parseDuration(val) ?? flightTime.night
          break
        case 'nvg':
          flightTime.nvg = parseDuration(val) ?? flightTime.nvg
          break
        case 'actual':
          flightTime.actualInstrument = parseDuration(val) ?? flightTime.actualInstrument
          break
        case 'hood':
          flightTime.simulatedInstrument = parseDuration(val) ?? flightTime.simulatedInstrument
          break
        case 'dualG':
          flightTime.dualGiven = parseDuration(val) ?? flightTime.dualGiven
          break
        case 'xc':
          flightTime.crossCountry = parseDuration(val) ?? flightTime.crossCountry
          break
        case 'dayLandings':
          performance.dayLandings = parseCountCell(val) ?? performance.dayLandings
          break
        case 'nightLandings':
          performance.nightLandings = parseCountCell(val) ?? performance.nightLandings
          break
        case 'approach':
          performance.approachCount = parseCountCell(val) ?? performance.approachCount
          break
        case 'approachType':
          if (val) performance.approachType = val
          break
        case 'pilots':
          if (val) trainingElements = val
          break
        case 'pilotRole':
          if (val) trainingInstructor = val
          break
        case 'total':
          flightTime.total = parseDuration(val) ?? flightTime.total
          break
        default:
          break
      }
    }

    const rawDateStr = date
    const baseYear =
      typeof defaultYear === 'number' && Number.isFinite(defaultYear)
        ? defaultYear
        : new Date().getFullYear()
    date = normalizeDateWithRollover(date, defaultYear, lastDateIso, spreadYear)
    if (rawDateStr.trim() && !isDigifiDateIsoResolved(date)) {
      date = ''
    }
    if (rawDateStr.trim() && isDigifiDateIsoResolved(date)) {
      lastDateIso = date

      // If the user entered a two-digit year (MM/DD/YY) and it changed the year
      // away from the builder's base/default year, append a note to remarks.
      const overrideMatch = rawDateStr.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/)
      const parsedNorm = parseIsoDate(date)
      if (overrideMatch && parsedNorm && parsedNorm.y !== baseYear) {
        const note = `Date year override (builder): ${rawDateStr.trim()} → ${date}`
        remarks = remarks ? `${remarks} | ${note}` : note
      }
    }

    if (nightBlank && dayRaw) {
      const derivedNight = deriveNightFromDayAndTotal(dayRaw, flightTime.total)
      if (derivedNight != null) flightTime.night = derivedNight
    }

    if ((flightTime.night ?? 0) > 0 && !flightConditions.includes('nightVfr')) {
      flightConditions = [...flightConditions, 'nightVfr']
    }
    if ((flightTime.actualInstrument ?? 0) > 0) {
      if (!flightConditions.includes('actualInstrument')) flightConditions = [...flightConditions, 'actualInstrument']
      if (!flightConditions.includes('ifr')) flightConditions = [...flightConditions, 'ifr']
    }
    if ((flightTime.crossCountry ?? 0) > 0 && !flightConditions.includes('crossCountry')) {
      flightConditions = [...flightConditions, 'crossCountry']
    }
    if ((flightTime.simulatedInstrument ?? 0) > 0 && !flightConditions.includes('simInstrument')) {
      flightConditions = [...flightConditions, 'simInstrument']
    }
    flightConditions = sanitizeFlightConditions(flightConditions)

    if (tailIndex && registration.trim()) {
      const resolved = resolveAircraftByTail(registration, aircraftMakeModel, tailIndex)
      aircraftMakeModel = resolved.aircraftMakeModel
      if (resolved.aircraftCategoryClass && !aircraftCategoryClass.trim()) {
        aircraftCategoryClass = resolved.aircraftCategoryClass
      }
    }

    // Ensure structured approaches array is populated for imported entries.
    if (!performance.approaches || performance.approaches.length === 0) {
      performance.approaches = getApproachesFromPerformance(performance)
    }

    const entry: LogEntry = {
      id: generateEntryId(),
      date,
      role: rowRole || defaultRole,
      aircraftCategoryClass: aircraftCategoryClass || 'Airplane Single Engine Land',
      categoryClassTime: null,
      aircraftMakeModel: aircraftMakeModel || 'Unknown',
      registration: registration || 'N00000',
      flightNumber,
      departure,
      destination,
      route,
      trainingElements,
      trainingInstructor,
      instructorCertificate: '',
      picName: null,
      sicName: null,
      flightConditions,
      remarks,
      tags: mergeEntryTags(row.tags, tagsForCustomColumns(sortedCols, cells)),
      logbookType: isSimulator ? 'simulator' : 'flight',
      flightTime,
      performance,
      oooi: createEmptyOOOI(),
      flagged: false,
      isImported: true,
      importSource: 'logbook_builder',
    }
    applySimulatorImport(entry, {
      isSimulator,
      simDeviceType,
      simulatorCellValue: simulatorCellValue || undefined,
    })
    entry.logbookType = inferLogbookType(entry)

    let conditions = [...entry.flightConditions]
    const ft = entry.flightTime
    if ((ft.night ?? 0) > 0 && !conditions.includes('nightVfr')) {
      conditions = [...conditions, 'nightVfr']
    }
    if ((ft.actualInstrument ?? 0) > 0) {
      if (!conditions.includes('actualInstrument')) conditions = [...conditions, 'actualInstrument']
      if (!conditions.includes('ifr')) conditions = [...conditions, 'ifr']
    }
    if ((ft.crossCountry ?? 0) > 0 && !conditions.includes('crossCountry')) {
      conditions = [...conditions, 'crossCountry']
    }
    if ((ft.simulatedInstrument ?? 0) > 0 && !conditions.includes('simInstrument')) {
      conditions = [...conditions, 'simInstrument']
    }
    if ((ft.nvg ?? 0) > 0 && !conditions.includes('nvg')) {
      conditions = [...conditions, 'nvg']
    }
    entry.flightConditions = sanitizeFlightConditions(conditions)

    entries.push(entry)
  }
  return entries
}

/** Summable numeric field keys (times, landings, approaches). */
const SUMMABLE_FIELD_KEYS = new Set<LogbookColumnKey>([
  'pic', 'sic', 'dualR', 'solo', 'night', 'nvg', 'actual', 'hood', 'dualG', 'xc',
  'dayLandings', 'nightLandings', 'approach', 'total',
])

/** Integer-valued summable keys (no decimals in display). */
const INTEGER_FIELD_KEYS = new Set<LogbookColumnKey>(['dayLandings', 'nightLandings', 'approach'])

function getEntryNumericValue(entry: LogEntry, fieldKey: LogbookColumnKey): number {
  const ft = entry.flightTime ?? createEmptyFlightTime()
  const perf = entry.performance ?? createEmptyPerformance()
  switch (fieldKey) {
    case 'pic': return ft.pic ?? 0
    case 'sic': return ft.sic ?? 0
    case 'dualR': return ft.dual ?? 0
    case 'solo': return ft.solo ?? 0
    case 'night': return ft.night ?? 0
    case 'nvg': return ft.nvg ?? 0
    case 'actual': return ft.actualInstrument ?? 0
    case 'hood': return ft.simulatedInstrument ?? 0
    case 'dualG': return ft.dualGiven ?? 0
    case 'xc': return ft.crossCountry ?? 0
    case 'total': return ft.total ?? 0
    case 'dayLandings': return perf.dayLandings ?? 0
    case 'nightLandings': return perf.nightLandings ?? 0
    case 'approach': return perf.approachCount ?? 0
    default: return 0
  }
}

export interface ColumnTotalRow {
  fieldKey: LogbookColumnKey
  label: string
  total: number
  isInteger: boolean
}

export function formatColumnTotal(row: ColumnTotalRow): string {
  return row.isInteger ? String(row.total) : row.total.toFixed(1)
}

export interface ValidateOnlyResult {
  valid: boolean
  errors: { rowIndex: number; message: string }[]
  validRowCount?: number
  columnTotals?: ColumnTotalRow[]
}

export async function validateOnly(
  grid: ReturnType<typeof useLogbookBuilderGrid>
): Promise<ValidateOnlyResult> {
  const result: ValidateOnlyResult = { valid: false, errors: [] }
  const { validateEntry } = useValidation()
  const { isAuthenticated, user, getAccessToken } = useAuth()

  const tailIndex =
    isAuthenticated.value && user.value
      ? await loadTailIndexForImport(user.value.id)
      : undefined

  const entries = gridToEntries({
    columns: grid.columns.value,
    rows: grid.rows.value,
    defaultRole: grid.defaultImportRole?.value ?? 'PIC',
    defaultYear: unref((grid as { defaultYear?: { value: number | null } }).defaultYear) ?? null,
    tailIndex,
  })

  if (entries.length === 0) {
    result.errors.push({ rowIndex: -1, message: 'No rows with data to import.' })
    return result
  }

  if (!isAuthenticated.value || !user.value) {
    result.errors.push({ rowIndex: -1, message: 'Please sign in to import entries.' })
    return result
  }

  const digifiBlockers = grid.getDigifiImportBlockers?.() ?? []
  if (digifiBlockers.length > 0) {
    result.errors = digifiBlockers.map((message) => ({ rowIndex: -1, message }))
    return result
  }

  const validationErrors: { rowIndex: number; message: string }[] = []
  for (let i = 0; i < entries.length; i++) {
    const results = await validateEntry(entries[i])
    const firstError = results.find((r) => r.type === 'error')
    if (firstError) {
      validationErrors.push({ rowIndex: i + 1, message: firstError.message })
    }
  }
  if (validationErrors.length > 0) {
    result.errors = validationErrors
    return result
  }

  const sortedCols = [...grid.columns.value].sort((a, b) => a.order - b.order)
  const columnTotals: ColumnTotalRow[] = []
  const seenKeys = new Set<LogbookColumnKey>()
  const rows = grid.rows.value
  for (const col of sortedCols) {
    const key = col.fieldKey
    const ccVal = (col as { categoryClassValue?: string }).categoryClassValue
    if (key === 'categoryClass' && ccVal) {
      let total = 0
      for (const row of rows) {
        const val = (row.cells?.[col.id] ?? '').trim()
        total += parseDurationCell(val) ?? 0
      }
      columnTotals.push({
        fieldKey: 'total',
        label: col.label,
        total: Math.round(total * 10) / 10,
        isInteger: false,
      })
      continue
    }
    if (!key || !SUMMABLE_FIELD_KEYS.has(key) || seenKeys.has(key)) continue
    seenKeys.add(key)
    let total = 0
    for (const entry of entries) {
      total += getEntryNumericValue(entry, key)
    }
    const isInteger = INTEGER_FIELD_KEYS.has(key)
    columnTotals.push({
      fieldKey: key,
      label: col.label,
      total: isInteger ? Math.round(total) : Math.round(total * 10) / 10,
      isInteger,
    })
  }

  result.valid = true
  result.errors = []
  result.validRowCount = entries.length
  result.columnTotals = columnTotals
  return result
}

export interface ValidateAndImportResult {
  imported: number
  errors: { rowIndex: number; message: string }[]
}

interface PendingDigifiCorrectionFeedback {
  fieldKey: LogbookColumnKey
  rawValue: string
  rawValueKey: string
  correctedValue: string
  correctedValueKey: string
  contextKey: string
  context: Record<string, unknown>
  scanResolvedValue: string
  scanStrategy: string
}

function collectDigifiCorrectionFeedback(
  grid: ReturnType<typeof useLogbookBuilderGrid>
): PendingDigifiCorrectionFeedback[] {
  const sortedColumns = [...grid.columns.value].sort((a, b) => a.order - b.order)
  const feedbackItems = new Map<string, PendingDigifiCorrectionFeedback>()

  for (const row of grid.rows.value) {
    const context = buildDigifiFeedbackContextFromRow(row, sortedColumns)
    for (const column of sortedColumns) {
      const meta = row.digifiCellMeta?.[column.id]
      const fieldKey = meta?.fieldKey ?? column.fieldKey
      if (!meta || !fieldKey) continue

      const rawValue = (meta.rawValue ?? '').trim()
      const scanResolvedValue = (meta.resolvedValue ?? '').trim()
      const correctedValue = (row.cells?.[column.id] ?? '').trim()
      if (!rawValue || !correctedValue || correctedValue === scanResolvedValue) continue

      const rawValueKey = normalizeDigifiFeedbackValue(fieldKey, rawValue)
      const correctedValueKey = normalizeDigifiFeedbackValue(fieldKey, correctedValue)
      if (!rawValueKey || !correctedValueKey || rawValueKey === correctedValueKey) continue

      const contextKey = buildDigifiFeedbackContextKey(fieldKey, context)
      const dedupeKey = [fieldKey, rawValueKey, correctedValueKey, contextKey].join('|')
      feedbackItems.set(dedupeKey, {
        fieldKey,
        rawValue,
        rawValueKey,
        correctedValue,
        correctedValueKey,
        contextKey,
        context: {
          ...context,
          scanResolvedValue,
        },
        scanResolvedValue,
        scanStrategy: meta.strategy,
      })
    }
  }

  return [...feedbackItems.values()]
}

export async function persistDigifiCorrectionFeedback(
  grid: ReturnType<typeof useLogbookBuilderGrid>,
  userId: string
): Promise<void> {
  const { data: profile } = await (supabase as any)
    .from('user_profiles')
    .select('digifi_learning_opt_in')
    .eq('id', userId)
    .single()
  
  // Treat null/undefined as opted in (default TRUE, opt-out model)
  const isOptedIn = profile?.digifi_learning_opt_in ?? true
  if (!isOptedIn) {
    return
  }

  const feedbackItems = collectDigifiCorrectionFeedback(grid)
  if (feedbackItems.length === 0) return

  for (const item of feedbackItems) {
    const { data: existing, error: selectError } = await (supabase as any)
      .from('digifi_correction_feedback')
      .select('id, sample_count')
      .eq('user_id', userId)
      .eq('field_key', item.fieldKey)
      .eq('raw_value_key', item.rawValueKey)
      .eq('corrected_value_key', item.correctedValueKey)
      .eq('context_key', item.contextKey)
      .maybeSingle()

    if (selectError) throw selectError

    if (existing?.id) {
      const { error: updateError } = await (supabase as any)
        .from('digifi_correction_feedback')
        .update({
          raw_value: item.rawValue,
          corrected_value: item.correctedValue,
          context: item.context,
          sample_count: (existing.sample_count ?? 0) + 1,
          last_corrected_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
      continue
    }

    const { error: insertError } = await (supabase as any)
      .from('digifi_correction_feedback')
      .insert({
        user_id: userId,
        field_key: item.fieldKey,
        raw_value: item.rawValue,
        raw_value_key: item.rawValueKey,
        corrected_value: item.correctedValue,
        corrected_value_key: item.correctedValueKey,
        context_key: item.contextKey,
        context: {
          ...item.context,
          scanStrategy: item.scanStrategy,
        },
        sample_count: 1,
      })
    if (insertError) throw insertError
  }
}

function buildLogbookBuilderDbRow(
  entry: LogEntry,
  userId: string,
  importBatchId: string | null,
  importedAt: string
): Record<string, unknown> {
  const folded = absorbQualificationTags(entry)
  return {
    id: entry.id,
    user_id: userId,
    date: entry.date,
    role: entry.role,
    aircraft_category_class: entry.aircraftCategoryClass,
    category_class_time: entry.categoryClassTime,
    aircraft_make_model: entry.aircraftMakeModel,
    registration: entry.registration,
    flight_number: entry.flightNumber,
    departure: entry.departure,
    destination: entry.destination,
    route: entry.route,
    training_elements: entry.trainingElements,
    training_instructor: entry.trainingInstructor,
    instructor_certificate: entry.instructorCertificate,
    pic_name: (entry.picName || '').trim() || null,
    sic_name: (entry.sicName || '').trim() || null,
    flight_conditions: entry.flightConditions,
    tags: folded.tags ?? [],
    remarks: entry.remarks,
    logbook_type: entry.logbookType ?? 'flight',
    flight_time: entry.flightTime,
    performance: entry.performance,
    oooi: entry.oooi,
    meters: entry.meters || null,
    is_turbine: folded.isTurbine === true ? true : folded.isTurbine === false ? false : null,
    is_complex: folded.isComplex === true ? true : folded.isComplex === false ? false : null,
    flagged: entry.flagged ?? false,
    is_imported: true,
    import_source: 'logbook_builder',
    import_batch_id: importBatchId,
    original_entry_date: entry.date ? new Date(entry.date).toISOString() : null,
    import_metadata: { importedAt },
  }
}

async function attachImportBatchToQueuedEntries(
  userId: string,
  entryIds: Set<string>,
  importBatchId: string
): Promise<void> {
  const queue = await getSyncQueue(userId)
  for (const item of queue) {
    if (item.operation !== 'insert' || !entryIds.has(item.entryId) || !item.entryData) continue
    await updateSyncQueueEntry(item.id, {
      entryData: { ...item.entryData, import_batch_id: importBatchId },
    })
  }
  for (const entryId of entryIds) {
    try {
      const local = await getEntryFromIndexedDB(entryId)
      if (!local) continue
      await updateEntryInIndexedDB(
        { ...local, importBatchId },
        { userId, synced: local._synced ?? false }
      )
    } catch {
      // non-fatal
    }
  }
}

function runLogbookBuilderImportBatchSideEffects(
  userId: string,
  entryIds: string[],
  importedCount: number
): void {
  void (async () => {
    try {
      const { data: batch, error: batchError } = await (supabase as any)
        .from('import_batches')
        .insert({
          user_id: userId,
          source_type: 'logbook_builder',
          file_name: null,
          file_size: null,
          total_entries: importedCount,
          successful_imports: importedCount,
          duplicates_skipped: 0,
          errors: 0,
          import_metadata: { importedAt: new Date().toISOString() },
        })
        .select()
        .single()
      if (!batchError && batch?.id) {
        await attachImportBatchToQueuedEntries(userId, new Set(entryIds), batch.id as string)
      }
    } catch (error) {
      console.warn('[logbook-builder] import batch metadata sync failed', error)
    }
  })()
}

function runLogbookBuilderDigifiLearningSideEffects(
  grid: ReturnType<typeof useLogbookBuilderGrid>,
  userId: string,
  getAccessToken: () => string | null
): void {
  void persistDigifiCorrectionFeedback(grid, userId).catch((error) => {
    console.warn('[digifi] failed to persist correction feedback', error)
  })
  void import('~/composables/useDigifiVocabulary')
    .then(({ persistDigifiVocabulary }) => persistDigifiVocabulary(grid, userId))
    .catch((error) => {
      console.warn('[digifi] failed to persist vocabulary', error)
    })

  const columnCorrections = buildDigifiColumnCorrectionCounts(
    grid.rows.value,
    grid.columns.value
  )
  if (Object.keys(columnCorrections).length > 0) {
    const token = getAccessToken()
    if (!token) return
    void apiFetch('/api/digifi/scan-events/import-corrections', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        spreadId: grid.spreadId.value,
        columnCorrections,
      },
    }).catch((error) => {
      console.warn('[digifi] failed to log import correction counts', error)
    })
  }
}

/** Create user tag presets for custom-column tags, the same way + Tag saves a label. Does not block import. */
async function ensureCustomColumnTagPresets(
  userId: string,
  columns: BuilderColumn[],
  rows: BuilderRow[]
): Promise<void> {
  const tags = userTagPresetsToCreate(customColumnTagsOnRows(columns, rows))
  for (const tag of tags) {
    try {
      const { error } = await (supabase as any).from('user_tag_presets').insert({
        user_id: userId,
        tag,
      })
      if (error && error.code !== '23505') {
        console.warn('[logbook-builder] could not save tag', tag, error.message)
      }
    } catch (error) {
      console.warn('[logbook-builder] could not save tag', tag, error)
    }
  }
}

export async function runValidateAndImport(
  grid: ReturnType<typeof useLogbookBuilderGrid>
): Promise<ValidateAndImportResult> {
  const result: ValidateAndImportResult = { imported: 0, errors: [] }
  const { validateEntry } = useValidation()
  const { isAuthenticated, user, getAccessToken } = useAuth()

  const tailIndex =
    isAuthenticated.value && user.value
      ? await loadTailIndexForImport(user.value.id)
      : undefined

  const entries = gridToEntries({
    columns: grid.columns.value,
    rows: grid.rows.value,
    defaultRole: grid.defaultImportRole?.value ?? 'PIC',
    defaultYear: unref((grid as { defaultYear?: { value: number | null } }).defaultYear) ?? null,
    tailIndex,
  })

  if (entries.length === 0) {
    result.errors.push({ rowIndex: -1, message: 'No rows with data to import.' })
    return result
  }

  if (!isAuthenticated.value || !user.value) {
    result.errors.push({ rowIndex: -1, message: 'Please sign in to import entries.' })
    return result
  }

  const spreadId = grid.spreadId.value
  if (spreadId) {
    await initIndexedDB()
    const priorEntries = await getAllEntriesFromIndexedDB(user.value.id)
    const alreadyImportedSpread = priorEntries.some((e) => {
      const meta = e.importMetadata as { spreadId?: string } | null | undefined
      return (
        e.importSource === 'logbook_builder' &&
        typeof meta?.spreadId === 'string' &&
        meta.spreadId === spreadId
      )
    })
    if (alreadyImportedSpread) {
      result.errors.push({
        rowIndex: -1,
        message:
          'This spread was already imported. Start a new spread before importing these rows again.',
      })
      return result
    }
  }

  const digifiBlockers = grid.getDigifiImportBlockers?.() ?? []
  if (digifiBlockers.length > 0) {
    result.errors = digifiBlockers.map((message) => ({ rowIndex: -1, message }))
    return result
  }

  const validationErrors: { rowIndex: number; message: string }[] = []
  for (let i = 0; i < entries.length; i++) {
    const results = await validateEntry(entries[i])
    const firstError = results.find((r) => r.type === 'error')
    if (firstError) {
      validationErrors.push({ rowIndex: i + 1, message: firstError.message })
    }
  }
  if (validationErrors.length > 0) {
    result.errors = validationErrors
    return result
  }

  await initIndexedDB()
  const userId = user.value!.id
  const importedAt = new Date().toISOString()
  const { addToQueue } = useSyncQueue()
  const queuedEntryIds: string[] = []
  const sourceRows = builderRowsWithData(grid.columns.value, grid.rows.value)
  const savedRows = new Set<BuilderRow>()

  for (const [index, entry] of entries.entries()) {
    try {
      const entryToStore: LogEntry = {
        ...entry,
        isImported: true,
        importSource: 'logbook_builder',
        originalEntryDate: entry.date,
        importMetadata: { importedAt, spreadId: grid.spreadId.value },
      }
      const dbEntry = buildLogbookBuilderDbRow(entry, userId, null, importedAt)
      await saveEntryToIndexedDB(entryToStore, userId)
      await addToQueue('insert', entry.id, dbEntry, userId)
      queuedEntryIds.push(entry.id)
      const sourceRow = sourceRows[index]
      if (sourceRow) savedRows.add(sourceRow)
      result.imported++
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to save locally'
      result.errors.push({ rowIndex: -1, message: `Save failed: ${message}` })
    }
  }

  if (result.imported > 0) {
    await ensureCustomColumnTagPresets(userId, grid.columns.value, grid.rows.value)
    runLogbookBuilderImportBatchSideEffects(userId, queuedEntryIds, result.imported)
    if (result.errors.length === 0) {
      runLogbookBuilderDigifiLearningSideEffects(grid, userId, getAccessToken)
      grid.clearGrid()
      clearBuilderDraft(userId)
    } else {
      // Keep the rows that did not save so they can be fixed and imported again; blank only
      // the saved ones so a retry does not import them twice.
      const columnIds = grid.columns.value.map((col) => col.id)
      grid.rows.value = grid.rows.value.map((row) =>
        savedRows.has(row) ? createEmptyBuilderRow(columnIds) : row
      )
    }
  }
  return result
}
