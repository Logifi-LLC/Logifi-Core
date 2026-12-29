import type { DigifiTemplateColumn } from '../../app/utils/digifiTypes'
import { isDigifiManualOnlyField } from '../../app/utils/logbookBuilderTypes'
import { normalizeDigifiRegistrationKey } from '../../app/utils/digifiFeedback'
import { type DigifiSpreadYearState } from '../../app/utils/digifiSpreadYear'
import { normalizeDigifiDateCell } from '../../app/utils/digifiDateNormalize'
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
  return normalizeDigifiDateCell(val, defaultYear, lastDateIso ?? null, yearState)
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
