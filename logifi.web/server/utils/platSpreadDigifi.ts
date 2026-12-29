import { DEFAULT_BUILDER_COLUMNS } from '../../app/utils/logbookBuilderTypes'
import type { BuilderLayout, BuilderTemplateColumn } from '../../app/utils/logbookBuilderTypes'
import { emptyPlatEditorRow, type PlatEditorRow } from '../../app/utils/platOpsView'
import type { DigifiScanRow } from '../../app/utils/digifiTypes'
import type { LogbookColumnKey } from '../../app/utils/logbookTypes'

export type PlatLogbookLayout = {
  name: string
  layout: BuilderLayout
  splitIndex: number | null
  defaultRowCount: number
  defaultYear?: number | null
  columns: BuilderTemplateColumn[]
}

export function platSpreadOcrCacheHit(ocrJson: unknown, force: boolean): boolean {
  if (force) return false
  if (!ocrJson || typeof ocrJson !== 'object') return false
  return true
}

export function defaultPlatLogbookLayout(): PlatLogbookLayout {
  return {
    name: 'Standard two-page',
    layout: 'two-page',
    splitIndex: 4,
    defaultRowCount: 12,
    columns: DEFAULT_BUILDER_COLUMNS.map((column, index) => ({
      id: `col-${index + 1}`,
      fieldKey: column.fieldKey,
      label: column.label,
      order: column.order,
      width: column.width,
    })),
  }
}

export function parsePlatLogbookLayout(value: unknown): PlatLogbookLayout | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const layout = record.layout === 'single' ? 'single' : record.layout === 'two-page' ? 'two-page' : null
  if (!layout) return null
  if (!Array.isArray(record.columns) || record.columns.length === 0) return null
  const columns: BuilderTemplateColumn[] = []
  for (const item of record.columns) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const column = item as Record<string, unknown>
    if (typeof column.id !== 'string' || typeof column.label !== 'string') return null
    columns.push({
      id: column.id,
      label: column.label,
      fieldKey: (column.fieldKey as BuilderTemplateColumn['fieldKey']) ?? null,
      order: typeof column.order === 'number' ? column.order : columns.length,
      width: typeof column.width === 'number' ? column.width : undefined,
      categoryClassValue:
        typeof column.categoryClassValue === 'string' ? column.categoryClassValue : undefined,
      columnKind: column.columnKind === 'day' || column.columnKind === 'custom' ? column.columnKind : undefined,
    })
  }
  return {
    name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'Custom layout',
    layout,
    splitIndex: typeof record.splitIndex === 'number' ? record.splitIndex : null,
    defaultRowCount:
      typeof record.defaultRowCount === 'number' && record.defaultRowCount > 0
        ? record.defaultRowCount
        : 12,
    ...(typeof record.defaultYear === 'number' && Number.isFinite(record.defaultYear)
      ? { defaultYear: record.defaultYear }
      : record.defaultYear === null
        ? { defaultYear: null }
        : {}),
    columns,
  }
}

export function platLayoutSummary(layout: PlatLogbookLayout | null): string {
  if (!layout) return 'Layout not set'
  return `${layout.name} · ${layout.columns.length} columns`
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
  remarks: 'remarks',
}

export function mergePlatSpreadScanRows(
  leftRows: DigifiScanRow[],
  rightRows: DigifiScanRow[]
): DigifiScanRow[] {
  const byIndex = new Map<number, DigifiScanRow>()
  for (const row of [...leftRows, ...rightRows]) {
    const existing = byIndex.get(row.rowIndex) ?? { rowIndex: row.rowIndex, cells: {}, tags: [] }
    existing.cells = { ...existing.cells, ...row.cells }
    existing.tags = Array.from(new Set([...(existing.tags ?? []), ...(row.tags ?? [])]))
    byIndex.set(row.rowIndex, existing)
  }
  return [...byIndex.values()].sort((a, b) => a.rowIndex - b.rowIndex)
}

export function platRowsFromDigifiScan(
  rows: DigifiScanRow[],
  columns: BuilderTemplateColumn[]
): PlatEditorRow[] {
  const columnById = new Map(columns.map((column) => [column.id, column]))
  return rows
    .map((row) => {
      const mapped = emptyPlatEditorRow()
      for (const [columnId, value] of Object.entries(row.cells ?? {})) {
        const fieldKey = columnById.get(columnId)?.fieldKey
        const target = fieldKey ? FIELD_TO_ROW[fieldKey] : undefined
        if (!target || !value.trim()) continue
        mapped[target] = value.trim()
      }
      return mapped
    })
    .filter((row) =>
      Object.entries(row).some(([key, value]) => key !== 'note' && String(value).trim().length > 0)
    )
}

export function platPrimarySpreadPage<T extends { page_side?: string | null; pageSide?: string | null }>(
  pages: T[]
): T | null {
  return (
    pages.find((page) => (page.page_side ?? page.pageSide) === 'left') ??
    pages.find((page) => (page.page_side ?? page.pageSide) === 'single') ??
    pages[0] ??
    null
  )
}
