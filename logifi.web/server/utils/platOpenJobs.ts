import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { platPublishCompletion } from './platPortal'

export type PlatOpenJobRow = {
  requestId: string
  userId: string
  uploadSessionId: string
  sessionStatus: string
}

/**
 * An open Plat job is an approved request with an upload session that is not
 * closed and not fully published (all pages imported after submit).
 * Uses plat_upload_sessions.status and plat_pages.status via platPublishCompletion.
 */
export function isPlatUploadSessionJobOpen(input: {
  sessionStatus: string
  pages: Array<{ status: string }>
  uploadsSubmittedAt: string | null
}): boolean {
  if (input.sessionStatus === 'closed') return false
  if (input.sessionStatus !== 'active' && input.sessionStatus !== 'expired') return false
  if (input.pages.length === 0) return true
  const completion = platPublishCompletion('id', input.pages)
  if (completion && input.uploadsSubmittedAt) return false
  return true
}

export async function loadPlatOpenJobs(
  service: SupabaseClient<Database>
): Promise<PlatOpenJobRow[]> {
  const { data: requests, error } = await service
    .from('plat_requests')
    .select('id, user_id, upload_session_id')
    .eq('status', 'approved')
    .not('upload_session_id', 'is', null)

  if (error || !requests?.length) return []

  const sessionIds = requests
    .map((row) => row.upload_session_id)
    .filter((id): id is string => typeof id === 'string')

  const { data: sessions } = await service
    .from('plat_upload_sessions')
    .select('id, status, uploads_submitted_at')
    .in('id', sessionIds)

  const sessionById = new Map((sessions ?? []).map((session) => [session.id, session]))

  const { data: pages } = await service
    .from('plat_pages')
    .select('session_id, status')
    .in('session_id', sessionIds)

  const pagesBySession = new Map<string, Array<{ status: string }>>()
  for (const page of pages ?? []) {
    if (!page.session_id) continue
    const list = pagesBySession.get(page.session_id) ?? []
    list.push({ status: page.status })
    pagesBySession.set(page.session_id, list)
  }

  const open: PlatOpenJobRow[] = []
  for (const request of requests) {
    const sessionId = request.upload_session_id
    if (!sessionId) continue
    const session = sessionById.get(sessionId)
    if (!session) continue
    const sessionPages = pagesBySession.get(sessionId) ?? []
    if (
      isPlatUploadSessionJobOpen({
        sessionStatus: session.status,
        pages: sessionPages,
        uploadsSubmittedAt: session.uploads_submitted_at,
      })
    ) {
      open.push({
        requestId: request.id,
        userId: request.user_id,
        uploadSessionId: sessionId,
        sessionStatus: session.status,
      })
    }
  }
  return open
}

export async function loadPlatMaxOpenJobs(service: SupabaseClient<Database>): Promise<number> {
  const { data } = await service.from('plat_settings').select('max_open_jobs').eq('id', 1).maybeSingle()
  const value = data?.max_open_jobs
  return typeof value === 'number' && value > 0 ? value : 3
}