import { sendResendEmail } from './resendEmail'
import { SUPPORT_EMAIL } from '../../shared/publicSeo'

export function platNotifyTo(): string {
  const configured = process.env.PLAT_REQUEST_TO_EMAIL?.trim()
  return configured || SUPPORT_EMAIL
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function sendPlatRequestNotifyEmail(input: {
  name: string
  email: string
  estimatedPages: number | null
  context: 'signup' | 'request'
  adminJobUrl?: string | null
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) {
    console.log('[plat-request] RESEND_API_KEY unset; cannot notify')
    return false
  }

  const { name, email, estimatedPages, context } = input
  const safeName = escapeHtml(name)
  const safeEmail = escapeHtml(email)
  const pagesLabel = estimatedPages == null ? 'not set yet' : String(estimatedPages)
  const subject =
    context === 'signup'
      ? `Plat sign-up: ${name}`
      : `Plat request: ${name} (${pagesLabel} pages)`
  const adminLink = input.adminJobUrl?.trim()
  const textAdmin = adminLink ? ['', `Open in Plat admin: ${adminLink}`] : []
  const text = [
    context === 'signup' ? 'New Plat account sign-up' : 'New Plat intake request',
    '',
    `Name: ${name}`,
    `Email: ${email}`,
    `Estimated pages: ${pagesLabel}`,
    '',
    `Reply-To: ${email}`,
    ...textAdmin,
  ].join('\n')
  const html = [
    `<p><strong>${context === 'signup' ? 'New Plat account sign-up' : 'New Plat intake request'}</strong></p>`,
    '<ul>',
    `<li>Name: ${safeName}</li>`,
    `<li>Email: ${safeEmail}</li>`,
    `<li>Estimated pages: ${pagesLabel}</li>`,
    '</ul>',
    ...(adminLink
      ? [`<p><a href="${escapeHtml(adminLink)}">Open in Plat admin</a></p>`]
      : []),
  ].join('')

  const sent = await sendResendEmail({
    apiKey,
    to: platNotifyTo(),
    subject,
    text,
    html,
    replyTo: email,
  })
  if (!sent.ok) {
    console.error('[plat-request] Resend returned', sent.status, sent.detail)
  }
  return sent.ok
}