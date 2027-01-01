import { sendResendEmail } from './resendEmail'
import { platNotifyTo } from './platRequestNotify'
import { escapePlatHtml } from './platEmailHtml'

export async function sendPlatSlotOpenedEmail(input: {
  nextPilotName: string | null
  nextPilotEmail: string | null
  estimatedPages: number | null
  adminJobUrl?: string | null
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return false

  const who =
    input.nextPilotName?.trim() ||
    input.nextPilotEmail?.trim() ||
    'Next pilot in the Plat queue'
  const pages =
    input.estimatedPages == null ? 'pages not set' : `${input.estimatedPages} submitted pages`
  const subject = 'Plat job slot opened'
  const text = [
    'A Plat job slot opened.',
    '',
    `Next in line: ${who}`,
    pages,
    '',
    'Start work from the Admin Plat page when you are ready.',
    ...(input.adminJobUrl ? ['', `Open job: ${input.adminJobUrl}`] : []),
  ].join('\n')
  const html = [
    '<p>A Plat job slot opened.</p>',
    '<ul>',
    `<li>Next in line: ${escapePlatHtml(who)}</li>`,
    `<li>${escapePlatHtml(pages)}</li>`,
    '</ul>',
    '<p>Start work from the Admin Plat page when you are ready.</p>',
    ...(input.adminJobUrl
      ? [`<p><a href="${escapePlatHtml(input.adminJobUrl)}">Open in Plat admin</a></p>`]
      : []),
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
