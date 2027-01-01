import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { findPlatRequestForSession } from './platRequests'
import { loadPlatPeople } from './platPeople'
import { platAdminJobUrl, sendPlatSubmittedNotifyEmail } from './platSubmittedEmail'

export async function handlePlatUploadsSubmitted(
  service: SupabaseClient<Database>,
  event: H3Event,
  input: {
    sessionId: string
    userId: string
    previousSubmittedAt: string | null
    nextSubmittedAt: string | null
  }
): Promise<void> {
  if (!input.nextSubmittedAt || input.previousSubmittedAt) return

  const request = await findPlatRequestForSession(service, input.sessionId)
  if (!request || request.status !== 'approved') return

  const { count } = await service
    .from('plat_pages')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', input.sessionId)

  const pageCount = typeof count === 'number' && count > 0 ? count : 0
  const now = new Date().toISOString()

  await service
    .from('plat_requests')
    .update({
      submitted_page_count: pageCount > 0 ? pageCount : null,
      updated_at: now,
    })
    .eq('id', request.id)

  const people = await loadPlatPeople(service, [input.userId])
  const person = people[input.userId]
  const name = person?.name?.trim() || person?.email || 'Pilot'
  const email = person?.email?.trim() ?? ''
  if (!email) return

  await sendPlatSubmittedNotifyEmail({
    pilotName: name,
    pilotEmail: email,
    pageCount: pageCount > 0 ? pageCount : 0,
    adminJobUrl: platAdminJobUrl(event, request.id),
  })
}