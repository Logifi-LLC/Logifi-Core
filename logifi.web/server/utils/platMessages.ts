import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { platNotifyTo } from './platRequestNotify'
import { loadPlatPeople } from './platPeople'
import { sendResendEmail } from './resendEmail'

const MESSAGE_MAX = 4000
const RATE_WINDOW_MS = 60_000
const RATE_MAX = 10
const rateByUser = new Map<string, { count: number; windowStart: number }>()

export function platMessageRateLimitExceeded(userId: string): boolean {
  const now = Date.now()
  const entry = rateByUser.get(userId)
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    rateByUser.set(userId, { count: 1, windowStart: now })
    return false
  }
  entry.count += 1
  return entry.count > RATE_MAX
}

export function sanitizePlatMessageBody(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().replace(/\s+/g, ' ')
  if (!trimmed || trimmed.length > MESSAGE_MAX) return null
  return trimmed
}

export async function insertPlatMessage(
  service: SupabaseClient<Database>,
  input: { requestId: string; authorUserId: string; body: string; isAdmin: boolean }
): Promise<{ id: string; created_at: string }> {
  const { data: request } = await service
    .from('plat_requests')
    .select('id, user_id')
    .eq('id', input.requestId)
    .maybeSingle()

  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }
  if (!input.isAdmin && request.user_id !== input.authorUserId) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const { data, error } = await service
    .from('plat_messages')
    .insert({
      plat_request_id: input.requestId,
      author_user_id: input.authorUserId,
      body: input.body,
    })
    .select('id, created_at')
    .single()

  if (error || !data) {
    throw createError({ statusCode: 500, statusMessage: 'Could not save message' })
  }
  return data
}

export async function notifyPlatMessageEmail(
  service: SupabaseClient<Database>,
  input: {
    requestId: string
    fromUserId: string
    body: string
    isAdminAuthor: boolean
  }
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return

  const { data: request } = await service
    .from('plat_requests')
    .select('user_id')
    .eq('id', input.requestId)
    .maybeSingle()
  if (!request) return

  const people = await loadPlatPeople(service, [request.user_id, input.fromUserId])
  const pilot = people[request.user_id]
  const author = people[input.fromUserId]

  if (input.isAdminAuthor) {
    const to = pilot?.email?.trim()
    if (!to) return
    await sendResendEmail({
      apiKey,
      to,
      subject: 'Message about your Plat job',
      text: `${author?.name ?? 'Logifi'} wrote:\n\n${input.body}`,
      html: `<p><strong>${author?.name ?? 'Logifi'}</strong> wrote:</p><p>${input.body}</p>`,
    })
    return
  }

  const to = platNotifyTo()
  const pilotName = author?.name ?? pilot?.name ?? 'Pilot'
  const pilotEmail = author?.email ?? ''
  await sendResendEmail({
    apiKey,
    to,
    subject: `Plat message from ${pilotName}`,
    text: [`${pilotName} (${pilotEmail}) wrote:`, '', input.body].join('\n'),
    html: `<p><strong>${pilotName}</strong> wrote:</p><p>${input.body}</p>`,
    replyTo: pilotEmail || undefined,
  })
}