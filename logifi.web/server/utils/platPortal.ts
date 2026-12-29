import { PLAT_UPLOAD_SESSION_TTL_MS } from './platUpload'

export const PILOT_NOTES_MAX = 4000
export const PILOT_NOTE_MAX = 1000

export type PlatPortalSessionRow = {
  id?: string
  status: string
  expires_at: string
}

export function platPortalFlagsFromSessions(
  sessions: PlatPortalSessionRow[],
  now = Date.now()
): { hasPlatPortal: boolean; hasActivePlatSession: boolean } {
  const hasPlatPortal = sessions.length > 0
  const hasActivePlatSession = sessions.some(
    (session) => session.status === 'active' && new Date(session.expires_at).getTime() > now
  )
  return { hasPlatPortal, hasActivePlatSession }
}

function compareCreatedAtIdDesc(
  a: { created_at: string; id?: string },
  b: { created_at: string; id?: string }
): number {
  const created = new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  if (created !== 0) return created
  return (b.id ?? '').localeCompare(a.id ?? '')
}

export function pickPlatPortalSession<T extends PlatPortalSessionRow & { created_at: string }>(
  sessions: T[],
  now = Date.now()
): T | null {
  if (sessions.length === 0) return null
  const sorted = [...sessions].sort(compareCreatedAtIdDesc)
  return (
    sorted.find(
      (session) => session.status === 'active' && new Date(session.expires_at).getTime() > now
    ) ?? sorted[0] ?? null
  )
}

export function pickLatestPlatSession<T extends { created_at: string; id?: string }>(
  sessions: T[]
): T | null {
  if (sessions.length === 0) return null
  return [...sessions].sort(compareCreatedAtIdDesc)[0] ?? null
}

export type PlatSessionReissueCandidate = {
  id: string
  created_at: string
  page_count?: number
}

export function pickPlatSessionToReissue<T extends PlatSessionReissueCandidate>(
  sessions: T[]
): T | null {
  if (sessions.length === 0) return null
  const withPages = sessions.filter((session) => (session.page_count ?? 0) > 0)
  const pool = withPages.length > 0 ? withPages : sessions
  return [...pool].sort(compareCreatedAtIdDesc)[0] ?? null
}

export function platSessionReissuePatch(
  nowMs: number,
  token: string,
  maxPhotos?: number
): {
  token: string
  status: 'active'
  expires_at: string
  max_photos?: number
} {
  const patch: {
    token: string
    status: 'active'
    expires_at: string
    max_photos?: number
  } = {
    token,
    status: 'active',
    expires_at: new Date(nowMs + PLAT_UPLOAD_SESSION_TTL_MS).toISOString(),
  }
  if (typeof maxPhotos === 'number') patch.max_photos = maxPhotos
  return patch
}

export function canPilotDeletePlatPage(status: string): boolean {
  return status === 'uploaded'
}

export function canPilotEditPlatPage(status: string): boolean {
  return status !== 'imported'
}

export function sanitizePilotNote(
  value: unknown,
  max: number
): { ok: true; value: string | null } | { ok: false; statusMessage: string } {
  if (value === null || value === undefined) return { ok: true, value: null }
  if (typeof value !== 'string') {
    return { ok: false, statusMessage: 'Note must be text' }
  }
  const trimmed = value.trim()
  if (!trimmed) return { ok: true, value: null }
  if (trimmed.length > max) {
    return { ok: false, statusMessage: `Note must be ${max} characters or fewer` }
  }
  return { ok: true, value: trimmed }
}

export type PlatTrackerStage = 'uploading' | 'received' | 'digitizing' | 'done'

export type PlatTracker = {
  stage: PlatTrackerStage
  totalPages: number
  completedPages: number
  importedPages: number
  uploadsSubmittedAt: string | null
}

export function derivePlatTracker(
  session: { status: string; uploads_submitted_at: string | null } | null,
  pages: Array<{ status: string }>
): PlatTracker | null {
  if (!session) return null
  const totalPages = pages.length
  const importedPages = pages.filter((page) => page.status === 'imported').length
  const completedPages = pages.filter(
    (page) => page.status === 'approved' || page.status === 'imported'
  ).length
  const digitizingCount = pages.filter(
    (page) => page.status === 'in_review' || page.status === 'approved' || page.status === 'imported'
  ).length
  const uploadsSubmittedAt = session.uploads_submitted_at
  let stage: PlatTrackerStage = 'uploading'
  if (
    session.status !== 'active' ||
    (totalPages > 0 && importedPages === totalPages && uploadsSubmittedAt)
  ) {
    stage = 'done'
  } else if (digitizingCount >= 1 && importedPages !== totalPages) {
    stage = 'digitizing'
  } else if (uploadsSubmittedAt && digitizingCount === 0) {
    stage = 'received'
  }
  return {
    stage,
    totalPages,
    completedPages,
    importedPages,
    uploadsSubmittedAt,
  }
}

export function nextUploadsSubmittedAt(
  uploadsSubmitted: unknown,
  nowIso: string
): string | null | undefined {
  if (uploadsSubmitted === true) return nowIso
  if (uploadsSubmitted === false) return null
  return undefined
}

export function platPublishCompletion(
  sessionId: string,
  pages: Array<{ status: string }>
): { sessionId: string; importedPages: number } | null {
  const importedPages = pages.filter((page) => page.status === 'imported').length
  const remaining = pages.filter(
    (page) => page.status === 'uploaded' || page.status === 'in_review' || page.status === 'approved'
  ).length
  if (importedPages <= 0 || remaining > 0) return null
  return { sessionId, importedPages }
}

export function summarizePlatPortalPages(pages: Array<{ status: string }>): {
  uploaded: number
  in_review: number
  approved: number
  imported: number
  total: number
} {
  const counts = { uploaded: 0, in_review: 0, approved: 0, imported: 0, total: pages.length }
  for (const page of pages) {
    if (page.status === 'uploaded') counts.uploaded += 1
    else if (page.status === 'in_review') counts.in_review += 1
    else if (page.status === 'approved') counts.approved += 1
    else if (page.status === 'imported') counts.imported += 1
  }
  return counts
}
