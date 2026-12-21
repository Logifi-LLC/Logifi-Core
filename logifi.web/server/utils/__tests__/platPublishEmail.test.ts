import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PLAT_PUBLISH_EMAIL_SUBJECT,
  buildPlatPublishEmail,
  sendPlatPublishEmail,
} from '../platPublishEmail'
import { RESEND_EMAILS_URL } from '../resendEmail'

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

  it('builds the ready-in-Logifi subject and dashboard link', () => {
    const mail = buildPlatPublishEmail({
      name: 'Alex Pilot',
      importedEntries: 8,
      importedPages: 3,
    })
    expect(mail.subject).toBe(PLAT_PUBLISH_EMAIL_SUBJECT)
    expect(mail.subject).toBe('Your Plat logbook is ready in Logifi')
    expect(mail.text).toContain('8 flights')
    expect(mail.text).toContain('3 pages')
    expect(mail.text).toContain('https://www.logifi.io/dashboard')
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
