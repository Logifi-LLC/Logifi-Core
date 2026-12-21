import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PLAT_DELIVERY_PACKET_URL,
  PLAT_PUBLISH_EMAIL_SUBJECT,
  buildPlatPublishEmail,
  sendPlatPublishEmail,
} from '../platPublishEmail'
import { RESEND_EMAILS_URL, sendResendEmail } from '../resendEmail'

describe('plat publish email', () => {
  const env = { ...process.env }

  beforeEach(() => {
    process.env = { ...env, RESEND_API_KEY: 're_test_key' }
  })

  afterEach(() => {
    process.env = { ...env }
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('builds the branded ready email with singular and plural copy', () => {
    const mail = buildPlatPublishEmail({
      name: 'Alex Pilot',
      importedEntries: 8,
      importedPages: 3,
    })
    const one = buildPlatPublishEmail({
      name: null,
      importedEntries: 1,
      importedPages: 1,
    })
    expect(mail.subject).toBe(PLAT_PUBLISH_EMAIL_SUBJECT)
    expect(mail.subject).toBe('Your Logifi logbook is ready')
    expect(mail.text).toContain('Hi Alex Pilot,')
    expect(mail.html).toContain('Hi Alex Pilot,')
    expect(one.text.startsWith('Hi,')).toBe(true)
    expect(mail.text).toContain(
      'Your paper logbook is digitized. 8 flights from 3 pages are now in your Logifi logbook, and every page was checked against your written page totals.'
    )
    expect(one.text).toContain(
      'Your paper logbook is digitized. 1 flight from 1 page is now in your Logifi logbook, and every page was checked against your written page totals.'
    )
    for (const body of [mail.text, mail.html, one.text, one.html]) {
      expect(body).toContain('https://www.logifi.io/dashboard')
      expect(body).toContain(PLAT_DELIVERY_PACKET_URL)
      expect(body).toContain('Open your logbook')
      expect(body).toContain('Download Plat Delivery Packet (PDF)')
      expect(body).toContain('Your first 5 minutes in your new digital logbook')
      expect(body).toContain('Exporting your structured data whenever you want it')
      expect(body).toContain('Connecting your logbook to AI')
      expect(body).toContain('Logifi Prompts you can copy and paste')
      expect(body).toContain('info@logifi.io')
      expect(body).toContain('Thanks for trusting me with your logbook.')
      expect(body).toContain('Derek')
      expect(body).not.toMatch(/[—–]/)
    }
    expect(mail.html).toContain('#0a0e1a')
    expect(mail.html).toContain('<table')
  })

  it('serves a non-empty Plat delivery packet', () => {
    const pdf = statSync(resolve(__dirname, '../../../public/plat/plat-handoff-packet.pdf'))
    expect(pdf.size).toBeGreaterThan(300_000)
  })

  it('returns false and never throws when Resend fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === RESEND_EMAILS_URL) throw new Error('network down')
        throw new Error(`unexpected ${url}`)
      })
    )
    await expect(
      sendPlatPublishEmail({
        to: 'alex@example.com',
        name: 'Alex Pilot',
        importedEntries: 8,
        importedPages: 3,
      })
    ).resolves.toBe(false)
  })

  it('attaches the local packet and retries once without it when Resend rejects attachments', async () => {
    const bodies: Array<Record<string, unknown>> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        bodies.push(body)
        if (bodies.length === 1) return new Response('attachment rejected', { status: 422 })
        return new Response('ok', { status: 200 })
      })
    )

    await expect(
      sendPlatPublishEmail({
        to: 'alex@example.com',
        name: 'Alex Pilot',
        importedEntries: 8,
        importedPages: 3,
      })
    ).resolves.toBe(true)

    expect(bodies).toHaveLength(2)
    const first = bodies[0]?.attachments as Array<{ filename: string; content?: string; path?: string }>
    expect(first?.[0]?.filename).toBe('Logifi-Plat-Delivery-Packet.pdf')
    expect((first?.[0]?.content?.length ?? 0) > 1000 || first?.[0]?.path === PLAT_DELIVERY_PACKET_URL).toBe(true)
    expect(bodies[1]?.attachments).toBeUndefined()
  })

  it('passes attachments through sendResendEmail', async () => {
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const sent = await sendResendEmail({
      apiKey: 're_test_key',
      to: 'alex@example.com',
      subject: 'Your Logifi logbook is ready',
      text: 'Hi,',
      attachments: [{ filename: 'Logifi-Plat-Delivery-Packet.pdf', content: 'QQ==' }],
    })
    expect(sent.ok).toBe(true)
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(body.attachments).toEqual([{ filename: 'Logifi-Plat-Delivery-Packet.pdf', content: 'QQ==' }])
  })

  it('returns false when RESEND_API_KEY is missing', async () => {
    delete process.env.RESEND_API_KEY
    await expect(
      sendPlatPublishEmail({
        to: 'alex@example.com',
        name: null,
        importedEntries: 2,
        importedPages: 1,
      })
    ).resolves.toBe(false)
  })
})
