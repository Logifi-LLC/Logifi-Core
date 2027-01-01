import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { loadPlatMaxOpenJobs } from './platOpenJobs'
import { loadPlatJobsInProgress, loadPlatPaidWorkQueue } from './platWorkQueue'
import { loadPlatPeople } from './platPeople'
import { sendPlatSlotOpenedEmail } from './platSlotOpenedEmail'
import { platAdminJobUrlForId } from './platSiteOrigin'

/** After an in-progress job frees a slot, email Derek about the next paid job once. */
export async function notifyPlatSlotOpenedIfQueued(
  service: SupabaseClient<Database>,
  input?: { freedInProgressSlot?: boolean }
): Promise<void> {
  if (input && input.freedInProgressSlot === false) return

  const [inProgress, maxOpen, paidQueue] = await Promise.all([
    loadPlatJobsInProgress(service),
    loadPlatMaxOpenJobs(service),
    loadPlatPaidWorkQueue(service),
  ])
  if (inProgress.length >= maxOpen) return

  const next = paidQueue[0]
  if (!next) return

  const now = new Date().toISOString()
  const { data: claimed } = await service
    .from('plat_requests')
    .update({ slot_notified_at: now, updated_at: now })
    .eq('id', next.requestId)
    .is('slot_notified_at', null)
    .select('id')
    .maybeSingle()
  if (!claimed) return

  const people = await loadPlatPeople(service, [next.userId])
  const person = people[next.userId]
  const sent = await sendPlatSlotOpenedEmail({
    nextPilotName: person?.name ?? null,
    nextPilotEmail: person?.email ?? null,
    estimatedPages: next.submittedPageCount ?? null,
    adminJobUrl: platAdminJobUrlForId(next.requestId),
  })
  if (!sent) {
    await service
      .from('plat_requests')
      .update({ slot_notified_at: null, updated_at: new Date().toISOString() })
      .eq('id', next.requestId)
      .eq('slot_notified_at', now)
  }
}
