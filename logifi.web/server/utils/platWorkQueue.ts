import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { Database } from '../../app/types/database'
import { platPublishCompletion } from './platPortal'
import { loadPlatMaxOpenJobs } from './platOpenJobs'

export type PlatWorkJobRow = {
  requestId: string
  userId: string
  uploadSessionId: string
  paidAt: string | null
  workStartedAt: string | null
  submittedPageCount: number | null
  uploadsSubmittedAt: string | null
  createdAt: string
}

type RequestRow = {
  id: string
  user_id: string
  upload_session_id: string | null
  paid_at: string | null
  work_started_at: string | null
  submitted_page_count: number | null
  created_at: string
  status: string
}

function jobDelivered(input: {
  uploadsSubmittedAt: string | null
  pages: Array<{ status: string }>
}): boolean {
  if (!input.uploadsSubmittedAt) return false
  const sessionId = 'job'
  return platPublishCompletion(sessionId, input.pages) != null
}

async function loadApprovedRequests(service: SupabaseClient<Database>): Promise<RequestRow[]> {
  const { data, error } = await service
    .from('plat_requests')
    .select(
      'id, user_id, upload_session_id, paid_at, work_started_at, submitted_page_count, created_at, status'
    )
    .eq('status', 'approved')
    .not('upload_session_id', 'is', null)

  if (error || !data?.length) return []
  return data as RequestRow[]
}

export async function loadPlatWorkJobs(
  service: SupabaseClient<Database>
): Promise<PlatWorkJobRow[]> {
  const requests = await loadApprovedRequests(service)
  if (!requests.length) return []

  const sessionIds = requests
    .map((row) => row.upload_session_id)
    .filter((id): id is string => typeof id === 'string')

  const [{ data: sessions }, { data: pages }] = await Promise.all([
    service.from('plat_upload_sessions').select('id, uploads_submitted_at, status').in('id', sessionIds),
    service.from('plat_pages').select('session_id, status').in('session_id', sessionIds),
  ])

  const sessionById = new Map((sessions ?? []).map((session) => [session.id, session]))
  const pagesBySession = new Map<string, Array<{ status: string }>>()
  for (const page of pages ?? []) {
    if (!page.session_id) continue
    const list = pagesBySession.get(page.session_id) ?? []
    list.push({ status: page.status })
    pagesBySession.set(page.session_id, list)
  }

  const jobs: PlatWorkJobRow[] = []
  for (const request of requests) {
    const sessionId = request.upload_session_id
    if (!sessionId) continue
    const session = sessionById.get(sessionId)
    if (!session || session.status === 'closed') continue
    const sessionPages = pagesBySession.get(sessionId) ?? []
    if (jobDelivered({ uploadsSubmittedAt: session.uploads_submitted_at, pages: sessionPages })) {
      continue
    }
    jobs.push({
      requestId: request.id,
      userId: request.user_id,
      uploadSessionId: sessionId,
      paidAt: request.paid_at,
      workStartedAt: request.work_started_at,
      submittedPageCount: request.submitted_page_count,
      uploadsSubmittedAt: session.uploads_submitted_at,
      createdAt: request.created_at,
    })
  }
  return jobs
}

/** Jobs Derek is actively working (counts toward cap). */
export async function loadPlatJobsInProgress(
  service: SupabaseClient<Database>
): Promise<PlatWorkJobRow[]> {
  const jobs = await loadPlatWorkJobs(service)
  return jobs.filter((job) => job.workStartedAt != null)
}

/** Paid, submitted, waiting for Derek to start (FIFO by paid_at). */
export async function loadPlatPaidWorkQueue(
  service: SupabaseClient<Database>
): Promise<PlatWorkJobRow[]> {
  const jobs = await loadPlatWorkJobs(service)
  return jobs
    .filter((job) => job.paidAt != null && job.workStartedAt == null && job.uploadsSubmittedAt != null)
    .sort((a, b) => {
      const t = new Date(a.paidAt!).getTime() - new Date(b.paidAt!).getTime()
      if (t !== 0) return t
      return a.requestId.localeCompare(b.requestId)
    })
}

export async function loadPlatSubmittedNotInvoiced(
  service: SupabaseClient<Database>
): Promise<
  Array<
    PlatWorkJobRow & {
      stripeInvoiceId: string | null
      invoiceSentAt: string | null
    }
  >
> {
  const { data: requests } = await service
    .from('plat_requests')
    .select(
      'id, user_id, upload_session_id, paid_at, work_started_at, submitted_page_count, created_at, stripe_invoice_id, invoice_sent_at'
    )
    .eq('status', 'approved')
    .not('upload_session_id', 'is', null)

  if (!requests?.length) return []

  const sessionIds = requests
    .map((row) => row.upload_session_id)
    .filter((id): id is string => typeof id === 'string')

  const { data: sessions } = await service
    .from('plat_upload_sessions')
    .select('id, uploads_submitted_at, status')
    .in('id', sessionIds)

  const sessionById = new Map((sessions ?? []).map((session) => [session.id, session]))
  const rows: Array<
    PlatWorkJobRow & { stripeInvoiceId: string | null; invoiceSentAt: string | null }
  > = []

  for (const request of requests) {
    const sessionId = request.upload_session_id
    if (!sessionId) continue
    const session = sessionById.get(sessionId)
    if (!session?.uploads_submitted_at || session.status === 'closed') continue
    if (request.paid_at) continue
    if (request.stripe_invoice_id) continue
    rows.push({
      requestId: request.id,
      userId: request.user_id,
      uploadSessionId: sessionId,
      paidAt: request.paid_at,
      workStartedAt: request.work_started_at,
      submittedPageCount: request.submitted_page_count,
      uploadsSubmittedAt: session.uploads_submitted_at,
      createdAt: request.created_at,
      stripeInvoiceId: request.stripe_invoice_id,
      invoiceSentAt: request.invoice_sent_at,
    })
  }
  return rows
}

export async function loadPlatUploadingJobs(
  service: SupabaseClient<Database>
): Promise<PlatWorkJobRow[]> {
  const jobs = await loadPlatWorkJobs(service)
  return jobs.filter((job) => !job.uploadsSubmittedAt)
}

export async function assertCanStartPlatWork(
  service: SupabaseClient<Database>
): Promise<void> {
  const [inProgress, maxOpen] = await Promise.all([
    loadPlatJobsInProgress(service),
    loadPlatMaxOpenJobs(service),
  ])
  if (inProgress.length >= maxOpen) {
    const { createError } = await import('h3')
    throw createError({
      statusCode: 409,
      statusMessage: `All ${maxOpen} Plat work slots are in use. Finish or close a job first.`,
    })
  }
}

export function platWorkQueuePosition(
  queue: PlatWorkJobRow[],
  requestId: string
): number | null {
  const index = queue.findIndex((job) => job.requestId === requestId)
  return index >= 0 ? index + 1 : null
}