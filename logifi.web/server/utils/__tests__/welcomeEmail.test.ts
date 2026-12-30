import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WELCOME_CREDITS } from '../../../shared/creditsWelcome'
import {
  buildDigifiWelcomeEmailContent,
  buildWelcomeEmailContent,
  DIGIFI_WELCOME_EMAIL_SUBJECT,
  WELCOME_EMAIL_SUBJECT,
  sendWelcomeEmail,
  welcomeEmailEnabled,
} from '../welcomeEmail'
import { RESEND_EMAILS_URL } from '../resendEmail'

function createWelcomeEmailService(options: {
  claimFailsDuplicate?: boolean
  insertError?: { code: string; message: string } | null
  signupSource?: string | null
} = {}) {
  let rowExists = options.claimFailsDuplicate ?? false
  const state = { inserted: false, deleted: false }

  const service = {
    from: vi.fn((table: string) => {
      if (table === 'user_profiles' && options.signupSource !== undefined) {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: { signup_source: options.signupSource }, error: null }),
        }
        return query
      }
      if (table !== 'welcome_emails') {
        throw new Error(`Unexpected table: ${table}`)
      }
      return {
        insert: vi.fn(async () => {
          if (options.insertError) {
            return { error: options.insertError }
          }
          if (rowExists) {
            return { error: { code: '23505', message: 'duplicate' } }
          }
          rowExists = true
          state.inserted = true
          return { error: null }
        }),
        delete: vi.fn(() => ({
          eq: vi.fn(async () => {
            if (rowExists) {
              rowExists = false
              state.deleted = true
            }
            return { error: null }
          }),
        })),
      }
    }),
    get state() {
      return state
    },
    get rowExists() {
      return rowExists
    },
  }

  return service
}

describe('welcomeEmailEnabled', () => {
  const env = process.env

  beforeEach(() => {
    process.env = { ...env }
  })

  afterEach(() => {
    process.env = env
  })

  it('is false when flag is off', () => {
    process.env.WELCOME_EMAIL_ENABLED = 'false'
    process.env.RESEND_API_KEY = 're_test'
    expect(welcomeEmailEnabled()).toBe(false)
  })

  it('is false when RESEND_API_KEY is missing', () => {
    process.env.WELCOME_EMAIL_ENABLED = 'true'
    delete process.env.RESEND_API_KEY
    expect(welcomeEmailEnabled()).toBe(false)
  })

  it('is true when flag and key are set', () => {
    process.env.WELCOME_EMAIL_ENABLED = 'true'
    process.env.RESEND_API_KEY = 're_test'
    expect(welcomeEmailEnabled()).toBe(true)
  })
})

describe('buildWelcomeEmailContent', () => {
  it('uses WELCOME_CREDITS in body copy', () => {
    const { text, html } = buildWelcomeEmailContent()
    expect(text).toContain(`Your first ${WELCOME_CREDITS} pages are free`)
    expect(html).toContain(`Your first ${WELCOME_CREDITS} pages are free`)
  })
})

describe('buildDigifiWelcomeEmailContent', () => {
  it('describes the credits and every destination', () => {
    const { subject, text, html } = buildDigifiWelcomeEmailContent()
    expect(subject).toBe(DIGIFI_WELCOME_EMAIL_SUBJECT)
    for (const body of [text, html]) {
      expect(body).toContain(`Your first ${WELCOME_CREDITS} pages are free. After that, each page uses one credit.`)
      expect(body).toContain('LogTen, ForeFlight, MyFlightbook, or Logifi')
      expect(body).toContain('https://www.logifi.io/digifi')
      expect(body).not.toContain('\u2014')
    }
  })
})

describe('sendWelcomeEmail', () => {
  const env = process.env
  const fetchMock = vi.fn()

  beforeEach(() => {
    process.env = { ...env, WELCOME_EMAIL_ENABLED: 'true', RESEND_API_KEY: 're_test_key' }
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })

  afterEach(() => {
    process.env = env
    vi.unstubAllGlobals()
  })

  it('sends once when claim succeeds', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    })
    const service = createWelcomeEmailService()

    await sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com')

    expect(service.state.inserted).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(RESEND_EMAILS_URL)
    const body = JSON.parse(String(init.body))
    expect(body.to).toEqual(['pilot@example.com'])
    expect(body.reply_to).toBe('info@logifi.io')
    expect(service.state.deleted).toBe(false)
  })

  it.each([
    ['the profile says digifi', 'digifi', undefined, DIGIFI_WELCOME_EMAIL_SUBJECT],
    ['only auth metadata says digifi', null, 'digifi' as const, DIGIFI_WELCOME_EMAIL_SUBJECT],
    ['the source is null', null, undefined, WELCOME_EMAIL_SUBJECT],
    ['the profile lookup fails', undefined, undefined, WELCOME_EMAIL_SUBJECT],
  ])('picks the template when %s', async (_name, signupSource, metadataSource, subject) => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' })
    const service = createWelcomeEmailService({ signupSource })

    await sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com', metadataSource)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body)).subject).toBe(subject)
  })

  it('does not send when flag is off', async () => {
    process.env.WELCOME_EMAIL_ENABLED = 'false'
    const service = createWelcomeEmailService()

    await sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com')

    expect(service.state.inserted).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not send when API key is missing', async () => {
    delete process.env.RESEND_API_KEY
    const service = createWelcomeEmailService()

    await sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com')

    expect(service.state.inserted).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not double-send when marker already exists', async () => {
    const service = createWelcomeEmailService({ claimFailsDuplicate: true })

    await sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('releases claim and does not throw when Resend fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'error',
    })
    const service = createWelcomeEmailService()

    await expect(
      sendWelcomeEmail(service as never, 'user-1', 'pilot@example.com'),
    ).resolves.toBeUndefined()

    expect(service.state.inserted).toBe(true)
    expect(service.state.deleted).toBe(true)
    expect(service.rowExists).toBe(false)
  })
})