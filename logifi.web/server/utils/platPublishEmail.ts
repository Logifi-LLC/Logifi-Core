import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { DEFAULT_FROM_EMAIL, sendResendEmail, type ResendAttachment } from './resendEmail'

export const PLAT_PUBLISH_EMAIL_SUBJECT = 'Your Logifi logbook is ready'
export const PLAT_DELIVERY_PACKET_URL = 'https://www.logifi.io/plat/plat-handoff-packet.pdf'
const DASHBOARD_URL = 'https://www.logifi.io/dashboard'
const PACKET_FILENAME = 'Logifi-Plat-Delivery-Packet.pdf'
const PACKET_BULLETS = [
  'Your first 5 minutes in your new digital logbook',
  'Exporting your structured data whenever you want it',
  'Connecting your logbook to AI',
  'Logifi Prompts you can copy and paste',
]

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export function buildPlatPublishEmail(input: {
  name: string | null
  importedEntries: number
  importedPages: number
}): { subject: string; text: string; html: string } {
  const greeting = input.name?.trim() ? `Hi ${input.name.trim()},` : 'Hi,'
  const flights = countLabel(input.importedEntries, 'flight', 'flights')
  const pages = countLabel(input.importedPages, 'page', 'pages')
  const verb = input.importedEntries === 1 ? 'is' : 'are'
  const summary = `Your paper logbook is digitized. ${flights} from ${pages} ${verb} now in your Logifi logbook, and every page was checked against your written page totals.`
  const closing = "Once you've had a chance to look through your logbook, just reply here or reach out at info@logifi.io. I'll do a quick check in to make sure everything looks right and hear what we can make better."
  const text = [
    greeting,
    '',
    summary,
    '',
    `Open your logbook: ${DASHBOARD_URL}`,
    '',
    'Plat Delivery Packet',
    ...PACKET_BULLETS.map((line) => `- ${line}`),
    '',
    `Download Plat Delivery Packet (PDF): ${PLAT_DELIVERY_PACKET_URL}`,
    '',
    closing,
    '',
    'Thanks for trusting me with your logbook.',
    '',
    'Derek',
    'Logifi',
  ].join('\n')

  const bulletHtml = PACKET_BULLETS.map(
    (line) => `<li style="margin:0 0 6px;">${line}</li>`
  ).join('')
  const html = [
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f5;margin:0;padding:0;">',
    '<tr><td align="center" style="padding:24px 12px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d5dbe3;">',
    '<tr><td style="background:#0a0e1a;padding:20px 24px;">',
    '<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.3;font-weight:700;color:#f4f7fb;">Logifi</p>',
    '<p style="margin:4px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.4;color:#c5ced9;">Plat</p>',
    '</td></tr>',
    '<tr><td style="padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0a0e1a;">',
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>`,
    `<p style="margin:0 0 20px;">${summary}</p>`,
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr>',
    `<td style="background:#0a0e1a;border-radius:4px;"><a href="${DASHBOARD_URL}" style="display:inline-block;padding:12px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.2;font-weight:700;color:#ffffff;text-decoration:none;">Open your logbook</a></td>`,
    '</tr></table>',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;background:#f4f7fb;border:1px solid #d5dbe3;">',
    '<tr><td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;color:#0a0e1a;">',
    '<p style="margin:0 0 10px;font-size:15px;line-height:1.4;font-weight:700;">Plat Delivery Packet</p>',
    `<ul style="margin:0 0 16px;padding:0 0 0 18px;font-size:14px;line-height:1.5;">${bulletHtml}</ul>`,
    `<a href="${PLAT_DELIVERY_PACKET_URL}" style="display:inline-block;padding:10px 14px;background:#0a0e1a;border-radius:4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.2;font-weight:700;color:#ffffff;text-decoration:none;">Download Plat Delivery Packet (PDF)</a>`,
    '</td></tr></table>',
    `<p style="margin:20px 0 0;">${closing}</p>`,
    '<p style="margin:16px 0 0;">Thanks for trusting me with your logbook.</p>',
    '<p style="margin:16px 0 0;">Derek<br>Logifi</p>',
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('')

  return { subject: PLAT_PUBLISH_EMAIL_SUBJECT, text, html }
}

async function loadPlatPacketAttachment(): Promise<ResendAttachment> {
  const candidates = [
    resolve(process.cwd(), 'public/plat/plat-handoff-packet.pdf'),
    resolve(process.cwd(), '.output/public/plat/plat-handoff-packet.pdf'),
    resolve(process.cwd(), 'logifi.web/public/plat/plat-handoff-packet.pdf'),
  ]
  for (const filePath of candidates) {
    try {
      const bytes = await readFile(filePath)
      if (bytes.length > 0) {
        return { filename: PACKET_FILENAME, content: bytes.toString('base64') }
      }
    } catch {
      continue
    }
  }
  return { filename: PACKET_FILENAME, path: PLAT_DELIVERY_PACKET_URL }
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
    const attachment = await loadPlatPacketAttachment()
    const sent = await sendResendEmail({
      apiKey,
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      replyTo: DEFAULT_FROM_EMAIL,
      attachments: [attachment],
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
