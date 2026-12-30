import { builderRowsWithData, gridToEntries } from '~/composables/useLogbookBuilderImport'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import type { BuilderColumn, BuilderLayout, BuilderTemplateColumn } from '~/utils/logbookBuilderTypes'
import type { DigifiScanRow } from '~/utils/digifiTypes'
import type { LogEntry, LogbookColumnKey } from '~/utils/logbookTypes'
import { absorbQualificationTags } from '~/utils/qualificationTags'
import { emptyPlatEditorRow, normalizePlatCategoryClass, type PlatEditorRow } from '~/utils/platOpsView'

export type PlatGridHandle = ReturnType<typeof useLogbookBuilderGrid>

export type PlatBuilderLayout = {
  name: string
  layout: BuilderLayout
  splitIndex: number | null
  defaultRowCount: number
  defaultYear?: number | null
  columns: BuilderTemplateColumn[]
}

const FIELD_TO_ROW: Partial<Record<LogbookColumnKey, keyof PlatEditorRow>> = {
  date: 'date',
  aircraft: 'aircraft',
  identification: 'registration',
  departure: 'departure',
  destination: 'destination',
  route: 'route',
  role: 'role',
  categoryClass: 'aircraftCategoryClass',
  flightNumber: 'flightNumber',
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
  approachType: 'approachType',
  pilots: 'trainingElements',
  pilotRole: 'trainingInstructor',
  remarks: 'remarks',
  simulator: 'simulator',
}

function asScanRows(value: unknown): DigifiScanRow[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is DigifiScanRow => {
    if (!row || typeof row !== 'object') return false
    const record = row as { rowIndex?: unknown; cells?: unknown }
    return typeof record.rowIndex === 'number' && !!record.cells && typeof record.cells === 'object'
  })
}

function cellValue(row: { cells?: Record<string, string> }, columns: BuilderColumn[], key: LogbookColumnKey): string {
  const column = columns.find((item) => item.fieldKey === key)
  if (!column) return ''
  return (row.cells?.[column.id] ?? '').trim()
}

function numberText(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? '' : String(value)
}

function platEditorRowFromDigifiEntry(
  entry: LogEntry,
  source: { cells?: Record<string, string> },
  columns: BuilderColumn[]
): PlatEditorRow {
  const mapped = emptyPlatEditorRow()
  const dateCell = cellValue(source, columns, 'date')
  const fromToCell = cellValue(source, columns, 'fromTo')
  const departureCell = cellValue(source, columns, 'departure')
  const destinationCell = cellValue(source, columns, 'destination')
  const aircraftCell = cellValue(source, columns, 'aircraft')
  const identCell = cellValue(source, columns, 'identification')

  mapped.date = dateCell ? applyExplicitPlatDateYear(entry.date, dateCell) : ''
  mapped.departure = fromToCell || departureCell ? (entry.departure === 'UNKNOWN' ? '' : entry.departure) : ''
  mapped.destination = fromToCell || destinationCell ? (entry.destination === 'UNKNOWN' ? '' : entry.destination) : ''
  mapped.aircraft = aircraftCell ? (entry.aircraftMakeModel === 'Unknown' ? aircraftCell : entry.aircraftMakeModel) : ''
  mapped.registration = identCell ? (entry.registration === 'N00000' ? identCell : entry.registration) : ''
  mapped.route = entry.route || ''
  mapped.role = entry.role || ''
  const categoryCell = cellValue(source, columns, 'categoryClass')
  mapped.aircraftCategoryClass = categoryCell
    ? normalizePlatCategoryClass(entry.aircraftCategoryClass)
    : ''
  mapped.categoryClassTime = numberText(entry.categoryClassTime)
  mapped.flightNumber = entry.flightNumber || ''
  mapped.total = numberText(entry.flightTime.total)
  mapped.pic = numberText(entry.flightTime.pic)
  mapped.sic = numberText(entry.flightTime.sic)
  mapped.night = numberText(entry.flightTime.night)
  mapped.crossCountry = numberText(entry.flightTime.crossCountry)
  mapped.actualInstrument = numberText(entry.flightTime.actualInstrument)
  mapped.simulatedInstrument = numberText(entry.flightTime.simulatedInstrument)
  mapped.dayLandings = numberText(entry.performance.dayLandings)
  mapped.nightLandings = numberText(entry.performance.nightLandings)
  mapped.dualReceived = numberText(entry.flightTime.dual)
  mapped.dualGiven = numberText(entry.flightTime.dualGiven)
  mapped.solo = numberText(entry.flightTime.solo)
  mapped.nvg = numberText(entry.flightTime.nvg)
  mapped.ffs = numberText(entry.flightTime.ffs)
  mapped.ftd = numberText(entry.flightTime.ftd)
  mapped.atd = numberText(entry.flightTime.atd)
  mapped.approaches = numberText(entry.performance.approachCount)
  mapped.approachType = entry.performance.approachType || ''
  mapped.approachesList = entry.performance.approaches ?? []
  mapped.remarks = entry.remarks || ''
  mapped.flightConditions = [...(entry.flightConditions ?? [])]
  const folded = absorbQualificationTags(entry)
  mapped.tags = [...(folded.tags ?? [])]
  mapped.isTurbine = folded.isTurbine ?? null
  mapped.isComplex = folded.isComplex ?? null
  mapped.trainingElements = entry.trainingElements || ''
  mapped.trainingInstructor = entry.trainingInstructor || ''
  mapped.logbookType = entry.logbookType === 'simulator' ? 'simulator' : 'flight'
  mapped.simulator = cellValue(source, columns, 'simulator')
  return mapped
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

export type PlatGridSnapshot = {
  cells: Array<Record<string, string>>
  tags: string[][]
  layout: PlatBuilderLayout
  year: number | null
}

function asStringRecord(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const cells: Record<string, string> = {}
  for (const [key, cell] of Object.entries(value as Record<string, unknown>)) {
    if (typeof cell === 'string') cells[key] = cell
  }
  return cells
}

function asPlatBuilderLayout(value: unknown): PlatBuilderLayout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.columns)) return null
  const layout = record.layout === 'two-page' ? 'two-page' : record.layout === 'single' ? 'single' : null
  if (!layout) return null
  const defaultRowCount =
    typeof record.defaultRowCount === 'number' && Number.isFinite(record.defaultRowCount)
      ? record.defaultRowCount
      : null
  if (defaultRowCount == null || defaultRowCount <= 0) return null
  const columns = record.columns.flatMap((column, index) => {
    if (!column || typeof column !== 'object' || Array.isArray(column)) return []
    const item = column as Record<string, unknown>
    if (typeof item.id !== 'string' || typeof item.label !== 'string') return []
    return [
      {
        id: item.id,
        label: item.label,
        fieldKey: typeof item.fieldKey === 'string' ? (item.fieldKey as BuilderTemplateColumn['fieldKey']) : null,
        order: typeof item.order === 'number' ? item.order : index,
        width: typeof item.width === 'number' ? item.width : undefined,
        categoryClassValue: typeof item.categoryClassValue === 'string' ? item.categoryClassValue : undefined,
        columnKind:
          item.columnKind === 'day' || item.columnKind === 'custom' ? item.columnKind : undefined,
      },
    ]
  })
  if (!columns.length) return null
  return {
    name: typeof record.name === 'string' && record.name.trim() ? record.name : 'Pilot layout',
    layout,
    splitIndex: typeof record.splitIndex === 'number' ? record.splitIndex : null,
    defaultRowCount,
    defaultYear: typeof record.defaultYear === 'number' && Number.isFinite(record.defaultYear) ? record.defaultYear : null,
    columns,
  }
}

export function capturePlatGridSnapshot(grid: PlatGridHandle): PlatGridSnapshot {
  return {
    cells: grid.rows.value.map((row) => ({ ...(row.cells ?? {}) })),
    tags: grid.rows.value.map((row) => [...(row.tags ?? [])]),
    layout: serializePlatGridLayout(grid),
    year: grid.defaultYear.value ?? null,
  }
}

export function restorePlatGridSnapshot(grid: PlatGridHandle, snapshot: PlatGridSnapshot): void {
  restorePlatLayoutToGrid(grid, snapshot.layout)
  if (typeof snapshot.year === 'number' && Number.isFinite(snapshot.year)) {
    grid.defaultYear.value = snapshot.year
  } else {
    grid.defaultYear.value = null
  }
  const rowCount = Math.max(1, snapshot.cells.length, snapshot.layout.defaultRowCount)
  if (grid.rows.value.length !== rowCount) grid.setRowCount(rowCount)
  snapshot.cells.forEach((cells, rowIndex) => {
    for (const [columnId, value] of Object.entries(cells)) {
      if (value) grid.setCell(rowIndex, columnId, value)
    }
  })
  snapshot.tags.forEach((tags, rowIndex) => {
    if (tags.length) grid.setRowTags(rowIndex, tags)
  })
}

export function platGridSnapshotFromCorrections(value: unknown): PlatGridSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const grid = (value as { grid?: unknown }).grid
  if (!grid || typeof grid !== 'object' || Array.isArray(grid)) return null
  const record = grid as Record<string, unknown>
  if (!Array.isArray(record.cells)) return null
  const layout = asPlatBuilderLayout(record.layout)
  if (!layout) return null
  const cells = record.cells.map((row) => asStringRecord(row) ?? {})
  const tags = Array.isArray(record.tags)
    ? record.tags.map((row) =>
        Array.isArray(row) ? row.filter((tag): tag is string => typeof tag === 'string') : []
      )
    : cells.map(() => [])
  const year =
    typeof record.year === 'number' && Number.isFinite(record.year)
      ? record.year
      : record.year === null
        ? null
        : layout.defaultYear ?? null
  return { cells, tags, layout, year }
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

export function platGridCellFingerprint(rows: Array<{ cells?: Record<string, string> }>): string {
  return JSON.stringify(rows.map((row) => row.cells ?? {}))
}

export function shouldReapplyPlatSpreadAfterPrefetch(input: {
  openedWithOcr: boolean
  openedFingerprint: string
  currentFingerprint: string
}): boolean {
  if (input.openedWithOcr) return false
  return input.openedFingerprint === input.currentFingerprint
}

/** Keep a typed four-digit year from the cell; do not rewrite digifiDateNormalize (PR #363). */
export function explicitPlatDateYear(raw: string): number | null {
  const trimmed = (raw || '').trim()
  const iso = trimmed.match(/^(\d{4})-\d{1,2}-\d{1,2}$/)
  if (iso?.[1]) return Number(iso[1])
  const slash = trimmed.match(/^\d{1,2}[/-]\d{1,2}[/-](\d{4})$/)
  if (slash?.[1]) return Number(slash[1])
  return null
}

export function applyExplicitPlatDateYear(isoDate: string, rawCell: string): string {
  const trimmed = (rawCell || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const year = explicitPlatDateYear(trimmed)
  const parts = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!year || !parts?.[2] || !parts[3]) return isoDate
  return `${String(year).padStart(4, '0')}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`
}

export function platRowsFromBuilderGrid(grid: PlatGridHandle): PlatEditorRow[] {
  const columns = grid.visibleColumns.value
  const sourceRows = builderRowsWithData(columns, grid.rows.value)
  const entries = gridToEntries({
    columns,
    rows: grid.rows.value,
    defaultRole: grid.defaultImportRole.value || 'PIC',
    defaultYear: grid.defaultYear.value,
  })
  return entries.map((entry, index) => {
    const source = sourceRows[index] ?? { cells: {} }
    const mapped = platEditorRowFromDigifiEntry(entry, source, columns)
    mapped.date = applyExplicitPlatDateYear(mapped.date, cellValue(source, columns, 'date'))
    return mapped
  })
}

export function restorePlatRowsToGrid(grid: PlatGridHandle, rows: PlatEditorRow[]): void {
  grid.clearGrid()
  const columns = grid.visibleColumns.value
  rows.forEach((row, rowIndex) => {
    if (rowIndex >= grid.rows.value.length) return
    for (const column of columns) {
      if (!column.fieldKey) continue
      if (column.fieldKey === 'fromTo') {
        const routeParts = (row.route ?? '').trim().split(/\s+/).filter(Boolean)
        const combined = [row.departure, ...routeParts, row.destination].filter((part) => part.trim()).join(' → ')
        if (combined) grid.setCell(rowIndex, column.id, combined)
        continue
      }
      if (column.fieldKey === 'conditions') {
        const conditions = (row.flightConditions ?? []).join(', ')
        if (conditions) grid.setCell(rowIndex, column.id, conditions)
        continue
      }
      const target = FIELD_TO_ROW[column.fieldKey]
      if (!target) continue
      const value = row[target]
      if (typeof value === 'string' && value.trim()) grid.setCell(rowIndex, column.id, value)
    }
    if (row.tags?.length) grid.setRowTags(rowIndex, row.tags)
  })
}
