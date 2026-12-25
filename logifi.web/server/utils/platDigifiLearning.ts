import type { DigifiTemplateColumn } from '../../app/utils/digifiTypes'
import type { DigifiScanRow } from '../../app/utils/digifiTypes'
import type { PlatEditorRow } from '../../app/utils/platOpsView'
import type { LogbookColumnKey } from '../../app/utils/logbookTypes'
import {
  buildDigifiFeedbackContextFromRow,
  buildDigifiFeedbackContextKey,
  normalizeDigifiFeedbackValue,
} from '../../app/utils/digifiFeedback'
import { collectDigifiCorrectionFeedback, type DigifiCorrectionFeedbackItem } from '../../shared/digifiCorrectionFeedbackCollect'
import { collectDigifiVocabularyFromGridRows } from '../../shared/digifiVocabularyCollect'
import {
  persistDigifiCorrectionFeedbackItems,
  persistDigifiVocabularyItems,
} from '../../shared/digifiLearningPersist'
import { extractPlatFlightRows, linkedPrimaryPageId } from './platPublish'
import type { PlatLogbookLayout } from './platSpreadDigifi'

function asScanRows(value: unknown): DigifiScanRow[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is DigifiScanRow => {
    if (!row || typeof row !== 'object') return false
    const record = row as { rowIndex?: unknown; cells?: unknown }
    return typeof record.rowIndex === 'number' && !!record.cells && typeof record.cells === 'object'
  })
}

function mergedOcrScanRows(ocrJson: unknown): DigifiScanRow[] {
  if (!ocrJson || typeof ocrJson !== 'object') return []
  const record = ocrJson as { leftRows?: unknown; rightRows?: unknown }
  const byIndex = new Map<number, DigifiScanRow>()
  for (const row of [...asScanRows(record.leftRows), ...asScanRows(record.rightRows)]) {
    const existing = byIndex.get(row.rowIndex) ?? { rowIndex: row.rowIndex, cells: {}, tags: [] }
    existing.cells = { ...existing.cells, ...row.cells }
    existing.cellMeta = { ...(existing.cellMeta ?? {}), ...(row.cellMeta ?? {}) }
    existing.tags = Array.from(new Set([...(existing.tags ?? []), ...(row.tags ?? [])]))
    byIndex.set(row.rowIndex, existing)
  }
  return [...byIndex.values()].sort((a, b) => a.rowIndex - b.rowIndex)
}

function digifiRowsWithData(columns: DigifiTemplateColumn[], rows: DigifiScanRow[]): DigifiScanRow[] {
  const colIds = columns.map((column) => column.id)
  return rows
    .filter((row) => colIds.some((colId) => (row.cells[colId] ?? '').trim()))
    .sort((a, b) => a.rowIndex - b.rowIndex)
}

function platFieldValue(row: PlatEditorRow, fieldKey: LogbookColumnKey): string {
  switch (fieldKey) {
    case 'date':
      return (row.date ?? '').trim()
    case 'aircraft':
      return (row.aircraft ?? '').trim()
    case 'identification':
      return (row.registration ?? '').trim()
    case 'departure':
      return (row.departure ?? '').trim()
    case 'destination':
      return (row.destination ?? '').trim()
    case 'route':
      return (row.route ?? '').trim()
    case 'categoryClass':
      return (row.aircraftCategoryClass ?? '').trim()
    case 'remarks':
      return (row.remarks ?? '').trim()
    default:
      return ''
  }
}

function asPlatEditorRow(row: Record<string, unknown>): PlatEditorRow {
  const read = (key: string) => (typeof row[key] === 'string' ? row[key] : '')
  return {
    date: read('date'),
    aircraft: read('aircraft'),
    registration: read('registration'),
    departure: read('departure'),
    destination: read('destination'),
    total: read('total'),
    pic: read('pic'),
    sic: read('sic'),
    night: read('night'),
    crossCountry: read('crossCountry'),
    actualInstrument: read('actualInstrument'),
    simulatedInstrument: read('simulatedInstrument'),
    dayLandings: read('dayLandings'),
    nightLandings: read('nightLandings'),
    remarks: read('remarks'),
    note: read('note'),
    route: read('route'),
    role: read('role'),
    aircraftCategoryClass: read('aircraftCategoryClass'),
  }
}

/** Pair OCR rows (with Digifi meta) to worker-approved Plat rows by data-row order. */
export function collectPlatDigifiCorrectionFeedback(input: {
  layout: Pick<PlatLogbookLayout, 'columns'>
  ocrJson: unknown
  workerCorrections: unknown
}): DigifiCorrectionFeedbackItem[] {
  if (linkedPrimaryPageId(input.workerCorrections)) return []
  const workerRaw = extractPlatFlightRows(input.workerCorrections)
  if (workerRaw.length === 0) return []

  const workerRows = workerRaw.map((row) => asPlatEditorRow(row))
  const scanRows = digifiRowsWithData(input.layout.columns, mergedOcrScanRows(input.ocrJson))
  if (scanRows.length === 0) return []

  const sortedColumns = [...input.layout.columns].sort((a, b) => a.order - b.order)
  const feedbackItems = new Map<string, DigifiCorrectionFeedbackItem>()

  const paired = Math.min(scanRows.length, workerRows.length)
  for (let index = 0; index < paired; index++) {
    const scanRow = scanRows[index]!
    const workerRow = workerRows[index]!
    const cells = { ...scanRow.cells }
    for (const column of sortedColumns) {
      const fieldKey = column.fieldKey
      if (!fieldKey) continue
      const correctedValue = platFieldValue(workerRow, fieldKey)
      if (correctedValue) cells[column.id] = correctedValue
    }
    const context = buildDigifiFeedbackContextFromRow({ cells }, sortedColumns)

    for (const column of sortedColumns) {
      const meta = scanRow.cellMeta?.[column.id]
      const fieldKey = meta?.fieldKey ?? column.fieldKey
      if (!meta || !fieldKey) continue

      const rawValue = (meta.rawValue ?? '').trim()
      const scanResolvedValue = (meta.resolvedValue ?? '').trim()
      const correctedValue = platFieldValue(workerRow, fieldKey)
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

function workerRowsToVocabularyGrid(
  layout: Pick<PlatLogbookLayout, 'columns'>,
  workerCorrections: unknown
): Array<{ cells: Record<string, string> }> {
  const workerRaw = extractPlatFlightRows(workerCorrections)
  return workerRaw.map((row) => {
    const plat = asPlatEditorRow(row)
    const cells: Record<string, string> = {}
    for (const column of layout.columns) {
      if (!column.fieldKey) continue
      const value = platFieldValue(plat, column.fieldKey)
      if (value) cells[column.id] = value
    }
    return { cells }
  })
}

export function collectPlatDigifiVocabulary(input: {
  layout: Pick<PlatLogbookLayout, 'columns'>
  workerCorrections: unknown
}) {
  return collectDigifiVocabularyFromGridRows(
    input.layout.columns,
    workerRowsToVocabularyGrid(input.layout, input.workerCorrections)
  )
}

/** Also accepts builder grid rows when the client sends a digifi_learning payload. */
export function collectDigifiLearningFromGridRows(
  columns: DigifiTemplateColumn[],
  rows: Array<{ cells: Record<string, string>; digifiCellMeta?: Record<string, unknown> }>
) {
  return {
    feedback: collectDigifiCorrectionFeedback(columns, rows as Parameters<typeof collectDigifiCorrectionFeedback>[1]),
    vocabulary: collectDigifiVocabularyFromGridRows(columns, rows),
  }
}

export async function recordPlatDigifiLearningWriteBack(input: {
  supabase: any
  pilotUserId: string
  layout: PlatLogbookLayout | null
  ocrJson: unknown
  workerCorrections: unknown
}): Promise<void> {
  if (!input.layout || !input.workerCorrections) return
  const feedback = collectPlatDigifiCorrectionFeedback({
    layout: input.layout,
    ocrJson: input.ocrJson,
    workerCorrections: input.workerCorrections,
  })
  const vocabulary = collectPlatDigifiVocabulary({
    layout: input.layout,
    workerCorrections: input.workerCorrections,
  })
  await persistDigifiCorrectionFeedbackItems(input.supabase, input.pilotUserId, feedback)
  await persistDigifiVocabularyItems(input.supabase, input.pilotUserId, vocabulary)
}

export async function recordPlatDigifiLearningWriteBackSafe(input: {
  supabase: any
  pilotUserId: string
  layout: PlatLogbookLayout | null
  ocrJson: unknown
  workerCorrections: unknown
}): Promise<void> {
  try {
    await recordPlatDigifiLearningWriteBack(input)
  } catch (error) {
    console.warn('[plat-digifi] learning write-back failed:', error)
  }
}