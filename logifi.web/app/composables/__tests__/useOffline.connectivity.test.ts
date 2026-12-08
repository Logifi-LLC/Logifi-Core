import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOffline } from '../useOffline'

const { configState } = vi.hoisted(() => ({
  configState: {
    url: 'https://exampleproject.supabase.co',
    anonKey: 'test-anon-key',
    available: true,
  },
}))

vi.mock('~/config/supabase', () => ({
  getSupabaseConfig: () => {
    if (!configState.url || !configState.anonKey) return null
    return { url: configState.url, anonKey: configState.anonKey }
  },
}))

vi.mock('~/lib/supabase', () => ({
  isSupabaseAvailable: () => configState.available,
  supabase: {
    auth: {
      stopAutoRefresh: vi.fn(async () => undefined),
      startAutoRefresh: vi.fn(async () => undefined),
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      setSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    },
  },
}))

const fetchMock = vi.fn()

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => online,
  })
}

describe('useOffline Supabase health probe', () => {
  beforeEach(() => {
    configState.url = 'https://exampleproject.supabase.co'
    configState.anonKey = 'test-anon-key'
    configState.available = true
    setBrowserOnline(true)
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    useOffline().stopMonitoring()
    vi.unstubAllGlobals()
  })

  it('sends the configured anon key on the health probe', async () => {
    fetchMock.mockResolvedValue({ status: 200 })

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://exampleproject.supabase.co/auth/v1/health')
    expect(url).not.toContain('test-anon-key')
    expect(init.method).toBe('GET')
    expect(init.cache).toBe('no-store')
    expect(init.headers).toEqual({ apikey: 'test-anon-key' })
    expect(isOnline.value).toBe(true)
  })

  it('strips a trailing slash from the project URL', async () => {
    configState.url = 'https://exampleproject.supabase.co/'
    fetchMock.mockResolvedValue({ status: 200 })

    await useOffline().checkOnlineStatus()

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://exampleproject.supabase.co/auth/v1/health')
  })

  it('treats any HTTP response as online, including 401', async () => {
    fetchMock.mockResolvedValue({ status: 401 })

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(isOnline.value).toBe(true)
  })

  it('treats a network error as offline', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(isOnline.value).toBe(false)
  })

  it('does not probe when Supabase is unavailable', async () => {
    configState.available = false

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(isOnline.value).toBe(false)
  })

  it('does not probe when the runtime config has no url', async () => {
    configState.url = ''

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(isOnline.value).toBe(false)
  })

  it('does not probe when the browser is offline', async () => {
    setBrowserOnline(false)

    const { isOnline, checkOnlineStatus } = useOffline()
    await checkOnlineStatus()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(isOnline.value).toBe(false)
  })
})
