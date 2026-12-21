export const PILOT_NOTES_MAX = 4000
export const PILOT_NOTE_MAX = 1000

export type PlatPortalSessionRow = {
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

export function pickPlatPortalSession<T extends PlatPortalSessionRow & { created_at: string }>(
  sessions: T[],
  now = Date.now()
): T | null {
  if (sessions.length === 0) return null
  const sorted = [...sessions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  return (
    sorted.find(
      (session) => session.status === 'active' && new Date(session.expires_at).getTime() > now
    ) ?? sorted[0] ?? null
  )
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
