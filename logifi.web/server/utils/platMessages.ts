import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { platNotifyTo } from './platRequestNotify'
import { loadPlatPeople } from './platPeople'
import { sendResendEmail } from './resendEmail'
import { platPortalPublicUrl } from './platSiteOrigin'
import { escapePlatHtml, platHtmlWithBreaks } from './platEmailHtml'
import { isUuid } from './platUpload'

const MESSAGE_MAX = 4000
const RATE_WINDOW_MS = 60_000
const RATE_MAX = 10

export function sanitizePlatMessageBody(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/\r\n/g, '\n').trim()
  if (!trimmed || trimmed.length > MESSAGE_MAX) return null
  return trimmed
}

export function platMessageEmailHtml(authorName: string, body: string): string {
  return `<p><strong>${escapePlatHtml(authorName)}</strong> wrote:</p><p>${platHtmlWithBreaks(body)}</p>`
}

export async function platMessageRateLimitExceeded(
  service: SupabaseClient<Database>,
  userId: string
): Promise<boolean> {
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString()
  const { count, error } = await service
    .from('plat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('author_user_id', userId)
    .gte('created_at', since)

  if (error) {
    console.error('[plat-messages] rate limit lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not check message limit' })
  }
  return (count ?? 0) >= RATE_MAX
}

export async function loadPlatMessageRequest(
  service: SupabaseClient<Database>,
  requestId: string
): Promise<{ id: string; user_id: string }> {
  if (!isUuid(requestId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid requestId' })
  }
  const { data: request, error } = await service
    .from('plat_requests')
    .select('id, user_id')
    .eq('id', requestId)
    .maybeSingle()
  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat job' })
  }
  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }
  return request
}

export function assertPlatMessageAccess(
  request: { user_id: string },
  input: { userId: string; isAdmin: boolean }
): void {
  if (!input.isAdmin && request.user_id !== input.userId) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }
}

export async function insertPlatMessage(
  service: SupabaseClient<Database>,
  input: { requestId: string; authorUserId: string; body: string; isAdmin: boolean }
): Promise<{ id: string; created_at: string }> {
  const request = await loadPlatMessageRequest(service, input.requestId)
  assertPlatMessageAccess(request, { userId: input.authorUserId, isAdmin: input.isAdmin })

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
    const authorName = author?.name ?? 'Logifi'
    const portalUrl = platPortalPublicUrl()
    await sendResendEmail({
      apiKey,
      to,
      subject: 'Message about your Plat job',
      text: `${authorName} wrote:\n\n${input.body}\n\nOpen Plat Portal: ${portalUrl}`,
      html: [
        platMessageEmailHtml(authorName, input.body),
        `<p><a href="${escapePlatHtml(portalUrl)}">Open Plat Portal</a></p>`,
      ].join(''),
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
    html: platMessageEmailHtml(pilotName, input.body),
    replyTo: pilotEmail || undefined,
  })
}
