import { normalizeCategoryClassLabel } from '../../shared/logbookDataBridge/importMappers'
import { platDeliveryPacketReady } from './platPilotFacing'

export function normalizePlatCategoryClass(value: string | null | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return ''
  return normalizeCategoryClassLabel(raw) || raw
}

export type PlatEditorRow = {
  date: string
  aircraft: string
  registration: string
  departure: string
  destination: string
  total: string
  pic: string
  sic: string
  night: string
  crossCountry: string
  actualInstrument: string
  simulatedInstrument: string
  dayLandings: string
  nightLandings: string
  dualReceived?: string
  dualGiven?: string
  solo?: string
  nvg?: string
  ffs?: string
  ftd?: string
  atd?: string
  approaches?: string
  remarks: string
  note: string
  route?: string
  role?: string
  aircraftCategoryClass?: string
  categoryClassTime?: string
  flightConditions?: string[]
  logbookType?: 'flight' | 'simulator'
  simulator?: string
  approachType?: string
  approachesList?: Array<{ type: string; count: number }>
  tags?: string[]
  isTurbine?: boolean | null
  isComplex?: boolean | null
  trainingElements?: string
  trainingInstructor?: string
  flightNumber?: string
}

const ANALYTICS_LABELS: Record<string, string> = {
  total_engaged: 'Engaged pilots',
  fc_view: 'FC View',
  add_page: 'Added pages',
  imported: 'Imports',
  digifi: 'Digifi',
  digifi_spreads: 'Digifi spreads',
  total_time: 'Total time',
  fc_view_time: 'FC View time',
  add_page_time: 'Added page time',
  imported_time: 'Imported time',
  entries_count: 'Log entries',
  entries_without_total: 'Entries without total',
  credits_added: 'Credits added',
  period: 'Period',
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readText(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value === null || value === undefined || value === '') continue
    return String(value)
  }
  return ''
}

function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function readApproaches(value: unknown): Array<{ type: string; count: number }> {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const record = asRecord(item)
    if (!record) return []
    const type = typeof record.type === 'string' ? record.type : ''
    const count = typeof record.count === 'number' ? record.count : Number(record.count)
    if (!Number.isFinite(count)) return []
    return [{ type, count }]
  })
}

function readBool(value: unknown): boolean | null {
  if (value === true) return true
  if (value === false) return false
  return null
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function emptyPlatEditorRow(): PlatEditorRow {
  return {
    date: '',
    aircraft: '',
    registration: '',
    departure: '',
    destination: '',
    total: '',
    pic: '',
    sic: '',
    night: '',
    crossCountry: '',
    actualInstrument: '',
    simulatedInstrument: '',
    dayLandings: '',
    nightLandings: '',
    dualReceived: '',
    dualGiven: '',
    solo: '',
    nvg: '',
    ffs: '',
    ftd: '',
    atd: '',
    approaches: '',
    remarks: '',
    note: '',
    route: '',
    role: '',
    aircraftCategoryClass: '',
    categoryClassTime: '',
    flightConditions: [],
    logbookType: 'flight',
    simulator: '',
    approachType: '',
    approachesList: [],
    tags: [],
    isTurbine: null,
    isComplex: null,
    trainingElements: '',
    trainingInstructor: '',
    flightNumber: '',
  }
}

export function pageNoteFromCorrections(value: unknown): string {
  const record = asRecord(value)
  return record ? readText(record, ['pageNote', 'page_note']) : ''
}

export function correctionsPayload(
  rows: PlatEditorRow[],
  pageNote: string,
  grid?: { cells: Array<Record<string, string>>; tags?: string[][]; layout: unknown; year: number | null } | null
): {
  rows: Array<Record<string, unknown>>
  pageNote: string
  grid?: { cells: Array<Record<string, string>>; tags?: string[][]; layout: unknown; year: number | null }
} {
  const payload: {
    rows: Array<Record<string, unknown>>
    pageNote: string
    grid?: { cells: Array<Record<string, string>>; tags?: string[][]; layout: unknown; year: number | null }
  } = {
    rows: correctionsFromRows(rows),
    pageNote: pageNote.trim(),
  }
  if (grid) payload.grid = grid
  return payload
}

export function rowsFromExtracted(value: unknown): PlatEditorRow[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { rows?: unknown }).rows)
      ? (value as { rows: unknown[] }).rows
      : []
  return list.map((item) => {
    const row = asRecord(item) ?? {}
    const flightTime = asRecord(row.flight_time) ?? asRecord(row.flightTime) ?? {}
    const performance = asRecord(row.performance) ?? {}
    return {
      date: readText(row, ['date']),
      aircraft: readText(row, ['aircraft_make_model', 'aircraftMakeModel', 'aircraft']),
      registration: readText(row, ['registration', 'tail']),
      departure: readText(row, ['departure', 'from']),
      destination: readText(row, ['destination', 'to']),
      total: readText(flightTime, ['total']) || readText(row, ['total']),
      pic: readText(flightTime, ['pic']) || readText(row, ['pic']),
      sic: readText(flightTime, ['sic']) || readText(row, ['sic']),
      night: readText(flightTime, ['night']) || readText(row, ['night']),
      crossCountry:
        readText(flightTime, ['crossCountry']) || readText(row, ['cross_country', 'crossCountry', 'xc']),
      actualInstrument:
        readText(flightTime, ['actualInstrument']) ||
        readText(row, ['actual_instrument', 'actualInstrument', 'instrument']),
      simulatedInstrument:
        readText(flightTime, ['simulatedInstrument']) ||
        readText(row, ['simulated_instrument', 'simulatedInstrument']),
      dayLandings: readText(performance, ['dayLandings']) || readText(row, ['day_landings', 'dayLandings']),
      nightLandings:
        readText(performance, ['nightLandings']) || readText(row, ['night_landings', 'nightLandings']),
      dualReceived:
        readText(flightTime, ['dual', 'dualReceived']) ||
        readText(row, ['dualReceived', 'dual_received', 'dualR', 'dual']),
      dualGiven:
        readText(flightTime, ['dualGiven']) || readText(row, ['dualGiven', 'dual_given', 'dualG']),
      solo: readText(flightTime, ['solo']) || readText(row, ['solo']),
      nvg: readText(flightTime, ['nvg']) || readText(row, ['nvg']),
      ffs: readText(flightTime, ['ffs']) || readText(row, ['ffs']),
      ftd: readText(flightTime, ['ftd']) || readText(row, ['ftd']),
      atd: readText(flightTime, ['atd']) || readText(row, ['atd']),
      approaches:
        readText(performance, ['approachCount', 'approaches']) ||
        readText(row, ['approaches', 'approach', 'approach_count', 'approachCount']),
      remarks: readText(row, ['remarks']),
      note: readText(row, ['note']),
      route: readText(row, ['route']),
      role: readText(row, ['role']),
      aircraftCategoryClass: normalizePlatCategoryClass(
        readText(row, ['aircraft_category_class', 'aircraftCategoryClass', 'category'])
      ),
      categoryClassTime: readText(row, ['category_class_time', 'categoryClassTime']),
      flightConditions: readStringList(row.flight_conditions ?? row.flightConditions),
      logbookType: readText(row, ['logbook_type', 'logbookType']) === 'simulator' ? 'simulator' : 'flight',
      simulator: readText(row, ['simulator']),
      approachType:
        readText(performance, ['approachType']) || readText(row, ['approachType', 'approach_type']),
      approachesList: readApproaches(performance.approaches ?? row.approachesList),
      tags: readStringList(row.tags),
      isTurbine: readBool(row.is_turbine ?? row.isTurbine),
      isComplex: readBool(row.is_complex ?? row.isComplex),
      trainingElements: readText(row, ['training_elements', 'trainingElements', 'pilots']),
      trainingInstructor: readText(row, ['training_instructor', 'trainingInstructor', 'pilotRole']),
      flightNumber: readText(row, ['flight_number', 'flightNumber']),
    }
  })
}

export function correctionsFromRows(rows: PlatEditorRow[]): Array<Record<string, unknown>> {
  return rows.map((row) => ({
    date: row.date,
    aircraft_make_model: row.aircraft,
    registration: row.registration,
    departure: row.departure,
    destination: row.destination,
    total: numberOrNull(row.total),
    pic: numberOrNull(row.pic),
    sic: numberOrNull(row.sic),
    night: numberOrNull(row.night),
    cross_country: numberOrNull(row.crossCountry),
    actual_instrument: numberOrNull(row.actualInstrument),
    simulated_instrument: numberOrNull(row.simulatedInstrument),
    day_landings: numberOrNull(row.dayLandings),
    night_landings: numberOrNull(row.nightLandings),
    dual: numberOrNull(row.dualReceived ?? ''),
    dual_given: numberOrNull(row.dualGiven ?? ''),
    solo: numberOrNull(row.solo ?? ''),
    nvg: numberOrNull(row.nvg ?? ''),
    ffs: numberOrNull(row.ffs ?? ''),
    ftd: numberOrNull(row.ftd ?? ''),
    atd: numberOrNull(row.atd ?? ''),
    approaches: numberOrNull(row.approaches ?? ''),
    remarks: row.remarks,
    note: row.note,
    flight_time: {
      total: numberOrNull(row.total),
      pic: numberOrNull(row.pic),
      sic: numberOrNull(row.sic),
      night: numberOrNull(row.night),
      crossCountry: numberOrNull(row.crossCountry),
      actualInstrument: numberOrNull(row.actualInstrument),
      simulatedInstrument: numberOrNull(row.simulatedInstrument),
      dual: numberOrNull(row.dualReceived ?? ''),
      dualGiven: numberOrNull(row.dualGiven ?? ''),
      solo: numberOrNull(row.solo ?? ''),
      nvg: numberOrNull(row.nvg ?? ''),
      ffs: numberOrNull(row.ffs ?? ''),
      ftd: numberOrNull(row.ftd ?? ''),
      atd: numberOrNull(row.atd ?? ''),
    },
    performance: {
      dayLandings: numberOrNull(row.dayLandings),
      nightLandings: numberOrNull(row.nightLandings),
      approachCount: numberOrNull(row.approaches ?? ''),
      approachType: (row.approachType ?? '').trim() || null,
      approaches: row.approachesList ?? [],
    },
    route: row.route ?? '',
    role: row.role ?? '',
    aircraft_category_class: normalizePlatCategoryClass(row.aircraftCategoryClass),
    category_class_time: numberOrNull(row.categoryClassTime ?? ''),
    flight_conditions: row.flightConditions ?? [],
    logbook_type: row.logbookType ?? 'flight',
    simulator: row.simulator ?? '',
    tags: row.tags ?? [],
    is_turbine: row.isTurbine ?? null,
    is_complex: row.isComplex ?? null,
    training_elements: row.trainingElements ?? '',
    training_instructor: row.trainingInstructor ?? '',
    flight_number: row.flightNumber ?? '',
  }))
}

export function platEditorRowPublishIssues(row: PlatEditorRow): string[] {
  const issues: string[] = []
  const sim = row.logbookType === 'simulator'
  if (!row.date.trim()) issues.push('Date is required')
  if (!row.aircraft.trim()) issues.push('Aircraft is required')
  if (!sim && !row.registration.trim()) issues.push('Tail is required')
  if (!sim && !row.destination.trim()) issues.push('Destination is required')
  return issues
}

export function nextReviewPageId(
  pages: Array<{ id: string; status: string }>,
  currentId: string
): string | null {
  const start = pages.findIndex((page) => page.id === currentId)
  const ordered = start >= 0 ? [...pages.slice(start + 1), ...pages.slice(0, start)] : pages
  return ordered.find((page) => page.status !== 'approved' && page.status !== 'imported' && page.status !== 'rejected')
    ?.id ?? null
}

export function isPdfMime(mime: string | null | undefined): boolean {
  return (mime ?? '').toLowerCase() === 'application/pdf'
}

export function analyticsLabel(key: string): string {
  return ANALYTICS_LABELS[key] ?? key.replaceAll('_', ' ')
}

export function splitPlatJobs<T extends {
  sessions: Array<{ counts: { imported?: number; total?: number } }>
}>(jobs: T[]): { active: T[]; completed: T[]; completedCount: number } {
  const active: T[] = []
  const completed: T[] = []
  let completedCount = 0
  for (const job of jobs) {
    const activeSessions = job.sessions.filter((session) => !platDeliveryPacketReady(session.counts))
    const completedSessions = job.sessions.filter((session) => platDeliveryPacketReady(session.counts))
    if (activeSessions.length) active.push({ ...job, sessions: activeSessions })
    if (completedSessions.length) {
      completed.push({ ...job, sessions: completedSessions })
      completedCount += completedSessions.length
    }
  }
  return { active, completed, completedCount }
}

export function platJobProgressPercent(counts: { approved?: number; imported?: number; total?: number }): number {
  const total = counts.total ?? 0
  if (total <= 0) return 0
  return Math.round((((counts.approved ?? 0) + (counts.imported ?? 0)) / total) * 100)
}

export type AnalyticsRange = '7d' | '30d' | '90d' | 'custom'

function isoDateDaysAgo(days: number, today: string): string {
  const date = new Date(`${today}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

export function analyticsRangeDates(
  range: AnalyticsRange,
  customStart: string,
  customEnd: string,
  today: string
): { start: string; end: string } {
  if (range === 'custom') {
    return { start: customStart || today, end: customEnd || today }
  }
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30
  return { start: isoDateDaysAgo(days, today), end: today }
}

export function seriesValues(series: Array<Record<string, unknown>>, key: string): number[] {
  return series.map((row) => {
    const value = Number(row[key])
    return Number.isFinite(value) ? value : 0
  })
}

export function sparklinePoints(values: number[], width: number, height: number): string {
  if (values.length === 0) return ''
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = max - min || 1
  return values
    .map((value, index) => {
      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
      const y = height - ((value - min) / span) * height
      return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`
    })
    .join(' ')
}

export function periodDeltaLabel(
  values: number[],
  format: 'users' | 'hours' | 'credits' | 'spreads'
): string | null {
  if (values.length < 2) return null
  const diff = (values[values.length - 1] ?? 0) - (values[values.length - 2] ?? 0)
  if (diff === 0) return 'no change vs prior period'
  const unit =
    format === 'hours' ? 'hrs' : format === 'credits' ? 'credits' : format === 'spreads' ? 'spreads' : 'users'
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: format === 'hours' ? 1 : 0,
    signDisplay: 'exceptZero',
  }).format(diff)
  return `${formatted} ${unit} vs prior period`
}
