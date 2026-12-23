import { platBillableSpreadCount } from '../../app/utils/platSpreadWorkflow'
import { PLAT_PAGE_STATUSES, type PlatPageStatus } from './platWork'

export type PlatPerson = {
  name: string | null
  email: string | null
}

export type PlatStatusCounts = Record<PlatPageStatus, number> & { total: number }

export type PlatOverviewSession = {
  id: string
  user_id: string
  status: string
  created_at: string
  expires_at: string
  token: string
  max_photos: number
  pilot_notes?: string | null
  uploads_submitted_at?: string | null
}

export type PlatOverviewPage = {
  id?: string
  user_id: string
  session_id: string | null
  assigned_worker_id: string | null
  page_number?: number | null
  spread_number?: number | null
  page_side?: string | null
  status: string
  worker_corrections?: unknown
}

export type PlatOverviewDocument = {
  id: string
  session_id: string | null
  file_name: string
  mime_type: string | null
  size_bytes: number
  pilot_note: string | null
  created_at: string
}

export type PlatJobPage = {
  id: string
  pageNumber: number | null
  spreadNumber: number | null
  pageSide: string | null
  status: string
}

export type PlatJobDocument = {
  id: string
  fileName: string
  mimeType: string | null
  sizeBytes: number
  pilotNote: string | null
  createdAt: string
}

export type PlatJobSession = {
  id: string
  status: string
  createdAt: string
  expiresAt: string
  token: string
  maxPhotos: number
  mobileUrl: string
  assignedWorkerId: string | null
  assignedWorkerName: string | null
  counts: PlatStatusCounts
  billableSpreads: number
  notesCount: number
  pilotNotes: string | null
  uploadsSubmittedAt: string | null
  pages: PlatJobPage[]
  documents: PlatJobDocument[]
}

export type PlatJobGroup = {
  userId: string
  pilotName: string
  pilotEmail: string | null
  sessions: PlatJobSession[]
}

export function blankPlatCounts(): PlatStatusCounts {
  const counts = { total: 0 } as PlatStatusCounts
  for (const status of PLAT_PAGE_STATUSES) counts[status] = 0
  return counts
}

export function platPageHasNotes(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) {
    return value.some((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return false
      const note = (row as { note?: unknown }).note
      return typeof note === 'string' && note.trim().length > 0
    })
  }
  const record = value as { pageNote?: unknown; page_note?: unknown; rows?: unknown }
  const pageNote = typeof record.pageNote === 'string' ? record.pageNote : typeof record.page_note === 'string' ? record.page_note : ''
  if (pageNote.trim()) return true
  return platPageHasNotes(record.rows)
}

export function displayPlatName(person: PlatPerson | undefined, fallback: string): string {
  const name = person?.name?.trim()
  if (name) return name
  const email = person?.email?.trim()
  if (email) return email
  return fallback
}

export function buildPlatJobGroups(input: {
  sessions: PlatOverviewSession[]
  pages: PlatOverviewPage[]
  documents?: PlatOverviewDocument[]
  people: Record<string, PlatPerson>
  mobileUrlForToken: (token: string) => string
}): PlatJobGroup[] {
  const groups = new Map<string, PlatJobGroup>()

  for (const session of input.sessions) {
    if (session.status !== 'active') continue
    const counts = blankPlatCounts()
    const workerVotes = new Map<string, number>()
    const sessionPages: PlatJobPage[] = []
    const sessionDocuments: PlatJobDocument[] = []
    const billingPages: Array<{
      id: string
      pageNumber: number | null
      spreadNumber: number | null
      pageSide: string | null
    }> = []
    let notesCount = 0
    for (const page of input.pages) {
      if (page.session_id !== session.id) continue
      const billingPage = {
        id: page.id ?? `${session.id}-${billingPages.length + 1}`,
        pageNumber: page.page_number ?? null,
        spreadNumber: page.spread_number ?? null,
        pageSide: page.page_side ?? null,
      }
      billingPages.push(billingPage)
      if (page.id) {
        sessionPages.push({
          ...billingPage,
          status: page.status,
        })
      }
      counts.total += 1
      if (platPageHasNotes(page.worker_corrections)) notesCount += 1
      if ((PLAT_PAGE_STATUSES as readonly string[]).includes(page.status)) {
        counts[page.status as PlatPageStatus] += 1
      }
      if (page.assigned_worker_id) {
        workerVotes.set(page.assigned_worker_id, (workerVotes.get(page.assigned_worker_id) ?? 0) + 1)
      }
    }
    for (const doc of input.documents ?? []) {
      if (doc.session_id !== session.id) continue
      sessionDocuments.push({
        id: doc.id,
        fileName: doc.file_name,
        mimeType: doc.mime_type,
        sizeBytes: doc.size_bytes,
        pilotNote: doc.pilot_note?.trim() ? doc.pilot_note.trim() : null,
        createdAt: doc.created_at,
      })
    }
    let assignedWorkerId: string | null = null
    let topVotes = 0
    for (const [workerId, votes] of workerVotes) {
      if (votes > topVotes) {
        assignedWorkerId = workerId
        topVotes = votes
      }
    }
    const person = input.people[session.user_id]
    const group = groups.get(session.user_id) ?? {
      userId: session.user_id,
      pilotName: displayPlatName(person, 'Pilot'),
      pilotEmail: person?.email ?? null,
      sessions: [],
    }
    group.sessions.push({
      id: session.id,
      status: session.status,
      createdAt: session.created_at,
      expiresAt: session.expires_at,
      token: session.token,
      maxPhotos: session.max_photos,
      mobileUrl: input.mobileUrlForToken(session.token),
      assignedWorkerId,
      assignedWorkerName: assignedWorkerId
        ? displayPlatName(input.people[assignedWorkerId], 'Worker')
        : null,
      counts,
      billableSpreads: platBillableSpreadCount(billingPages),
      notesCount,
      pilotNotes: session.pilot_notes?.trim() ? session.pilot_notes.trim() : null,
      uploadsSubmittedAt: session.uploads_submitted_at ?? null,
      pages: sessionPages,
      documents: sessionDocuments,
    })
    groups.set(session.user_id, group)
  }

  return [...groups.values()]
}

export function platOpsSummary(jobs: PlatJobGroup[]): {
  activeJobs: number
  pagesWaiting: number
  approvedReady: number
} {
  let activeJobs = 0
  let pagesWaiting = 0
  let approvedReady = 0
  for (const job of jobs) {
    activeJobs += job.sessions.length
    for (const session of job.sessions) {
      pagesWaiting += session.counts.uploaded + session.counts.extracted + session.counts.in_review
      approvedReady += session.counts.approved
    }
  }
  return { activeJobs, pagesWaiting, approvedReady }
}
