import { sendResendEmail } from './resendEmail'
import { platNotifyTo } from './platRequestNotify'

export async function sendPlatSlotOpenedEmail(input: {
  nextPilotName: string | null
  nextPilotEmail: string | null
  estimatedPages: number | null
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return false

  const who =
    input.nextPilotName?.trim() ||
    input.nextPilotEmail?.trim() ||
    'Next pilot in the Plat queue'
  const pages =
    input.estimatedPages == null ? 'pages not set' : `${input.estimatedPages} estimated pages`
  const subject = 'Plat job slot opened'
  const text = [
    'A Plat job slot opened.',
    '',
    `Next in line: ${who}`,
    pages,
    '',
    'Approve from the Admin Plat page when you are ready.',
  ].join('\n')
  const html = [
    '<p>A Plat job slot opened.</p>',
    '<ul>',
    `<li>Next in line: ${who}</li>`,
    `<li>${pages}</li>`,
    '</ul>',
    '<p>Approve from the Admin Plat page when you are ready.</p>',
  ].join('')

  const sent = await sendResendEmail({
    apiKey,
    to: platNotifyTo(),
    subject,
    text,
    html,
  })
  return sent.ok
}