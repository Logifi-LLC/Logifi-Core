import { DEFAULT_FROM_EMAIL, sendResendEmail } from './resendEmail'

export const PLAT_PUBLISH_EMAIL_SUBJECT = 'Your Plat logbook is ready in Logifi'
const DASHBOARD_URL = 'https://www.logifi.io/dashboard'

export function buildPlatPublishEmail(input: {
  name: string | null
  importedEntries: number
  importedPages: number
}): { subject: string; text: string; html: string } {
  const greeting = input.name?.trim() ? `Hi ${input.name.trim()},` : 'Hi,'
  const flights = `${input.importedEntries} flight${input.importedEntries === 1 ? '' : 's'}`
  const pages = `${input.importedPages} page${input.importedPages === 1 ? '' : 's'}`
  const text = [
    greeting,
    '',
    `Your Plat digitization is complete. ${flights} added from ${pages}.`,
    '',
    `Open your logbook: ${DASHBOARD_URL}`,
    '',
    'Logifi',
  ].join('\n')
  const html = [
    `<p>${greeting}</p>`,
    `<p>Your Plat digitization is complete. ${flights} added from ${pages}.</p>`,
    `<p><a href="${DASHBOARD_URL}">${DASHBOARD_URL}</a></p>`,
    '<p>Logifi</p>',
  ].join('')
  return { subject: PLAT_PUBLISH_EMAIL_SUBJECT, text, html }
}

export async function sendPlatPublishEmail(input: {
  to: string
  name: string | null
  importedEntries: number
  importedPages: number
}): Promise<boolean> {
  try {
    const apiKey = process.env.RESEND_API_KEY?.trim()
    const to = input.to.trim()
    if (!apiKey) {
      console.log('[plat-publish] RESEND_API_KEY unset; skipping completion email')
      return false
    }
    if (!to) {
      console.error('[plat-publish] missing recipient email')
      return false
    }
    const mail = buildPlatPublishEmail(input)
    const sent = await sendResendEmail({
      apiKey,
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      replyTo: DEFAULT_FROM_EMAIL,
    })
    if (!sent.ok) {
      console.error('[plat-publish] Resend returned', sent.status, sent.detail)
      return false
    }
    return true
  } catch (error) {
    console.error('[plat-publish] completion email failed:', error)
    return false
  }
}
