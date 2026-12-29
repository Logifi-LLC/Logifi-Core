import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const authState = vi.hoisted(() => ({
  isAuthenticated: null as unknown as ReturnType<typeof ref<boolean>>,
  user: null as unknown as ReturnType<typeof ref<{ id: string } | null>>,
  token: '',
}))

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    isAuthenticated: authState.isAuthenticated,
    user: authState.user,
    getAccessToken: () => authState.token,
  }),
}))

describe('usePlatStaffMenu', () => {
  beforeEach(() => {
    vi.resetModules()
    apiFetchMock.mockReset()
    authState.isAuthenticated = ref(false)
    authState.user = ref(null)
    authState.token = ''
  })

  it('returns no entries when logged out', async () => {
    const { usePlatStaffMenu } = await import('../usePlatStaffMenu')
    const { staffRootEntry, adminLinks, hasPlatPortal, hasActivePlatSession } = usePlatStaffMenu()
    await flushPromises()
    expect(staffRootEntry.value).toBeNull()
    expect(adminLinks.value).toEqual([])
    expect(hasPlatPortal.value).toBe(false)
    expect(hasActivePlatSession.value).toBe(false)
    expect(apiFetchMock).not.toHaveBeenCalled()
  })

  it('returns no entries when /api/plat/me fails', async () => {
    authState.isAuthenticated = ref(true)
    authState.user = ref({ id: '11111111-1111-4111-8111-111111111111' })
    authState.token = 'fiction-token'
    apiFetchMock.mockRejectedValueOnce(new Error('unavailable'))
    const { usePlatStaffMenu } = await import('../usePlatStaffMenu')
    const { staffRootEntry, adminLinks, hasPlatPortal } = usePlatStaffMenu()
    await flushPromises()
    expect(staffRootEntry.value).toBeNull()
    expect(adminLinks.value).toEqual([])
    expect(hasPlatPortal.value).toBe(false)
  })

  it('returns Admin root and four admin sub-links after an admin role lookup', async () => {
    authState.isAuthenticated = ref(true)
    authState.user = ref({ id: '11111111-1111-4111-8111-111111111111' })
    authState.token = 'fiction-token'
    apiFetchMock.mockResolvedValueOnce({
      role: 'admin',
      hasPlatPortal: true,
      hasActivePlatSession: true,
    })
    const { usePlatStaffMenu } = await import('../usePlatStaffMenu')
    const { staffRootEntry, adminLinks, hasPlatPortal, hasActivePlatSession } = usePlatStaffMenu()
    await flushPromises()
    expect(hasPlatPortal.value).toBe(true)
    expect(hasActivePlatSession.value).toBe(true)
    expect(staffRootEntry.value).toEqual({ kind: 'admin', icon: 'ri:shield-user-line' })
    expect(adminLinks.value).toEqual([
      { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
      { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
      { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
    ])
  })
})