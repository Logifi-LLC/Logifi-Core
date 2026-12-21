import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import SettingsRootView from '../SettingsRootView.vue'

const staffLinks = ref<Array<{ label: string; to: string; icon: string }>>([])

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
    expect(wrapper.text()).not.toContain('Plat Jobs')
    expect(wrapper.text()).not.toContain('Plat Queue')
    expect(wrapper.text()).not.toContain('Staff & Roles')
    expect(wrapper.text()).not.toContain('Analytics')
    expect(wrapper.find('a[href="/admin?tab=ops"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/plat-work"]').exists()).toBe(false)
  })

  it('shows the four admin staff links when the menu helper returns them', () => {
    staffLinks.value = [
      { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
      { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
      { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
    ]
    const wrapper = mountRoot()
    expect(wrapper.get('a[href="/admin?tab=ops"]').text()).toContain('Plat Jobs')
    expect(wrapper.get('a[href="/plat-work"]').text()).toContain('Plat Queue')
    expect(wrapper.get('a[href="/admin?tab=roles"]').text()).toContain('Staff & Roles')
    expect(wrapper.get('a[href="/admin?tab=analytics"]').text()).toContain('Analytics')
  })

  it('shows only Plat Queue for a worker link list', () => {
    staffLinks.value = [{ label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' }]
    const wrapper = mountRoot()
    expect(wrapper.text()).not.toContain('Plat Jobs')
    expect(wrapper.text()).not.toContain('Staff & Roles')
    expect(wrapper.text()).not.toContain('Analytics')
    expect(wrapper.get('a[href="/plat-work"]').text()).toContain('Plat Queue')
  })
})
