import type { H3Event } from 'h3'
import { platNotifyTo } from './platRequestNotify'
import { sendResendEmail } from './resendEmail'

export async function sendPlatSubmittedNotifyEmail(input: {
  pilotName: string
  pilotEmail: string
  pageCount: number
  adminJobUrl: string
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) {
    console.log('[plat-submit] RESEND_API_KEY unset; cannot notify')
    return false
  }

  const subject = `${input.pilotName} submitted ${input.pageCount} pages`
  const text = [
    `${input.pilotName} finished uploading.`,
    '',
    `Pages submitted: ${input.pageCount}`,
    `Email: ${input.pilotEmail}`,
    '',
    `Admin job: ${input.adminJobUrl}`,
  ].join('\n')
  const html = [
    `<p><strong>${input.pilotName}</strong> finished uploading.</p>`,
    `<p>Pages submitted: ${input.pageCount}</p>`,
    `<p>Email: ${input.pilotEmail}</p>`,
    `<p><a href="${input.adminJobUrl}">Open Plat job in admin</a></p>`,
  ].join('')

  const sent = await sendResendEmail({
    apiKey,
    to: platNotifyTo(),
    subject,
    text,
    html,
    replyTo: input.pilotEmail,
  })
  if (!sent.ok) {
    console.error('[plat-submit] Resend returned', sent.status, sent.detail)
  }
  return sent.ok
}

export function platAdminJobUrl(event: H3Event, requestId: string): string {
  const host = event.node.req.headers.host ?? 'localhost:3000'
  const protocol = host.includes('localhost') ? 'http' : 'https'
  return `${protocol}://${host}/admin?platJob=${encodeURIComponent(requestId)}`
}