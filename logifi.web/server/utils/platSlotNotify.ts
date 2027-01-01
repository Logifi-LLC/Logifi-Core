import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { loadPlatMaxOpenJobs } from './platOpenJobs'
import { loadPlatJobsInProgress, loadPlatPaidWorkQueue } from './platWorkQueue'
import { loadPlatPeople } from './platPeople'
import { sendPlatSlotOpenedEmail } from './platSlotOpenedEmail'

/** After a work slot opens, email Derek about the next paid job in queue. No auto-start. */
export async function notifyPlatSlotOpenedIfQueued(
  service: SupabaseClient<Database>
): Promise<void> {
  const [inProgress, maxOpen, paidQueue] = await Promise.all([
    loadPlatJobsInProgress(service),
    loadPlatMaxOpenJobs(service),
    loadPlatPaidWorkQueue(service),
  ])
  if (inProgress.length >= maxOpen) return

  const next = paidQueue[0]
  if (!next) return

  const people = await loadPlatPeople(service, [next.userId])
  const person = people[next.userId]
  await sendPlatSlotOpenedEmail({
    nextPilotName: person?.name ?? null,
    nextPilotEmail: person?.email ?? null,
    estimatedPages: next.submittedPageCount ?? null,
  })
}