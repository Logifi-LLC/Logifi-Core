import type { DigifiScanCellMeta } from './digifiTypes'
import type { LogbookColumnKey } from './logbookTypes'

/**
 * Builder-only column. Not a stored logbook field.
 * - day: paper "Day" time. The logbook stores Night and Total, not day time.
 * - custom: free-text paper column. A mark or time becomes a tag, not a total.
 */
export type BuilderColumnKind = 'day' | 'custom'

/** Single column definition in the builder grid (user can map to a logbook field). */
export interface BuilderColumn {
  id: string
  fieldKey: LogbookColumnKey | null
  label: string
  order: number
  /** Width in pixels (optional; default applied in composable). */
  width?: number
  /** When fieldKey is 'categoryClass', specific category (ASEL, AMEL, etc.) so column title is that value. */
  categoryClassValue?: string
  /** Set for Day time and custom paper columns. Omitted for mapped logbook fields. */
  columnKind?: BuilderColumnKind
}

/** One row in the draft grid: cell values by column id plus optional tags. */
export interface BuilderRow {
  cells: Record<string, string>
  tags?: string[]
  digifiCellMeta?: Record<string, DigifiScanCellMeta>
}

/** Layout mode for the builder (single page or two-page spread). */
export type BuilderLayout = 'single' | 'two-page'

/** Client-side shape for a saved template (matches DB columns JSONB + layout/row count). */
export interface BuilderTemplate {
  id: string
  name: string
  layout: BuilderLayout
  defaultRowCount: number
  columns: BuilderTemplateColumn[]
  createdAt?: string
  updatedAt?: string
}

/** Column as stored in a template (same as BuilderColumn but for serialization). */
export interface BuilderTemplateColumn {
  id: string
  fieldKey: LogbookColumnKey | null
  label: string
  order: number
  width?: number
  categoryClassValue?: string
  columnKind?: BuilderColumnKind
}

/** Default number of rows when creating a new grid. */
export const DEFAULT_BUILDER_ROW_COUNT = 10
export const MAX_BUILDER_ROW_COUNT = 100

/** Default width for data columns (px); wide enough so headers like "IDENTIFICATION" don't overlap. */
export const DEFAULT_COLUMN_WIDTH = 120
/** Default Tags column width (px). Preset chips plus + Tag fit on one line. */
export const DEFAULT_TAGS_COLUMN_WIDTH = 300

/** Category/Class options for the builder (match main logbook Add Entry). */
export const CATEGORY_CLASS_OPTIONS = [
  'ASEL', 'AMEL', 'ASES', 'AMES', 'HELI', 'GYRO', 'GLID', 'BAL', 'AIRS', 'PL', 'WSC-L', 'WSC-S',
] as const

/** Field keys rendered as native select elements in builder cells (not category/class time columns). */
export const BUILDER_SELECT_FIELD_KEYS: LogbookColumnKey[] = [
  'role',
  'pilotRole',
  'approachType',
  'categoryClass',
]

export function isBuilderSelectField(column: {
  fieldKey: LogbookColumnKey | null
  categoryClassValue?: string
}): boolean {
  if (!column.fieldKey || !BUILDER_SELECT_FIELD_KEYS.includes(column.fieldKey)) return false
  if (column.fieldKey === 'categoryClass' && column.categoryClassValue != null) return false
  return true
}

/** Digifi does not OCR these — set manually (toolbar default role, Pilot Role dropdown). */
export const DIGIFI_MANUAL_ONLY_FIELD_KEYS: LogbookColumnKey[] = ['role', 'pilotRole']

/** Compact mobile wizard checklist (scan-able Digifi field keys). */
export const DIGIFI_SCAN_FIELD_CHECKLIST: { fieldKey: LogbookColumnKey; label: string }[] = [
  { fieldKey: 'date', label: 'Date' },
  { fieldKey: 'aircraft', label: 'Aircraft' },
  { fieldKey: 'identification', label: 'Ident' },
  { fieldKey: 'flightNumber', label: 'Flt #' },
  { fieldKey: 'departure', label: 'From' },
  { fieldKey: 'destination', label: 'To' },
  { fieldKey: 'route', label: 'Route' },
  { fieldKey: 'remarks', label: 'Remarks' },
  { fieldKey: 'pic', label: 'PIC' },
  { fieldKey: 'sic', label: 'SIC' },
  { fieldKey: 'dualR', label: 'Dual R' },
  { fieldKey: 'solo', label: 'Solo' },
  { fieldKey: 'night', label: 'Night' },
  { fieldKey: 'actual', label: 'Actual' },
  { fieldKey: 'hood', label: 'Hood' },
  { fieldKey: 'dualG', label: 'Dual G' },
  { fieldKey: 'xc', label: 'XC' },
  { fieldKey: 'dayLandings', label: 'Day ldg' },
  { fieldKey: 'nightLandings', label: 'Night ldg' },
  { fieldKey: 'approach', label: 'Appr' },
  { fieldKey: 'approachType', label: 'Appr type' },
  { fieldKey: 'total', label: 'Total' },
  { fieldKey: 'categoryClass', label: 'Cat/class' },
  { fieldKey: 'simulator', label: 'Sim' },
]

export function isDigifiManualOnlyField(fieldKey: LogbookColumnKey | null): boolean {
  return fieldKey != null && DIGIFI_MANUAL_ONLY_FIELD_KEYS.includes(fieldKey)
}

/** Role options for Default role and Role column (match main logbook). */
export const ROLE_OPTIONS = [
  { value: 'PIC', label: 'PIC' },
  { value: 'SIC', label: 'SIC' },
  { value: 'Dual Received', label: 'Student (Dual Received)' },
  { value: 'Solo', label: 'Solo' },
  { value: 'Safety Pilot', label: 'Safety Pilot' },
  { value: 'Examiner', label: 'Examiner' },
  { value: 'Instructor', label: 'Instructor' },
] as const

/** Pilot Role options (other pilot's job: trainingInstructor; match main logbook). */
export const PILOT_ROLE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'Student', label: 'Student' },
  { value: 'Instructor', label: 'Instructor' },
  { value: 'Safety Pilot', label: 'Safety Pilot' },
  { value: 'Captain', label: 'Captain' },
  { value: 'First Officer', label: 'First Officer' },
] as const

/** Approach type options for the builder (aligned with main logbook). */
export const APPROACH_TYPE_OPTIONS = [
  'ILS',
  'LOC',
  'VOR',
  'GPS',
  'RNAV',
  'LPV',
  'LNAV',
  'LNAV/VNAV',
  'Visual',
  'Other',
] as const

/** Default columns for a new grid (Date, From, To, Route, PIC, Total + Tags column is fixed in UI). */
export const DEFAULT_BUILDER_COLUMNS: Omit<BuilderColumn, 'id'>[] = [
  { fieldKey: 'date', label: 'Date', order: 0, width: 100 },
  { fieldKey: 'departure', label: 'From', order: 1, width: 100 },
  { fieldKey: 'destination', label: 'To', order: 2, width: 100 },
  { fieldKey: 'route', label: 'Route', order: 3, width: 120 },
  { fieldKey: 'pic', label: 'PIC', order: 4, width: 70 },
  { fieldKey: 'total', label: 'Total', order: 5, width: 70 },
  { fieldKey: 'approach', label: 'Approach', order: 6, width: 80 },
  { fieldKey: 'approachType', label: 'Approach Type', order: 7, width: 130 },
]

function generateId(): string {
  return crypto.randomUUID?.() ?? `col-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/** Create a new BuilderColumn with a stable id. */
export function createBuilderColumn(overrides: Partial<BuilderColumn> & { label: string; fieldKey: LogbookColumnKey | null; order: number }): BuilderColumn {
  return {
    id: overrides.id ?? generateId(),
    fieldKey: overrides.fieldKey ?? null,
    label: overrides.label,
    order: overrides.order,
    width: overrides.width,
    categoryClassValue: overrides.categoryClassValue,
    columnKind: overrides.columnKind,
  }
}

/** Create an empty row with cells for all column ids. */
export function createEmptyBuilderRow(columnIds: string[]): BuilderRow {
  const cells: Record<string, string> = {}
  for (const id of columnIds) {
    cells[id] = ''
  }
  return { cells, tags: [], digifiCellMeta: {} }
}
