import { sendResendEmail } from './resendEmail'

const SITE_ORIGIN = process.env.NUXT_PUBLIC_SITE_URL?.trim() || 'https://logifi.io'

export async function sendPlatApprovedPilotEmail(input: {
  to: string
  name: string | null
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return false

  const greeting = input.name?.trim() ? `Hi ${input.name.trim()},` : 'Hi,'
  const portalUrl = `${SITE_ORIGIN.replace(/\/$/, '')}/plat-portal`
  const subject = 'Your Plat Portal is open'
  const text = [
    greeting,
    '',
    'Your Plat spot is open. Upload logbook photos and any notes in Plat Portal when you are ready.',
    '',
    portalUrl,
    '',
    'Reply to this email if you have questions.',
  ].join('\n')
  const html = [
    `<p>${greeting}</p>`,
    '<p>Your Plat spot is open. Upload logbook photos and any notes in Plat Portal when you are ready.</p>',
    `<p><a href="${portalUrl}">Open Plat Portal</a></p>`,
  ].join('')

  const sent = await sendResendEmail({
    apiKey,
    to: input.to,
    subject,
    text,
    html,
  })
  return sent.ok
}