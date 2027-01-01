import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { loadPlatMaxOpenJobs, loadPlatOpenJobs } from './platOpenJobs'
import { createPlatUploadSessionForUser } from './platUploadSessionCreate'
import { sendPlatRequestNotifyEmail } from './platRequestNotify'
import { sendPlatApprovedPilotEmail } from './platApprovedEmail'
import { loadPlatPeople } from './platPeople'

export type PlatRequestStatus = 'pending' | 'approved' | 'declined' | 'closed'

export type PlatRequestRow = {
  id: string
  user_id: string
  status: PlatRequestStatus
  estimated_pages: number | null
  notes: string | null
  upload_session_id: string | null
  created_at: string
  approved_at: string | null
}

export function sortPendingPlatRequestsOldestFirst<T extends { created_at: string; id: string }>(
  rows: T[]
): T[] {
  return [...rows].sort((a, b) => {
    const t = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    if (t !== 0) return t
    return a.id.localeCompare(b.id)
  })
}

export function platQueuePosition(
  pendingSorted: Array<{ id: string }>,
  requestId: string
): number | null {
  const index = pendingSorted.findIndex((row) => row.id === requestId)
  return index >= 0 ? index + 1 : null
}

export async function upsertPlatPendingRequest(
  service: SupabaseClient<Database>,
  input: {
    userId: string
    estimatedPages?: number | null
    notes?: string | null
    notify: { name: string; email: string; context: 'signup' | 'request' }
  }
): Promise<PlatRequestRow> {
  const { data: existing } = await service
    .from('plat_requests')
    .select('*')
    .eq('user_id', input.userId)
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (existing?.status === 'approved') {
    throw createError({
      statusCode: 409,
      statusMessage: 'Your Plat job is already open. Check Plat Portal.',
    })
  }

  const patch: {
    estimated_pages?: number | null
    notes?: string | null
    updated_at: string
  } = { updated_at: new Date().toISOString() }

  if (input.estimatedPages !== undefined) patch.estimated_pages = input.estimatedPages
  if (input.notes !== undefined) patch.notes = input.notes

  let row: PlatRequestRow
  if (existing?.status === 'pending') {
    const { data, error } = await service
      .from('plat_requests')
      .update(patch)
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error || !data) {
      throw createError({ statusCode: 500, statusMessage: 'Could not update Plat request' })
    }
    row = data as PlatRequestRow
  } else {
    const { data, error } = await service
      .from('plat_requests')
      .insert({
        user_id: input.userId,
        status: 'pending',
        estimated_pages: input.estimatedPages ?? null,
        notes: input.notes ?? null,
      })
      .select('*')
      .single()
    if (error || !data) {
      throw createError({ statusCode: 500, statusMessage: 'Could not create Plat request' })
    }
    row = data as PlatRequestRow
  }

  await sendPlatRequestNotifyEmail({
    name: input.notify.name,
    email: input.notify.email,
    estimatedPages: row.estimated_pages,
    context: input.notify.context,
  })

  return row
}

export async function approvePlatRequest(
  service: SupabaseClient<Database>,
  requestId: string,
  adminUserId: string,
  event: Parameters<typeof createPlatUploadSessionForUser>[0]['event']
): Promise<PlatRequestRow> {
  const open = await loadPlatOpenJobs(service)
  const maxOpen = await loadPlatMaxOpenJobs(service)
  if (open.length >= maxOpen) {
    throw createError({
      statusCode: 409,
      statusMessage: `All ${maxOpen} Plat job slots are in use. Close or publish a job first.`,
    })
  }

  const { data: request, error } = await service
    .from('plat_requests')
    .select('*')
    .eq('id', requestId)
    .eq('status', 'pending')
    .maybeSingle()

  if (error || !request) {
    throw createError({ statusCode: 404, statusMessage: 'Pending Plat request not found' })
  }

  const session = await createPlatUploadSessionForUser({
    event,
    service,
    ownerId: request.user_id,
    createdBy: adminUserId,
  })

  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await service
    .from('plat_requests')
    .update({
      status: 'approved',
      approved_at: now,
      upload_session_id: session.sessionId,
      updated_at: now,
    })
    .eq('id', requestId)
    .eq('status', 'pending')
    .select('*')
    .single()

  if (updateError || !updated) {
    throw createError({ statusCode: 500, statusMessage: 'Could not approve Plat request' })
  }

  try {
    const people = await loadPlatPeople(service, [request.user_id])
    const person = people[request.user_id]
    const to = person?.email?.trim() ?? ''
    if (to) {
      await sendPlatApprovedPilotEmail({
        to,
        name: person?.name ?? null,
      })
    }
  } catch (emailError) {
    console.error('[plat-requests] approve pilot email failed:', emailError)
  }

  return updated as PlatRequestRow
}

export async function setPlatRequestStatus(
  service: SupabaseClient<Database>,
  requestId: string,
  status: 'declined' | 'closed'
): Promise<void> {
  const { data: request } = await service
    .from('plat_requests')
    .select('id, status, upload_session_id')
    .eq('id', requestId)
    .maybeSingle()

  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'Plat request not found' })
  }

  if (request.status !== 'pending' && request.status !== 'approved') {
    throw createError({ statusCode: 409, statusMessage: 'Request is already finished' })
  }

  const now = new Date().toISOString()
  const { error } = await service
    .from('plat_requests')
    .update({ status, updated_at: now })
    .eq('id', requestId)

  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not update Plat request' })
  }

  if (status === 'closed' && request.upload_session_id) {
    await service
      .from('plat_upload_sessions')
      .update({ status: 'closed', closed_at: now })
      .eq('id', request.upload_session_id)
      .neq('status', 'closed')
  }
}