import { watch, type Ref } from 'vue'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import {
  clearDraftStorage,
  columnsToTemplateColumns,
  createBuilderSpreadId,
  draftHasContent,
  readDraftFromStorage,
  readSavedBuilderDefaultYear,
  type LogbookBuilderDraft,
  writeDraftToStorage,
  writeSavedBuilderDefaultYear,
} from '~/utils/logbookBuilderDraft'
import { builderTagsColumnMinWidth } from '~/utils/logbookBuilderColumnWidth'
import { createBuilderColumn, createEmptyBuilderRow } from '~/utils/logbookBuilderTypes'

type Grid = ReturnType<typeof useLogbookBuilderGrid>

export function buildDraftFromGrid(grid: Grid): LogbookBuilderDraft {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    spreadId: grid.spreadId.value,
    columns: columnsToTemplateColumns(grid.columns.value),
    layout: grid.layout.value,
    rowCount: grid.rowCount.value,
    twoPageSplitIndex: grid.twoPageSplitIndex.value,
    tagsColumnWidth: grid.tagsColumnWidth.value,
    defaultImportRole: grid.defaultImportRole.value,
    defaultYear: grid.defaultYear.value,
    rows: grid.rows.value.map((r) => ({
      cells: { ...r.cells },
      tags: r.tags ? [...r.tags] : undefined,
      digifiCellMeta: r.digifiCellMeta
        ? Object.fromEntries(
            Object.entries(r.digifiCellMeta).map(([colId, meta]) => [colId, { ...meta }])
          )
        : undefined,
    })),
    leftPageScanned: grid.leftPageScanned.value,
    singleLayoutRightStartRow: grid.singleLayoutRightStartRow.value,
    ...(grid.digifiMobilePhase.value
      ? { digifiMobilePhase: grid.digifiMobilePhase.value }
      : {}),
  }
}

export function restoreDraftToGrid(grid: Grid, draft: LogbookBuilderDraft): void {
  const cols = draft.columns
    .sort((a, b) => a.order - b.order)
    .map((c) => createBuilderColumn({ ...c }))
  grid.columns.value = cols
  grid.layout.value = draft.layout
  grid.rowCount.value = draft.rowCount
  grid.twoPageSplitIndex.value = draft.twoPageSplitIndex
  grid.tagsColumnWidth.value = builderTagsColumnMinWidth(Number(draft.tagsColumnWidth))
  grid.defaultImportRole.value = draft.defaultImportRole
  grid.defaultYear.value = draft.defaultYear
  const ids = cols.map((c) => c.id)
  grid.rows.value = draft.rows.map((r) => {
    const row = createEmptyBuilderRow(ids)
    for (const id of ids) {
      row.cells[id] = r.cells?.[id] ?? ''
    }
    if (r.tags?.length) row.tags = [...r.tags]
    if (r.digifiCellMeta) {
      row.digifiCellMeta = Object.fromEntries(
        Object.entries(r.digifiCellMeta).map(([colId, meta]) => [colId, { ...meta }])
      )
    }
    return row
  })
  grid.leftPageScanned.value = draft.leftPageScanned
  grid.singleLayoutRightStartRow.value = draft.singleLayoutRightStartRow
  grid.spreadId.value = draft.spreadId || createBuilderSpreadId()
  grid.digifiMobilePhase.value = draft.digifiMobilePhase ?? null
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let autosaveSuspended = false

export function suspendDraftAutosave(): void {
  autosaveSuspended = true
}

export function resumeDraftAutosave(): void {
  autosaveSuspended = false
}

export function saveDraftNow(grid: Grid, userId?: string): void {
  const draft = buildDraftFromGrid(grid)
  if (!draftHasContent(draft)) {
    clearDraftStorage(userId)
    return
  }
  writeDraftToStorage(draft, userId)
}

export function clearBuilderDraft(userId?: string): void {
  clearDraftStorage(userId)
}

export function getStoredDraft(userId?: string): LogbookBuilderDraft | null {
  return readDraftFromStorage(userId)
}

export function storedDraftHasContent(userId?: string): boolean {
  const draft = readDraftFromStorage(userId)
  return draft != null && draftHasContent(draft)
}

/** Restore last-used Digifi builder year from device storage (per user when signed in). */
export function restoreBuilderDefaultYear(grid: Grid, userId?: string): void {
  const saved = readSavedBuilderDefaultYear(userId)
  if (saved != null) {
    grid.defaultYear.value = saved
  }
}

/** Persist builder default year when the user changes it (desktop toolbar + mobile wizard). */
export function setupBuilderDefaultYearPersistence(grid: Grid, userId?: string): () => void {
  const stop = watch(
    grid.defaultYear,
    (year) => {
      if (typeof year !== 'number' || !Number.isFinite(year)) return
      writeSavedBuilderDefaultYear(Math.round(year), userId)
    },
    { flush: 'sync' }
  )
  return stop
}

/** Debounced autosave while the user edits the grid. */
export function setupBuilderDraftAutosave(grid: Grid, userId?: string, debounceMs = 500): () => void {
  const scheduleSave = () => {
    if (autosaveSuspended) return
    if (autosaveTimer) clearTimeout(autosaveTimer)
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null
      saveDraftNow(grid, userId)
    }, debounceMs)
  }

  const stopRows = watch(grid.rows, scheduleSave, { deep: true })
  const stopCols = watch(grid.columns, scheduleSave, { deep: true })
  const stopLayout = watch(grid.layout, scheduleSave)
  const stopRowCount = watch(grid.rowCount, scheduleSave)
  const stopSplit = watch(grid.twoPageSplitIndex, scheduleSave)
  const stopTagsW = watch(grid.tagsColumnWidth, scheduleSave)
  const stopRole = watch(grid.defaultImportRole, scheduleSave)
  const stopYear = watch(grid.defaultYear, scheduleSave)
  const stopLeft = watch(grid.leftPageScanned, scheduleSave)
  const stopRightStart = watch(grid.singleLayoutRightStartRow, scheduleSave)
  const stopSpreadId = watch(grid.spreadId, scheduleSave)
  const stopMobilePhase = watch(grid.digifiMobilePhase, scheduleSave)

  return () => {
    if (autosaveTimer) clearTimeout(autosaveTimer)
    stopRows()
    stopCols()
    stopLayout()
    stopRowCount()
    stopSplit()
    stopTagsW()
    stopRole()
    stopYear()
    stopLeft()
    stopRightStart()
    stopSpreadId()
    stopMobilePhase()
  }
}

/** Flush draft to storage on tab close / hide (complements debounced autosave). */
export function setupBuilderDraftFlush(grid: Grid, userId?: string): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }

  const flush = () => {
    saveDraftNow(grid, userId)
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flush()
    }
  }

  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    flush()
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
