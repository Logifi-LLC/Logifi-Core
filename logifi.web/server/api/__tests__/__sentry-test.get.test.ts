import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../__sentry-test.get'

describe('GET /api/__sentry-test', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns 404 outside preview', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('returns 404 when VERCEL_ENV is unset', async () => {
    vi.stubEnv('VERCEL_ENV', '')
    await expect(handler({} as never)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('throws the synthetic preview error', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    await expect(handler({} as never)).rejects.toThrow(
      'Logifi Sentry test (server) user test@example.com tail N12345',
    )
  })
})
