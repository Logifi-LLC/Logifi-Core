import type { BuilderColumn } from '~/utils/logbookBuilderTypes'
import { DEFAULT_COLUMN_WIDTH, DEFAULT_TAGS_COLUMN_WIDTH } from '~/utils/logbookBuilderTypes'
import type { LogbookColumnKey } from '~/utils/logbookTypes'

/** Minimum render and resize floor for specific mapped fields (From/To/Route). */
export const BUILDER_FIELD_MIN_COLUMN_WIDTH: Partial<Record<LogbookColumnKey, number>> = {
  departure: 100,
  destination: 100,
  route: 120,
}

/** text-xs uppercase tracking-wider semibold (Quicksand) — safe per-character width. */
export const BUILDER_HEADER_FONT_CHAR_PX = 8.5

/** th horizontal padding (px-1.5) + resize handle gutter. */
export const BUILDER_HEADER_CHROME_PX = 22

export const BUILDER_TAGS_COLUMN_LABEL = 'Tags'

/** Minimum width so the full header title fits on one or two lines without clipping. */
export function builderColumnHeaderMinWidth(label: string): number {
  const text = (label || 'Unmapped').trim().toUpperCase()
  if (!text) return 44

  const singleLine = text.length * BUILDER_HEADER_FONT_CHAR_PX + BUILDER_HEADER_CHROME_PX
  const tokens = text.split(/\s+/).filter(Boolean)

  if (tokens.length >= 2) {
    const longestToken = Math.max(...tokens.map((token) => token.length))
    const twoLine = longestToken * BUILDER_HEADER_FONT_CHAR_PX + BUILDER_HEADER_CHROME_PX
    return Math.ceil(Math.max(twoLine, 56))
  }

  return Math.ceil(Math.max(singleLine, 44))
}

export function builderColumnContentMinWidth(
  col: Pick<BuilderColumn, 'fieldKey' | 'width' | 'label'>
): number {
  const stored = col.width ?? DEFAULT_COLUMN_WIDTH
  const fieldFloor = col.fieldKey ? BUILDER_FIELD_MIN_COLUMN_WIDTH[col.fieldKey] : undefined
  const headerFloor = builderColumnHeaderMinWidth(col.label || 'Unmapped')
  return Math.max(stored, fieldFloor ?? 0, headerFloor)
}

export function builderColumnResizeFloor(
  col: Pick<BuilderColumn, 'fieldKey' | 'label'>,
  globalMinPx: number
): number {
  const fieldFloor = col.fieldKey ? BUILDER_FIELD_MIN_COLUMN_WIDTH[col.fieldKey] : undefined
  const headerFloor = builderColumnHeaderMinWidth(col.label || 'Unmapped')
  return Math.max(globalMinPx, fieldFloor ?? 0, headerFloor)
}

export function builderColumnRenderWidth(
  col: Pick<BuilderColumn, 'fieldKey' | 'width' | 'label'>
): number {
  return builderColumnContentMinWidth(col)
}

export function builderTagsColumnMinWidth(storedWidthPx: number): number {
  const headerFloor = builderColumnHeaderMinWidth(BUILDER_TAGS_COLUMN_LABEL)
  const stored = Number.isFinite(storedWidthPx) ? storedWidthPx : 0
  return Math.max(stored, headerFloor, DEFAULT_TAGS_COLUMN_WIDTH)
}