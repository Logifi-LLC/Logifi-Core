const RESEND_EMAILS_URL = 'https://api.resend.com/emails'
const DEFAULT_FROM_EMAIL = 'info@logifi.io'

export function resendFromHeader(envFrom?: string | null): string {
  const configured = envFrom?.trim()
  const address = configured || DEFAULT_FROM_EMAIL
  if (address.includes('<') && address.includes('>')) return address
  return `Logifi <${address}>`
}

export type ResendAttachment = {
  filename: string
  path?: string
  content?: string
}

async function postResendEmail(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; detail: string }> {
  const res = await fetch(RESEND_EMAILS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const detail = await res.text().catch(() => '')
  return { ok: res.ok, status: res.status, detail: detail.slice(0, 300) }
}

export async function sendResendEmail(args: {
  apiKey: string
  to: string
  subject: string
  text: string
  html?: string
  from?: string
  replyTo?: string
  attachments?: ResendAttachment[]
}): Promise<{ ok: boolean; status: number; detail: string }> {
  const payload: Record<string, unknown> = {
    from: args.from || resendFromHeader(process.env.LOGBOOK_TRANSFER_FROM_EMAIL),
    to: [args.to],
    subject: args.subject,
    text: args.text,
    html: args.html || undefined,
  }
  if (args.replyTo?.trim()) {
    payload.reply_to = args.replyTo.trim()
  }
  if (args.attachments?.length) {
    payload.attachments = args.attachments
  }
  const sent = await postResendEmail(args.apiKey, payload)
  if (sent.ok || !args.attachments?.length) return sent
  console.error('[resend] attachment send failed', sent.status, sent.detail)
  const retryPayload = { ...payload }
  delete retryPayload.attachments
  return postResendEmail(args.apiKey, retryPayload)
}

export { RESEND_EMAILS_URL, DEFAULT_FROM_EMAIL }
