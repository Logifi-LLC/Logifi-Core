import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { createPlatUploadSessionForUser } from './platUploadSessionCreate'
import { sendPlatRequestNotifyEmail } from './platRequestNotify'
import { platAdminJobUrl } from './platSiteOrigin'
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
  signup_notified_at?: string | null
  page_estimate_prompt_dismissed_at?: string | null
  submitted_page_count?: number | null
  stripe_invoice_id?: string | null
  stripe_invoice_status?: string | null
  stripe_hosted_invoice_url?: string | null
  invoice_amount_cents?: number | null
  invoice_memo?: string | null
  invoice_sent_at?: string | null
  paid_at?: string | null
  work_started_at?: string | null
  submit_notified_at?: string | null
  invoice_claimed_at?: string | null
  invoice_attempt?: number | null
  slot_notified_at?: string | null
}

export async function claimPlatSignupNotify(
  service: SupabaseClient<Database>,
  input: { requestId: string; userId: string }
): Promise<string | null> {
  const { data: prior } = await service
    .from('plat_requests')
    .select('id, signup_notified_at')
    .eq('user_id', input.userId)
    .not('signup_notified_at', 'is', null)
    .limit(1)
    .maybeSingle()

  if (prior?.signup_notified_at && prior.id !== input.requestId) {
    await service
      .from('plat_requests')
      .update({
        signup_notified_at: prior.signup_notified_at,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.requestId)
      .is('signup_notified_at', null)
    return null
  }

  const now = new Date().toISOString()
  const { data } = await service
    .from('plat_requests')
    .update({ signup_notified_at: now, updated_at: now })
    .eq('id', input.requestId)
    .is('signup_notified_at', null)
    .select('id')
    .maybeSingle()
  return data ? now : null
}

export async function releasePlatSignupNotify(
  service: SupabaseClient<Database>,
  requestId: string,
  claimedAt: string
): Promise<void> {
  await service
    .from('plat_requests')
    .update({ signup_notified_at: null, updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .eq('signup_notified_at', claimedAt)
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

type EnsureInput = {
  userId: string
  event: H3Event
  estimatedPages?: number | null
  notes?: string | null
  notify?: { name: string; email: string }
}

/**
 * Ensures the pilot has an approved Plat job with an upload session (self-serve).
 * Sends the ops sign-up email at most once per request row (signup_notified_at).
 */
export async function ensurePlatPilotJob(
  service: SupabaseClient<Database>,
  input: EnsureInput
): Promise<{ row: PlatRequestRow; created: boolean }> {
  const now = new Date().toISOString()

  const { data: openRow } = await service
    .from('plat_requests')
    .select('*')
    .eq('user_id', input.userId)
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const patch: Record<string, unknown> = { updated_at: now }
  if (input.estimatedPages != null) patch.estimated_pages = input.estimatedPages
  if (input.notes != null) patch.notes = input.notes

  if (openRow?.status === 'approved' && openRow.upload_session_id) {
    if (Object.keys(patch).length > 1) {
      const { data, error } = await service
        .from('plat_requests')
        .update(patch)
        .eq('id', openRow.id)
        .select('*')
        .single()
      if (error || !data) {
        throw createError({ statusCode: 500, statusMessage: 'Could not update Plat job' })
      }
      return { row: data as PlatRequestRow, created: false }
    }
    return { row: openRow as PlatRequestRow, created: false }
  }

  let sessionId = openRow?.upload_session_id ?? null
  if (!sessionId) {
    const session = await createPlatUploadSessionForUser({
      event: input.event,
      service,
      ownerId: input.userId,
      createdBy: input.userId,
    })
    sessionId = session.sessionId
  }

  let row: PlatRequestRow
  let created = false

  if (openRow) {
    const { data, error } = await service
      .from('plat_requests')
      .update({
        ...patch,
        status: 'approved',
        approved_at: openRow.approved_at ?? now,
        upload_session_id: sessionId,
      })
      .eq('id', openRow.id)
      .select('*')
      .single()
    if (error || !data) {
      throw createError({ statusCode: 500, statusMessage: 'Could not open Plat job' })
    }
    row = data as PlatRequestRow
  } else {
    const { data, error } = await service
      .from('plat_requests')
      .insert({
        user_id: input.userId,
        status: 'approved',
        approved_at: now,
        upload_session_id: sessionId,
        estimated_pages: input.estimatedPages ?? null,
        notes: input.notes ?? null,
      })
      .select('*')
      .single()
    if (error || !data) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      if (code === '23505') {
        const { data: raced } = await service
          .from('plat_requests')
          .select('*')
          .eq('user_id', input.userId)
          .in('status', ['pending', 'approved'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (raced) {
          return { row: raced as PlatRequestRow, created: false }
        }
      }
      throw createError({ statusCode: 500, statusMessage: 'Could not create Plat job' })
    }
    row = data as PlatRequestRow
    created = true
  }

  if (!row.signup_notified_at && input.notify) {
    const claimedAt = await claimPlatSignupNotify(service, { requestId: row.id, userId: input.userId })
    if (claimedAt) {
      const sent = await sendPlatRequestNotifyEmail({
        name: input.notify.name,
        email: input.notify.email,
        estimatedPages: row.estimated_pages,
        context: 'signup',
        adminJobUrl: platAdminJobUrl(input.event, row.id),
      })
      if (!sent) {
        await releasePlatSignupNotify(service, row.id, claimedAt)
      } else {
        row = { ...row, signup_notified_at: claimedAt }
      }
    }
  }

  return { row, created }
}

/** @deprecated Use ensurePlatPilotJob; kept for rate-limit tests and form intake without duplicate emails. */
export async function upsertPlatPendingRequest(
  service: SupabaseClient<Database>,
  input: {
    userId: string
    event: H3Event
    estimatedPages?: number | null
    notes?: string | null
    notify: { name: string; email: string; context: 'signup' | 'request' }
  }
): Promise<PlatRequestRow> {
  const { row } = await ensurePlatPilotJob(service, {
    userId: input.userId,
    event: input.event,
    estimatedPages: input.estimatedPages,
    notes: input.notes,
    notify: input.notify,
  })
  return row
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

  if (status === 'closed') {
    const { voidOpenPlatInvoice } = await import('./platStripeInvoice')
    await voidOpenPlatInvoice(service, requestId)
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

export async function ensurePlatRequestForSession(
  service: SupabaseClient<Database>,
  input: { userId: string; sessionId: string }
): Promise<void> {
  const { data: openRow } = await service
    .from('plat_requests')
    .select('id, upload_session_id, status')
    .eq('user_id', input.userId)
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const now = new Date().toISOString()
  if (openRow) {
    if (openRow.upload_session_id === input.sessionId && openRow.status === 'approved') return
    await service
      .from('plat_requests')
      .update({
        status: 'approved',
        upload_session_id: input.sessionId,
        approved_at: now,
        updated_at: now,
      })
      .eq('id', openRow.id)
    return
  }

  const { error } = await service.from('plat_requests').insert({
    user_id: input.userId,
    status: 'approved',
    approved_at: now,
    upload_session_id: input.sessionId,
  })
  if (error?.code === '23505') {
    const { data: raced } = await service
      .from('plat_requests')
      .select('id')
      .eq('user_id', input.userId)
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (raced?.id) {
      await service
        .from('plat_requests')
        .update({
          status: 'approved',
          upload_session_id: input.sessionId,
          approved_at: now,
          updated_at: now,
        })
        .eq('id', raced.id)
    }
    return
  }
  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not link Plat job' })
  }
}

export async function findPlatRequestForSession(
  service: SupabaseClient<Database>,
  sessionId: string
): Promise<PlatRequestRow | null> {
  const { data } = await service
    .from('plat_requests')
    .select('*')
    .eq('upload_session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return (data as PlatRequestRow) ?? null
}