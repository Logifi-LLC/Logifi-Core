import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { loadPlatOpenJobs } from './platOpenJobs'
import { loadPlatPeople } from './platPeople'
import { sortPendingPlatRequestsOldestFirst } from './platRequests'
import { sendPlatSlotOpenedEmail } from './platSlotOpenedEmail'

/** After a job finishes, email Derek about the next pending pilot. No auto-approve. */
export async function notifyPlatSlotOpenedIfQueued(
  service: SupabaseClient<Database>
): Promise<void> {
  const open = await loadPlatOpenJobs(service)
  if (open.length > 0) return

  const { data: pending } = await service
    .from('plat_requests')
    .select('id, user_id, estimated_pages, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  const next = sortPendingPlatRequestsOldestFirst(pending ?? [])[0]
  if (!next) return

  const people = await loadPlatPeople(service, [next.user_id])
  const person = people[next.user_id]
  await sendPlatSlotOpenedEmail({
    nextPilotName: person?.name ?? null,
    nextPilotEmail: person?.email ?? null,
    estimatedPages: next.estimated_pages,
  })
}