import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import type { BuilderLayout, BuilderTemplateColumn } from '~/utils/logbookBuilderTypes'
import type { DigifiScanRow } from '~/utils/digifiTypes'
import { normalizeDigifiDateCell } from '~/utils/digifiDateNormalize'
import type { DigifiSpreadYearState } from '~/utils/digifiSpreadYear'
import type { LogbookColumnKey } from '~/utils/logbookTypes'
import { emptyPlatEditorRow, type PlatEditorRow } from '~/utils/platOpsView'

export type PlatGridHandle = ReturnType<typeof useLogbookBuilderGrid>

export type PlatBuilderLayout = {
  name: string
  layout: BuilderLayout
  splitIndex: number | null
  defaultRowCount: number
  defaultYear?: number | null
  columns: BuilderTemplateColumn[]
}

function parseFromTo(val: string): { departure: string; destination: string } {
  const raw = (val || '').trim()
  const parts = raw.split(/\s*[→\-–]\s*|\s+/).map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) {
    return {
      departure: parts[0] || '',
      destination: parts[1] || '',
    }
  }
  if (parts.length === 1) {
    return { departure: parts[0] || '', destination: '' }
  }
  return { departure: '', destination: '' }
}

const FIELD_TO_ROW: Partial<Record<LogbookColumnKey, keyof PlatEditorRow>> = {
  date: 'date',
  aircraft: 'aircraft',
  identification: 'registration',
  departure: 'departure',
  fromTo: 'departure',
  destination: 'destination',
  total: 'total',
  pic: 'pic',
  sic: 'sic',
  night: 'night',
  xc: 'crossCountry',
  actual: 'actualInstrument',
  hood: 'simulatedInstrument',
  dayLandings: 'dayLandings',
  nightLandings: 'nightLandings',
  dualR: 'dualReceived',
  dualG: 'dualGiven',
  solo: 'solo',
  nvg: 'nvg',
  approach: 'approaches',
  remarks: 'remarks',
}

function asScanRows(value: unknown): DigifiScanRow[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is DigifiScanRow => {
    if (!row || typeof row !== 'object') return false
    const record = row as { rowIndex?: unknown; cells?: unknown }
    return typeof record.rowIndex === 'number' && !!record.cells && typeof record.cells === 'object'
  })
}

export function serializePlatGridLayout(grid: PlatGridHandle, name = 'Pilot layout'): PlatBuilderLayout {
  return {
    name,
    layout: grid.layout.value,
    splitIndex: grid.layout.value === 'two-page' ? grid.twoPageSplitIndex.value : null,
    defaultRowCount: grid.rowCount.value,
    defaultYear: grid.defaultYear.value,
    columns: grid.visibleColumns.value.map((column) => ({
      id: column.id,
      label: column.label,
      fieldKey: column.fieldKey,
      order: column.order,
      width: column.width,
      categoryClassValue: column.categoryClassValue,
      columnKind: column.columnKind,
    })),
  }
}

export function restorePlatLayoutToGrid(grid: PlatGridHandle, layout: PlatBuilderLayout): void {
  grid.loadTemplate({
    columns: layout.columns,
    layout: layout.layout,
    default_row_count: layout.defaultRowCount,
    two_page_split_index: layout.splitIndex ?? undefined,
  })
  if (typeof layout.defaultYear === 'number' && Number.isFinite(layout.defaultYear)) {
    grid.defaultYear.value = layout.defaultYear
  } else if (layout.defaultYear === null) {
    grid.defaultYear.value = null
  }
}

export function applyPlatOcrToGrid(grid: PlatGridHandle, ocrJson: unknown): void {
  grid.clearGrid()
  if (!ocrJson || typeof ocrJson !== 'object') return
  const record = ocrJson as { leftRows?: unknown; rightRows?: unknown }
  const leftRows = asScanRows(record.leftRows)
  const rightRows = asScanRows(record.rightRows)
  if (leftRows.length) grid.applyScanResults('left', leftRows)
  if (rightRows.length) {
    grid.applyScanResults(grid.layout.value === 'two-page' ? 'right' : 'right', rightRows)
  }
}

export function platRowsFromBuilderGrid(grid: PlatGridHandle): PlatEditorRow[] {
  const columns = grid.visibleColumns.value
  let lastDateIso: string | null = null
  const spreadYear: DigifiSpreadYearState = { year: null }
  return grid.rows.value
    .map((row) => {
      const mapped = emptyPlatEditorRow()
      for (const column of columns) {
        const value = (row.cells[column.id] ?? '').trim()
        if (!value || !column.fieldKey) continue
        if (column.fieldKey === 'fromTo') {
          const split = parseFromTo(value)
          if (split.departure) mapped.departure = split.departure
          if (split.destination) mapped.destination = split.destination
          continue
        }
        const target = FIELD_TO_ROW[column.fieldKey]
        if (!target) continue
        mapped[target] = value
      }
      if (mapped.date) {
        mapped.date = normalizeDigifiDateCell(
          mapped.date,
          grid.defaultYear.value,
          lastDateIso,
          spreadYear
        )
        if (mapped.date) lastDateIso = mapped.date
      }
      return mapped
    })
    .filter((row) =>
      Object.entries(row).some(([key, value]) => key !== 'note' && String(value).trim().length > 0)
    )
}

export function restorePlatRowsToGrid(grid: PlatGridHandle, rows: PlatEditorRow[]): void {
  grid.clearGrid()
  const columns = grid.visibleColumns.value
  rows.forEach((row, rowIndex) => {
    if (rowIndex >= grid.rows.value.length) return
    for (const column of columns) {
      if (!column.fieldKey) continue
      if (column.fieldKey === 'fromTo') {
        const combined = [row.departure, row.destination].filter((part) => part.trim()).join(' → ')
        if (combined) grid.setCell(rowIndex, column.id, combined)
        continue
      }
      const target = FIELD_TO_ROW[column.fieldKey]
      if (!target) continue
      const value = row[target]?.trim()
      if (value) grid.setCell(rowIndex, column.id, value)
    }
  })
}
