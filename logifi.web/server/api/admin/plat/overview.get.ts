import { createError, defineEventHandler } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { PLAT_PAGE_STATUSES } from '../../../utils/platWork'
import { buildPlatUploadUrl } from '../../../utils/platUpload'
import { buildPlatJobGroups, displayPlatName, platOpsSummary } from '../../../utils/platOverview'
import { loadPlatPeople } from '../../../utils/platPeople'
import { loadPlatMaxOpenJobs } from '../../../utils/platOpenJobs'
import {
  loadPlatJobsInProgress,
  loadPlatPaidWorkQueue,
  loadPlatSubmittedNotInvoiced,
  loadPlatUploadingJobs,
} from '../../../utils/platWorkQueue'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const [sessionsResult, staffResult] = await Promise.all([
    service
      .from('plat_upload_sessions')
      .select('id, user_id, created_by, status, max_photos, expires_at, created_at, closed_at, token, pilot_notes, uploads_submitted_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(50),
    service
      .from('user_profiles')
      .select('id, full_name, platform_role, created_at')
      .in('platform_role', ['plat_worker', 'admin']),
  ])

  if (sessionsResult.error || staffResult.error) {
    console.error(
      '[admin-plat] overview failed:',
      sessionsResult.error?.message || staffResult.error?.message
    )
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat overview' })
  }

  const sessions = sessionsResult.data ?? []
  const sessionIds = sessions.map((session) => session.id)
  const pagesResult = sessionIds.length
    ? await service
        .from('plat_pages')
        .select('id, user_id, session_id, assigned_worker_id, page_number, spread_number, page_side, status, created_at, worker_corrections')
        .in('session_id', sessionIds)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
    : { data: [], error: null }

  if (pagesResult.error) {
    console.error('[admin-plat] overview pages failed:', pagesResult.error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat overview' })
  }

  const countResults = await Promise.all(
    PLAT_PAGE_STATUSES.map((status) =>
      service.from('plat_pages').select('id', { count: 'exact', head: true }).eq('status', status)
    )
  )
  if (countResults.some((result) => result.error)) {
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat page counts' })
  }
  const counts: Record<string, number> = {}
  PLAT_PAGE_STATUSES.forEach((status, index) => {
    counts[status] = countResults[index]?.count ?? 0
  })

  const pages = pagesResult.data ?? []
  const documentsResult = sessionIds.length
    ? await service
        .from('plat_documents')
        .select('id, session_id, file_name, mime_type, size_bytes, pilot_note, created_at')
        .in('session_id', sessionIds)
        .order('created_at', { ascending: false })
    : { data: [], error: null }

  if (documentsResult.error) {
    console.error('[admin-plat] overview documents failed:', documentsResult.error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat documents' })
  }
  const documentsBySession = new Map<string, NonNullable<typeof documentsResult.data>>()
  for (const doc of documentsResult.data ?? []) {
    if (!doc.session_id) continue
    const list = documentsBySession.get(doc.session_id) ?? []
    list.push(doc)
    documentsBySession.set(doc.session_id, list)
  }
  const staffRows = staffResult.data ?? []
  const people = await loadPlatPeople(service, [
    ...sessions.map((session) => session.user_id),
    ...pages.map((page) => page.assigned_worker_id).filter((id): id is string => !!id),
    ...staffRows.map((row) => row.id),
  ])

  const { data: requestRows } = sessionIds.length
    ? await service
        .from('plat_requests')
        .select('id, upload_session_id, user_id')
        .in('upload_session_id', sessionIds)
        .order('created_at', { ascending: false })
    : { data: [] }
  const requestIdBySession = new Map<string, string>()
  for (const row of requestRows ?? []) {
    if (row.upload_session_id && !requestIdBySession.has(row.upload_session_id)) {
      requestIdBySession.set(row.upload_session_id, row.id)
    }
  }

  const jobs = buildPlatJobGroups({
    documentsBySession,
    sessions: sessions.map((session) => ({
      id: session.id,
      user_id: session.user_id,
      status: session.status,
      created_at: session.created_at,
      expires_at: session.expires_at,
      token: session.token,
      max_photos: session.max_photos,
      pilot_notes: session.pilot_notes,
      uploads_submitted_at: session.uploads_submitted_at,
    })),
    pages,
    people,
    mobileUrlForToken: (token) => buildPlatUploadUrl(event, token),
  })
  for (const job of jobs) {
    for (const session of job.sessions) {
      ;(session as { requestId?: string | null }).requestId = requestIdBySession.get(session.id) ?? null
    }
  }

  const [maxOpenJobs, inProgress, paidQueue, awaitingInvoice, uploading] = await Promise.all([
    loadPlatMaxOpenJobs(service),
    loadPlatJobsInProgress(service),
    loadPlatPaidWorkQueue(service),
    loadPlatSubmittedNotInvoiced(service),
    loadPlatUploadingJobs(service),
  ])

  const queueUserIds = [
    ...paidQueue.map((job) => job.userId),
    ...awaitingInvoice.map((job) => job.userId),
    ...uploading.map((job) => job.userId),
  ]
  const queuePeople = await loadPlatPeople(service, queueUserIds)

  const mapQueueRow = (job: (typeof paidQueue)[number]) => {
    const person = queuePeople[job.userId]
    return {
      requestId: job.requestId,
      userId: job.userId,
      pilotName: displayPlatName(person, 'Pilot'),
      pilotEmail: person?.email ?? null,
      submittedPageCount: job.submittedPageCount,
      uploadSessionId: job.uploadSessionId,
    }
  }

  return {
    ok: true as const,
    platCapacity: {
      inProgressCount: inProgress.length,
      maxOpenJobs,
      slotsAvailable: Math.max(0, maxOpenJobs - inProgress.length),
    },
    paidWorkQueue: paidQueue.map(mapQueueRow),
    submittedAwaitingInvoice: awaitingInvoice.map(mapQueueRow),
    uploadingJobs: uploading.map(mapQueueRow),
    sessions: sessions.map((session) => {
      const person = people[session.user_id]
      const jobSession = jobs
        .flatMap((job) => job.sessions)
        .find((item) => item.id === session.id)
      return {
        ...session,
        pilotName: displayPlatName(person, 'Pilot'),
        pilotEmail: person?.email ?? null,
        mobileUrl: session.status === 'active' ? buildPlatUploadUrl(event, session.token) : null,
        assignedWorkerId: jobSession?.assignedWorkerId ?? null,
        assignedWorkerName: jobSession?.assignedWorkerName ?? null,
        counts: jobSession?.counts ?? null,
        notesCount: jobSession?.notesCount ?? 0,
        pilotNotes: jobSession?.pilotNotes ?? session.pilot_notes ?? null,
        uploadsSubmittedAt: jobSession?.uploadsSubmittedAt ?? session.uploads_submitted_at ?? null,
        requestId: requestIdBySession.get(session.id) ?? null,
      }
    }),
    pageCounts: counts,
    recentPages: pages.slice(0, 100).map((page) => ({
      ...page,
      pilotName: displayPlatName(people[page.user_id], 'Pilot'),
      pilotEmail: people[page.user_id]?.email ?? null,
    })),
    staff: staffRows.map((row) => ({
      id: row.id,
      platform_role: row.platform_role,
      created_at: row.created_at,
      name: row.full_name ?? people[row.id]?.name ?? null,
      email: people[row.id]?.email ?? null,
    })),
    jobs,
    summary: platOpsSummary(jobs),
  }
})