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
  if (pageCount < 1) return

  const now = new Date().toISOString()
  const { data: claimed } = await service
    .from('plat_requests')
    .update({
      submitted_page_count: pageCount,
      submit_notified_at: now,
      updated_at: now,
    })
    .eq('id', request.id)
    .is('submit_notified_at', null)
    .select('id')
    .maybeSingle()

  if (!claimed) return

  const people = await loadPlatPeople(service, [input.userId])
  const person = people[input.userId]
  const name = person?.name?.trim() || person?.email || 'Pilot'
  const email = person?.email?.trim() ?? ''
  if (!email) return

  const sent = await sendPlatSubmittedNotifyEmail({
    pilotName: name,
    pilotEmail: email,
    pageCount,
    adminJobUrl: platAdminJobUrl(event, request.id),
  })
  if (!sent) {
    await service
      .from('plat_requests')
      .update({ submit_notified_at: null, updated_at: new Date().toISOString() })
      .eq('id', request.id)
      .eq('submit_notified_at', now)
  }
}
