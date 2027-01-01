import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { platPublishCompletion } from './platPortal'
import { loadPlatJobsInProgress, type PlatWorkJobRow } from './platWorkQueue'

export type PlatOpenJobRow = {
  requestId: string
  userId: string
  uploadSessionId: string
  sessionStatus: string
}

/** @deprecated Prefer loadPlatJobsInProgress for work-capacity. Kept for publish-close slot checks. */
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

function toOpenRow(job: PlatWorkJobRow): PlatOpenJobRow {
  return {
    requestId: job.requestId,
    userId: job.userId,
    uploadSessionId: job.uploadSessionId,
    sessionStatus: 'active',
  }
}

/** Active digitization work (counts toward max_open_jobs). */
export async function loadPlatOpenJobs(
  service: SupabaseClient<Database>
): Promise<PlatOpenJobRow[]> {
  const jobs = await loadPlatJobsInProgress(service)
  return jobs.map(toOpenRow)
}

export async function loadPlatMaxOpenJobs(service: SupabaseClient<Database>): Promise<number> {
  const { data } = await service.from('plat_settings').select('max_open_jobs').eq('id', 1).maybeSingle()
  const value = data?.max_open_jobs
  return typeof value === 'number' && value > 0 ? value : 3
}