import type { DigifiTemplateColumn } from '../../app/utils/digifiTypes'
import { isDigifiManualOnlyField } from '../../app/utils/logbookBuilderTypes'
import { normalizeDigifiRegistrationKey } from '../../app/utils/digifiFeedback'
import {
  formatDigifiIsoDate,
  parseDigifiIsoDateParts,
  resolveDigifiSpreadYear,
  type DigifiSpreadYearState,
} from '../../app/utils/digifiSpreadYear'
import type { LogbookColumnKey } from '../../app/utils/logbookTypes'
import { normalizeDigifiRemarksCell } from '../../app/utils/digifiRemarksNormalize'
import {
  normalizeImportNumber,
  parseImportDuration,
} from '../../shared/logbookDataBridge/formatters'

const NUMERIC_KEYS: Set<LogbookColumnKey> = new Set([
  'pic',
  'sic',
  'dualR',
  'solo',
  'night',
  'nvg',
  'actual',
  'hood',
  'dualG',
  'xc',
  'dayLandings',
  'nightLandings',
  'approach',
  'total',
  'categoryClass',
])

const AIRPORT_KEYS: Set<LogbookColumnKey> = new Set(['departure', 'destination', 'route'])

const AIRPORT_TOKEN_RE = /\b[A-Z0-9]{3,4}\b/g

/** Extract ICAO-like airport codes from free text (order preserved). */
export function splitAirportCodes(value: string): string[] {
  const matches = value.toUpperCase().match(AIRPORT_TOKEN_RE)
  return matches ?? []
}

const CLOCK_DURATION_RE = /^\d+\s*[:+]\s*\d{1,2}$/

function normalizeNumeric(val: string): string {
  const s = val.replace(/\$/g, '').trim()
  if (!s) return ''
  if (CLOCK_DURATION_RE.test(s)) {
    const hours = parseImportDuration(s)
    return hours == null ? s : String(hours)
  }
  const normalized = normalizeImportNumber(s)
  if (normalized == null) return s
  return String(normalized)
}

function normalizeAirport(val: string, fieldKey: LogbookColumnKey): string {
  const tokens = splitAirportCodes(val)
  if (tokens.length === 0) return val.trim()
  if (tokens.length === 1) return tokens[0]
  if (fieldKey === 'departure') return tokens[0]
  if (fieldKey === 'destination') return tokens[tokens.length - 1]
  if (fieldKey === 'route') return tokens.join(' ')
  return val.trim()
}

function reconcileRowAirports(
  cells: Record<string, string>,
  columns: DigifiTemplateColumn[]
): Record<string, string> {
  const departureCol = columns.find((c) => c.fieldKey === 'departure')
  const destinationCol = columns.find((c) => c.fieldKey === 'destination')
  const routeCol = columns.find((c) => c.fieldKey === 'route')
  if (!departureCol && !destinationCol) return cells

  const depTokens = departureCol ? splitAirportCodes(cells[departureCol.id] ?? '') : []
  const routeTokens = routeCol ? splitAirportCodes(cells[routeCol.id] ?? '') : []
  const destTokens = destinationCol ? splitAirportCodes(cells[destinationCol.id] ?? '') : []

  const needsFullReconcile =
    depTokens.length > 1 || routeTokens.length > 1 || destTokens.length > 1

  if (!needsFullReconcile) {
    if (
      routeCol &&
      departureCol &&
      destinationCol &&
      depTokens.length === 1 &&
      routeTokens.length === 1 &&
      destTokens.length === 1 &&
      depTokens[0] === routeTokens[0] &&
      destTokens[0] !== depTokens[0]
    ) {
      const next = { ...cells }
      next[departureCol.id] = depTokens[0]
      next[routeCol.id] = destTokens[0]
      next[destinationCol.id] = depTokens[0]
      return next
    }
    return cells
  }

  const orderedRaw: string[] = []
  if (departureCol) orderedRaw.push(cells[departureCol.id] ?? '')
  if (routeCol) orderedRaw.push(cells[routeCol.id] ?? '')
  if (destinationCol) orderedRaw.push(cells[destinationCol.id] ?? '')

  const tokens = orderedRaw.flatMap((raw) => splitAirportCodes(raw))
  if (tokens.length <= 1) {
    const next = { ...cells }
    const code = tokens[0]
    if (code) {
      if (departureCol) next[departureCol.id] = code
      if (destinationCol) next[destinationCol.id] = code
    }
    return next
  }

  const first = tokens[0]
  const last = tokens[tokens.length - 1]
  const middle = tokens.slice(1, -1)
  const next = { ...cells }
  if (departureCol) next[departureCol.id] = first
  if (destinationCol) next[destinationCol.id] = last
  if (routeCol) {
    next[routeCol.id] = middle.length > 0 ? middle.join(' ') : ''
  }
  return next
}

/** TSV-safe remarks: turn literal \\n and real newlines into " | " separators. */
export function normalizeRemarks(val: string): string {
  return normalizeDigifiRemarksCell(val)
}

function normalizeDate(
  val: string,
  defaultYear: number | null,
  lastDateIso?: string | null,
  yearState?: DigifiSpreadYearState
): string {
  const s = val.trim()
  if (!s) return ''
  const lockedYear =
    typeof defaultYear === 'number' && Number.isFinite(defaultYear) ? defaultYear : null
  const year = lockedYear ?? new Date().getFullYear()
  const resolveYear = (m: number, d: number, baseYear: number): number => {
    const y = resolveDigifiSpreadYear(m, d, baseYear, lastDateIso, yearState?.year)
    if (yearState) yearState.year = y
    return y
  }

  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
    const parts = parseDigifiIsoDateParts(s)
    if (!parts) return s
    if (lockedYear != null && parts.y !== lockedYear) {
      if (parts.y === lockedYear + 1 || parts.y > lockedYear + 1) {
        return formatDigifiIsoDate(resolveYear(parts.m, parts.d, lockedYear), parts.m, parts.d)
      }
    }
    return formatDigifiIsoDate(parts.y, parts.m, parts.d)
  }

  const slashParts = s.split(/[/-]/).map((p) => p.trim())
  if (slashParts.length === 2) {
    const m = parseInt(slashParts[0], 10)
    const d = parseInt(slashParts[1], 10)
    if (Number.isFinite(m) && Number.isFinite(d) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return formatDigifiIsoDate(resolveYear(m, d, year), m, d)
    }
  }
  if (slashParts.length === 3) {
    const m = parseInt(slashParts[0], 10)
    const d = parseInt(slashParts[1], 10)
    const yRaw = slashParts[2]
    const parsedY = parseInt(yRaw, 10)
    if (Number.isFinite(m) && Number.isFinite(d) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let y = year
      if (Number.isFinite(parsedY)) {
        if (yRaw.length === 2) {
          // Two-digit year: use current century, but allow reasonable range (1950-2049)
          // E.g. 26 → 2026, 50 → 2050, 49 → 2049, but 50+ could be 1950-1999
          const currentCentury = Math.floor(year / 100) * 100
          const candidate = currentCentury + parsedY
          // If candidate year is more than 50 years in the future, assume previous century
          if (candidate > year + 50) {
            y = currentCentury - 100 + parsedY
          } else {
            y = candidate
          }
        } else if (parsedY >= 1000) {
          if (
            lockedYear != null &&
            (parsedY === lockedYear || parsedY === lockedYear + 1 || parsedY > lockedYear + 1)
          ) {
            y = resolveYear(m, d, lockedYear)
          } else {
            y = parsedY
          }
        }
      } else if (lockedYear != null) {
        y = resolveYear(m, d, lockedYear)
      }
      return formatDigifiIsoDate(y, m, d)
    }
  }
  return s
}

export function normalizeCellValue(
  value: string,
  fieldKey: LogbookColumnKey | null,
  defaultYear: number | null,
  categoryClassValue?: string,
  lastDateIso?: string | null,
  yearState?: DigifiSpreadYearState
): string {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return ''
  if (fieldKey === 'remarks') return normalizeRemarks(trimmed)
  let v = trimmed.replace(/\s+/g, ' ')
  if (!fieldKey) return v
  if (fieldKey === 'date') return normalizeDate(v, defaultYear, lastDateIso, yearState)
  if (fieldKey === 'identification') return normalizeDigifiRegistrationKey(v)
  if (fieldKey && AIRPORT_KEYS.has(fieldKey)) return normalizeAirport(v, fieldKey)
  if (NUMERIC_KEYS.has(fieldKey) || (fieldKey === 'categoryClass' && categoryClassValue)) {
    return normalizeNumeric(v)
  }
  return v
}

export function normalizeScanRows(
  rows: Array<{ rowIndex: number; cells: Record<string, string>; tags?: string[] }>,
  columns: DigifiTemplateColumn[],
  defaultYear: number | null
): Array<{ rowIndex: number; cells: Record<string, string>; tags?: string[] }> {
  const colById = new Map(columns.map((c) => [c.id, c]))
  const dateCol = columns.find((c) => c.fieldKey === 'date')
  let lastDateIso: string | null = null
  const yearState: DigifiSpreadYearState = { year: null }
  const ordered = [...rows].sort((a, b) => a.rowIndex - b.rowIndex)
  return ordered.map((row) => {
    const reconciledRaw = reconcileRowAirports(row.cells, columns)
    const cells: Record<string, string> = {}
    for (const [colId, raw] of Object.entries(reconciledRaw)) {
      const col = colById.get(colId)
      if (col && isDigifiManualOnlyField(col.fieldKey)) continue
      cells[colId] = normalizeCellValue(
        raw,
        col?.fieldKey ?? null,
        defaultYear,
        col?.categoryClassValue,
        col?.fieldKey === 'date' ? lastDateIso : undefined,
        col?.fieldKey === 'date' ? yearState : undefined
      )
    }
    if (dateCol && cells[dateCol.id]) lastDateIso = cells[dateCol.id]
    return {
      rowIndex: row.rowIndex,
      cells,
      tags: row.tags?.map((t) => t.trim()).filter(Boolean),
    }
  })
}
