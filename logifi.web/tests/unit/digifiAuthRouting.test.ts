import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { supabase } from '~/lib/supabase'

const isAuthenticated = ref(false)
const initAuth = vi.fn(async () => {})
const navigateTo = vi.fn((to: string) => to)
const replace = vi.fn(async () => {})
const isNative = vi.hoisted(() => ({ value: false }))
let query: Record<string, string> = {}

vi.mock('~/composables/useCapacitorPlatform', () => ({
  isCapacitorNative: () => isNative.value,
}))

vi.stubGlobal('defineNuxtRouteMiddleware', (fn: unknown) => fn)
vi.stubGlobal('navigateTo', navigateTo)
vi.stubGlobal('useAuth', () => ({ isAuthenticated, initAuth }))
vi.stubGlobal('useRoute', () => ({ query }))
vi.stubGlobal('useRouter', () => ({ replace }))

const { default: digifiAuth } = await import('~/middleware/digifi-auth')
const { useAuthEntryPage } = await import('~/composables/useAuthEntryPage')

type Guard = (to: { path: string; query: Record<string, string>; fullPath: string }) => Promise<unknown>
const guard = digifiAuth as unknown as Guard

async function entryPage() {
  let page!: ReturnType<typeof useAuthEntryPage>
  mount(
    defineComponent({
      setup() {
        page = useAuthEntryPage('signin')
        return () => h('div')
      },
    })
  )
  await flushPromises()
  return page
}

beforeEach(() => {
  isAuthenticated.value = false
  isNative.value = false
  navigateTo.mockClear()
  replace.mockClear()
  query = {}
})

describe('digifi-auth middleware', () => {
  it('sends a signed-out visitor to the Digifi sign-in and back', async () => {
    await guard({
      path: '/logbook-builder',
      query: { digifi: 'open' },
      fullPath: '/logbook-builder?digifi=open',
    })
    expect(navigateTo).toHaveBeenCalledWith(
      '/login?product=digifi&next=%2Flogbook-builder%3Fdigifi%3Dopen',
      { replace: true }
    )
  })

  it('leaves the plain builder and signed-in pilots alone', async () => {
    await guard({ path: '/logbook-builder', query: {}, fullPath: '/logbook-builder' })
    isAuthenticated.value = true
    await guard({ path: '/digifi-scan', query: {}, fullPath: '/digifi-scan' })
    expect(navigateTo).not.toHaveBeenCalled()
  })
})

describe('login page', () => {
  it('uses the Digifi brand and return page', async () => {
    query = { product: 'digifi', next: '/digifi-scan' }
    const page = await entryPage()
    expect(page.brand.value).toBe('digifi')
    expect(page.digifiReturn.value).toBe('/digifi-scan')
    page.closeAuth()
    expect(replace).toHaveBeenCalledWith('/digifi')
  })

  it('sends a signed-in pilot straight to Digifi, never to an unsafe next', async () => {
    isAuthenticated.value = true
    query = { product: 'digifi', next: '//evil.example' }
    await entryPage()
    expect(replace).toHaveBeenCalledWith('/logbook-builder?digifi=open')
  })

  it('keeps Logifi sign-in on the dashboard', async () => {
    isAuthenticated.value = true
    const page = await entryPage()
    expect(page.brand.value).toBe('logifi')
    expect(replace).toHaveBeenCalledWith('/dashboard')
  })

  it('keeps the destination when the modal closes after sign-in in the app', async () => {
    isNative.value = true
    query = { product: 'digifi', next: '/digifi-scan' }
    const page = await entryPage()
    page.handleAuthSuccess()
    page.closeAuth()
    expect(replace.mock.calls).toEqual([['/digifi-scan']])
  })
})

describe('useAuth signUp', () => {
  it('puts the signup source in auth metadata only for Digifi', async () => {
    const { useAuth } = await import('~/composables/useAuth')
    vi.mocked(supabase.auth.signUp).mockResolvedValue({
      data: { user: null, session: null },
      error: null,
    } as never)
    await useAuth().signUp('pilot@example.com', 'secret12', { signupSource: 'digifi' })
    await useAuth().signUp('pilot@example.com', 'secret12')
    const [digifi, logifi] = vi.mocked(supabase.auth.signUp).mock.calls.map(([input]) => input)
    expect(digifi?.options?.data).toEqual({ signup_source: 'digifi' })
    expect(logifi?.options?.data).toBeUndefined()
  })
})
