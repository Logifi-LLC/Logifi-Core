import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, type Component } from 'vue'
import MarketingCopyPage from '~/components/MarketingCopyPage.vue'
import MarketingDigifiCostComparison from '~/components/MarketingDigifiCostComparison.vue'

const native = vi.hoisted(() => ({ value: false }))
const navigateTo = vi.fn()
let path = '/'

vi.mock('~/composables/useCapacitorPlatform', () => ({
  useCapacitorPlatform: () => ({ isIos: ref(native.value), isNative: ref(native.value) }),
  isCapacitorIos: () => native.value,
  isCapacitorNative: () => native.value,
}))
vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    initAuth: async () => {},
    isAuthenticated: ref(true),
    isLoading: ref(false),
    getAccessToken: () => 'token',
    user: ref<{ id: string } | null>(null),
  }),
}))
vi.mock('~/utils/apiFetch', () => ({
  apiFetch: async (url: string) => {
    if (String(url).includes('/api/plat/me')) {
      return { hasPlatPortal: false, platRequest: null }
    }
    throw new Error(`unexpected apiFetch ${url}`)
  },
}))

vi.stubGlobal('computed', (await import('vue')).computed)
vi.stubGlobal('defineNuxtRouteMiddleware', (fn: unknown) => fn)
vi.stubGlobal('definePageMeta', () => {})
vi.stubGlobal('navigateTo', navigateTo)
vi.stubGlobal('useHead', () => {})
vi.stubGlobal('useSeoMeta', () => {})
vi.stubGlobal('useMarketingDarkDocument', () => {})
vi.stubGlobal('useRoute', () => ({ path }))
vi.stubGlobal('useState', (_key: string, init: () => unknown) => ref(init()))
vi.stubGlobal('useTheme', () => ({ theme: ref('dark'), isDark: ref(true), applyDocumentTheme: () => {} }))

const { default: LandingPage } = await import('~/pages/index.vue')
const { default: PlatPortalPage } = await import('~/pages/plat-portal.vue')
const { default: platWebOnly } = await import('~/middleware/plat-web-only')

async function open(component: Component, inApp: boolean) {
  native.value = inApp
  const wrapper = mount(component, {
    global: {
      stubs: {
        NuxtLink: RouterLinkStub,
        AppStoreLink: true,
        AuthModal: true,
        ClientOnly: true,
        Icon: true,
        MarketingFeatureSections: true,
        MarketingPaperPlanes: true,
        PlatStaffHeader: true,
      },
    },
  })
  await flushPromises()
  const links = wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))
  return { text: wrapper.text(), links }
}

beforeEach(() => {
  navigateTo.mockClear()
})

describe('Plat in the native app', () => {
  it.each<[string, Component, string]>([
    ['/digifi cost section', MarketingDigifiCostComparison, '/digifi'],
    ['digitize guide', MarketingCopyPage, '/how-to-digitize-a-paper-pilot-logbook'],
    ['conversion guide', MarketingCopyPage, '/paper-logbook-conversion'],
    ['landing page', LandingPage, '/'],
  ])('leaves Plat out of the %s, and keeps it on the web', async (_name, component, route) => {
    path = route
    const web = await open(component, false)
    expect(web.links).toContain('/plat')

    const app = await open(component, true)
    expect(app.links).not.toContain('/plat')
    expect(app.text).not.toMatch(/\bPlat\b|\$2\.50/)
    expect(app.links.length).toBeGreaterThan(0)
  })

  it('keeps Plat portal without a marketing dead-end back to the dashboard', async () => {
    const web = await open(PlatPortalPage, false)
    expect(web.links).toContain('/plat#request')
    expect(web.links).not.toContain('/dashboard')

    const app = await open(PlatPortalPage, true)
    expect(app.links).not.toContain('/plat')
    expect(app.links).not.toContain('/dashboard')
  })

  it('opens Digifi instead of /plat only in the app', () => {
    const guard = platWebOnly as unknown as () => unknown
    native.value = false
    guard()
    expect(navigateTo).not.toHaveBeenCalled()

    native.value = true
    guard()
    expect(navigateTo).toHaveBeenCalledWith('/digifi', { replace: true })
  })
})
