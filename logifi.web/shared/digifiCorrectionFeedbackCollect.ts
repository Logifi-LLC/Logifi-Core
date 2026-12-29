import {
  buildDigifiFeedbackContextFromRow,
  buildDigifiFeedbackContextKey,
  normalizeDigifiFeedbackValue,
} from '../app/utils/digifiFeedback'
import type { DigifiScanCellMeta } from '../app/utils/digifiTypes'
import type { DigifiTemplateColumn } from '../app/utils/digifiTypes'
import type { LogbookColumnKey } from '../app/utils/logbookTypes'

export interface DigifiCorrectionFeedbackItem {
  fieldKey: LogbookColumnKey
  rawValue: string
  rawValueKey: string
  correctedValue: string
  correctedValueKey: string
  contextKey: string
  context: Record<string, unknown>
  scanResolvedValue: string
  scanStrategy: string
}

export interface DigifiLearningGridRow {
  cells: Record<string, string>
  digifiCellMeta?: Record<string, DigifiScanCellMeta>
}

/** Collect correction feedback from grid rows that still carry Digifi cell meta. */
export function collectDigifiCorrectionFeedback(
  columns: DigifiTemplateColumn[],
  rows: DigifiLearningGridRow[]
): DigifiCorrectionFeedbackItem[] {
  const sortedColumns = [...columns].sort((a, b) => a.order - b.order)
  const feedbackItems = new Map<string, DigifiCorrectionFeedbackItem>()

  for (const row of rows) {
    const context = buildDigifiFeedbackContextFromRow(row, sortedColumns)
    for (const column of sortedColumns) {
      const meta = row.digifiCellMeta?.[column.id]
      const fieldKey = meta?.fieldKey ?? column.fieldKey
      if (!meta || !fieldKey) continue

      const rawValue = (meta.rawValue ?? '').trim()
      const scanResolvedValue = (meta.resolvedValue ?? '').trim()
      const correctedValue = (row.cells?.[column.id] ?? '').trim()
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