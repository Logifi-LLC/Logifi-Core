import type { BuilderLayout } from '~/utils/logbookBuilderTypes'
import type { DigifiPageSide } from '~/utils/digifiTypes'
import { pickNextPendingMobileScan, type PendingMobileScan } from '~/utils/digifiMobileScanQueue'

export interface DesktopCompanionScanJob {
  source: 'companion'
  photoId: string
  pageSide: DigifiPageSide
  createdAt: string
}

export interface DesktopLocalScanJob {
  source: 'local'
  pageSide: DigifiPageSide
  file: File
}

export type DesktopScanJob = DesktopCompanionScanJob | DesktopLocalScanJob

export interface DesktopCompanionQueueItem {
  photoId: string
  pageSide: DigifiPageSide
  createdAt: string
}

function pickNextCompanionJob(
  companionQueue: DesktopCompanionQueueItem[],
  layout: BuilderLayout,
  leftPageScanned: boolean
): DesktopCompanionQueueItem | null {
  const pending = [...companionQueue].sort((a, b) => {
    if (a.pageSide !== b.pageSide) return a.pageSide === 'left' ? -1 : 1
    return a.createdAt.localeCompare(b.createdAt)
  })
  for (const item of pending) {
    if (item.pageSide === 'right' && layout === 'two-page' && !leftPageScanned) continue
    return item
  }
  return null
}

/** One scan at a time; left always before right across companion + local queues. */
export function pickNextDesktopScanJob(
  companionQueue: DesktopCompanionQueueItem[],
  localPending: PendingMobileScan[],
  layout: BuilderLayout,
  leftPageScanned: boolean
): DesktopScanJob | null {
  const companionNext = pickNextCompanionJob(companionQueue, layout, leftPageScanned)
  const localNext = pickNextPendingMobileScan(localPending, layout, leftPageScanned)

  if (companionNext?.pageSide === 'left' || localNext?.pageSide === 'left') {
    if (companionNext?.pageSide === 'left') {
      return { source: 'companion', ...companionNext }
    }
    if (localNext) {
      return { source: 'local', pageSide: localNext.pageSide, file: localNext.file }
    }
  }

  if (companionNext?.pageSide === 'right') {
    return { source: 'companion', ...companionNext }
  }
  if (localNext?.pageSide === 'right') {
    return { source: 'local', pageSide: localNext.pageSide, file: localNext.file }
  }

  return null
}

/** Map a multi-file drop/browse onto page sides for a two-page spread. */
export function assignDigifiPageFiles(
  files: File[],
  layout: BuilderLayout,
  targetSide: DigifiPageSide
): PendingMobileScan[] {
  if (files.length === 0) return []
  if (layout === 'two-page' && files.length >= 2) {
    return [
      { pageSide: 'left', file: files[0]! },
      { pageSide: 'right', file: files[1]! },
    ]
  }
  return [{ pageSide: targetSide, file: files[0]! }]
}