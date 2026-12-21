export function platPilotPageStatusLabel(status: string): string {
  if (status === 'uploaded') return 'Uploaded'
  if (status === 'in_review' || status === 'approved' || status === 'extracted') return 'Digitizing'
  if (status === 'imported') return 'In your logbook'
  if (status === 'rejected') return 'Needs retake'
  return 'Uploaded'
}

export function platDeliveryPacketReady(counts: {
  imported?: number
  total?: number
}): boolean {
  const total = counts.total ?? 0
  return total > 0 && (counts.imported ?? 0) === total
}

export function platPilotFacingCounts(counts: {
  uploaded?: number
  in_review?: number
  approved?: number
  imported?: number
}): { uploaded: number; digitizing: number; inLogbook: number } {
  return {
    uploaded: counts.uploaded ?? 0,
    digitizing: (counts.in_review ?? 0) + (counts.approved ?? 0),
    inLogbook: counts.imported ?? 0,
  }
}

export function platPublishBannerStorageKey(sessionId: string): string {
  return `logifi-plat-publish-dismissed:${sessionId}`
}

export function isPlatPublishBannerDismissed(
  sessionId: string,
  storage: { getItem(key: string): string | null }
): boolean {
  return storage.getItem(platPublishBannerStorageKey(sessionId)) === '1'
}

export function shouldShowPlatPublishBanner(input: {
  sessionId: string | null
  importedEntries: number
  dismissed: boolean
}): boolean {
  return !!input.sessionId && input.importedEntries > 0 && !input.dismissed
}

export function platPublishSyncStorageKey(sessionId: string): string {
  return `logifi-plat-publish-synced:${sessionId}`
}

export function shouldSyncPlatPublish(input: {
  sessionId: string | null
  importedEntries: number
  alreadySynced: boolean
}): boolean {
  return !!input.sessionId && input.importedEntries > 0 && !input.alreadySynced
}
