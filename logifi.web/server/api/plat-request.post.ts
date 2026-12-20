import { createError, defineEventHandler, getRequestIP, readBody } from 'h3'
import { sendResendEmail } from '../utils/resendEmail'
import { platRequestRateLimitExceeded } from '../utils/platRequestRateLimit'
import { parsePlatEstimatedPages, platFieldString } from '../../shared/platRequestFields'
import { SUPPORT_EMAIL } from '../../shared/publicSeo'

interface PlatRequestBody {
  name?: string
  email?: string
  estimatedPages?: number | string
  website?: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function platNotifyTo(): string {
  const configured = process.env.PLAT_REQUEST_TO_EMAIL?.trim()
  return configured || SUPPORT_EMAIL
}

export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) as PlatRequestBody
  const website = platFieldString(body.website)
  if (website) {
    return { success: true }
  }

  const ip = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
  if (platRequestRateLimitExceeded(ip)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Try again later.' })
  }

  const name = platFieldString(body.name).slice(0, 120)
  const email = platFieldString(body.email).slice(0, 320)
  const estimatedPages = parsePlatEstimatedPages(body.estimatedPages)

  if (!name || !email || !EMAIL_RE.test(email) || estimatedPages == null) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  }

  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) {
    console.log('[plat-request] RESEND_API_KEY unset; cannot notify')
    throw createError({ statusCode: 503, statusMessage: 'Request could not be sent' })
  }

  const safeName = escapeHtml(name)
  const safeEmail = escapeHtml(email)
  const subject = `Plat request: ${name} (${estimatedPages} pages)`
  const text = [
    'New Plat intake request',
    '',
    `Name: ${name}`,
    `Email: ${email}`,
    `Estimated pages: ${estimatedPages}`,
    '',
    `Reply-To: ${email}`,
  ].join('\n')
  const html = [
    '<p><strong>New Plat intake request</strong></p>',
    '<ul>',
    `<li>Name: ${safeName}</li>`,
    `<li>Email: ${safeEmail}</li>`,
    `<li>Estimated pages: ${estimatedPages}</li>`,
    '</ul>',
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
    throw createError({ statusCode: 503, statusMessage: 'Request could not be sent' })
  }

  return { success: true }
})