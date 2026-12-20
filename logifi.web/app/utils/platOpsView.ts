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
  remarks: string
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
    remarks: '',
  }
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
      remarks: readText(row, ['remarks']),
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
    remarks: row.remarks,
    flight_time: {
      total: numberOrNull(row.total),
      pic: numberOrNull(row.pic),
      sic: numberOrNull(row.sic),
      night: numberOrNull(row.night),
      crossCountry: numberOrNull(row.crossCountry),
      actualInstrument: numberOrNull(row.actualInstrument),
      simulatedInstrument: numberOrNull(row.simulatedInstrument),
    },
    performance: {
      dayLandings: numberOrNull(row.dayLandings),
      nightLandings: numberOrNull(row.nightLandings),
    },
  }))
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

export function platJobProgressPercent(counts: { approved?: number; imported?: number; total?: number }): number {
  const total = counts.total ?? 0
  if (total <= 0) return 0
  return Math.round((((counts.approved ?? 0) + (counts.imported ?? 0)) / total) * 100)
}
