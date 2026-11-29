import type { BuilderColumn } from '~/utils/logbookBuilderTypes'
import { DEFAULT_COLUMN_WIDTH } from '~/utils/logbookBuilderTypes'
import type { LogbookColumnKey } from '~/utils/logbookTypes'

/** Minimum render and resize floor for specific mapped fields (From/To/Route). */
export const BUILDER_FIELD_MIN_COLUMN_WIDTH: Partial<Record<LogbookColumnKey, number>> = {
  departure: 100,
  destination: 100,
  route: 120,
}

export function builderColumnResizeFloor(
  fieldKey: LogbookColumnKey | null,
  globalMinPx: number
): number {
  if (fieldKey && BUILDER_FIELD_MIN_COLUMN_WIDTH[fieldKey] != null) {
    return BUILDER_FIELD_MIN_COLUMN_WIDTH[fieldKey]!
  }
  return globalMinPx
}

export function builderColumnRenderWidth(col: Pick<BuilderColumn, 'fieldKey' | 'width'>): number {
  const stored = col.width ?? DEFAULT_COLUMN_WIDTH
  const floor = col.fieldKey ? BUILDER_FIELD_MIN_COLUMN_WIDTH[col.fieldKey] : undefined
  return floor != null ? Math.max(stored, floor) : stored
}