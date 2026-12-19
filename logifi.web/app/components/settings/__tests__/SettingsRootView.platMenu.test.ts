import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import SettingsRootView from '../SettingsRootView.vue'

const staffLinks = ref<Array<{ label: string; to: string }>>([])

vi.mock('~/composables/usePlatStaffMenu', () => ({
  usePlatStaffMenu: () => ({ links: staffLinks }),
}))

vi.mock('~/composables/useAppVersion', () => ({
  useAppVersion: () => ({ versionLabel: 'v0.0.0' }),
}))

vi.mock('~/composables/useCapacitorPlatform', () => ({
  useCapacitorPlatform: () => ({ isIos: ref(false) }),
}))

vi.mock('~/composables/useEndorsements', () => ({
  useEndorsements: () => ({
    pendingSignatureCount: ref(0),
    fetchMyEndorsements: vi.fn(),
    fetchInstructorEndorsements: vi.fn(),
  }),
}))

function mountRoot() {
  return mount(SettingsRootView, {
    props: { isDarkMode: false },
    global: {
      stubs: {
        Icon: true,
        NuxtLink: defineComponent({
          props: ['to'],
          setup(props, { slots }) {
            return () => h('a', { href: props.to }, slots.default?.())
          },
        }),
      },
    },
  })
}

describe('SettingsRootView Plat staff links', () => {
  it('hides staff links for pilots and failed lookups', () => {
    staffLinks.value = []
    const wrapper = mountRoot()
    expect(wrapper.text()).not.toContain('Admin')
    expect(wrapper.text()).not.toContain('Plat Queue')
    expect(wrapper.find('a[href="/admin"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/plat-work"]').exists()).toBe(false)
  })

  it('shows Admin and Plat Queue when the menu helper returns admin links', () => {
    staffLinks.value = [
      { label: 'Admin', to: '/admin' },
      { label: 'Plat Queue', to: '/plat-work' },
    ]
    const wrapper = mountRoot()
    expect(wrapper.get('a[href="/admin"]').text()).toContain('Admin')
    expect(wrapper.get('a[href="/plat-work"]').text()).toContain('Plat Queue')
  })

  it('shows only Plat Queue for a worker link list', () => {
    staffLinks.value = [{ label: 'Plat Queue', to: '/plat-work' }]
    const wrapper = mountRoot()
    expect(wrapper.text()).not.toContain('Admin')
    expect(wrapper.get('a[href="/plat-work"]').text()).toContain('Plat Queue')
  })
})
