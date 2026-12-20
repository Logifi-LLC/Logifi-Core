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
}

export type PlatOverviewPage = {
  user_id: string
  session_id: string | null
  assigned_worker_id: string | null
  status: string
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
  people: Record<string, PlatPerson>
  mobileUrlForToken: (token: string) => string
}): PlatJobGroup[] {
  const groups = new Map<string, PlatJobGroup>()

  for (const session of input.sessions) {
    if (session.status !== 'active') continue
    const counts = blankPlatCounts()
    const workerVotes = new Map<string, number>()
    for (const page of input.pages) {
      if (page.session_id !== session.id) continue
      counts.total += 1
      if ((PLAT_PAGE_STATUSES as readonly string[]).includes(page.status)) {
        counts[page.status as PlatPageStatus] += 1
      }
      if (page.assigned_worker_id) {
        workerVotes.set(page.assigned_worker_id, (workerVotes.get(page.assigned_worker_id) ?? 0) + 1)
      }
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
