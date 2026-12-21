import { parseImportDuration } from '../../shared/logbookDataBridge/formatters'
import type { ColumnTotalRow } from '~/composables/useLogbookBuilderImport'
import { rowsFromExtracted, type PlatEditorRow } from '~/utils/platOpsView'
import type { LogbookColumnKey } from '~/utils/logbookTypes'

const SUMMABLE_FIELD_KEYS = new Set<string>([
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
])

const INTEGER_FIELD_KEYS = new Set<string>(['dayLandings', 'nightLandings', 'approach'])

const PRIOR_LABELS: Record<string, string> = {
  total: 'Total Time',
  pic: 'PIC',
  sic: 'SIC',
  xc: 'XC',
  night: 'Night',
  actual: 'Inst',
  hood: 'Hood',
  dualR: 'Dual R',
  solo: 'Solo',
  nvg: 'NVG',
  dualG: 'Dual G',
  dayLandings: 'Day Landings',
  nightLandings: 'Night Landings',
  approach: 'Approach',
}

type GridColumn = { id: string; fieldKey: string | null; label: string }
type GridRow = { cells: Record<string, string> }

function parseCount(value: string | undefined): number | null {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

function roundTotal(value: number, integer: boolean): number {
  if (integer) return Math.round(value)
  return Math.round(value * 10) / 10
}

export function liveBuilderColumnTotals(columns: GridColumn[], rows: GridRow[]): ColumnTotalRow[] {
  const totals: ColumnTotalRow[] = []
  const seen = new Set<string>()
  for (const column of columns) {
    const key = column.fieldKey
    if (!key || !SUMMABLE_FIELD_KEYS.has(key) || seen.has(key)) continue
    seen.add(key)
    const integer = INTEGER_FIELD_KEYS.has(key)
    let total = 0
    for (const row of rows) {
      const raw = row.cells[column.id]
      const parsed = integer ? parseCount(raw) : parseImportDuration(raw)
      if (parsed != null) total += parsed
    }
    totals.push({
      fieldKey: key as LogbookColumnKey,
      label: column.label,
      total: roundTotal(total, integer),
      isInteger: integer,
    })
  }
  return totals
}

export function addBuilderColumnTotals(
  prior: ColumnTotalRow[],
  current: ColumnTotalRow[]
): ColumnTotalRow[] {
  const map = new Map<string, ColumnTotalRow>()
  for (const row of prior) {
    map.set(row.fieldKey, { ...row })
  }
  for (const row of current) {
    const existing = map.get(row.fieldKey)
    if (!existing) {
      map.set(row.fieldKey, { ...row })
      continue
    }
    existing.total = roundTotal(existing.total + row.total, existing.isInteger || row.isInteger)
    existing.label = row.label || existing.label
  }
  return [...map.values()]
}

function rowValue(row: PlatEditorRow, fieldKey: string): string {
  if (fieldKey === 'xc') return row.crossCountry
  if (fieldKey === 'actual') return row.actualInstrument
  if (fieldKey === 'hood') return row.simulatedInstrument
  if (fieldKey === 'total') return row.total
  if (fieldKey === 'pic') return row.pic
  if (fieldKey === 'sic') return row.sic
  if (fieldKey === 'night') return row.night
  if (fieldKey === 'dayLandings') return row.dayLandings
  if (fieldKey === 'nightLandings') return row.nightLandings
  return ''
}

export function priorPlatSpreadTotals(
  spreads: Array<{
    pages: Array<{ status: string; workerCorrections?: unknown }>
  }>,
  currentIndex: number
): ColumnTotalRow[] {
  const sums = new Map<string, number>()
  for (let index = 0; index < currentIndex; index += 1) {
    const spread = spreads[index]
    if (!spread) continue
    const done = spread.pages.every(
      (page) => page.status === 'approved' || page.status === 'imported'
    )
    if (!done) continue
    const primary =
      spread.pages.find((page) => rowsFromExtracted(page.workerCorrections).length > 0) ??
      spread.pages[0]
    const rows = rowsFromExtracted(primary?.workerCorrections)
    for (const row of rows) {
      for (const key of SUMMABLE_FIELD_KEYS) {
        const integer = INTEGER_FIELD_KEYS.has(key)
        const parsed = integer ? parseCount(rowValue(row, key)) : parseImportDuration(rowValue(row, key))
        if (parsed == null) continue
        sums.set(key, (sums.get(key) ?? 0) + parsed)
      }
    }
  }
  return [...sums.entries()].map(([fieldKey, total]) => ({
    fieldKey: fieldKey as LogbookColumnKey,
    label: PRIOR_LABELS[fieldKey] ?? fieldKey,
    total: roundTotal(total, INTEGER_FIELD_KEYS.has(fieldKey)),
    isInteger: INTEGER_FIELD_KEYS.has(fieldKey),
  }))
}
