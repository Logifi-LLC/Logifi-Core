import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import SettingsRootView from '../SettingsRootView.vue'
import type { PlatStaffRootEntry } from '~/utils/platStaffMenu'

const staffRootEntry = ref<PlatStaffRootEntry | null>(null)
const hasPlatPortal = ref(false)
const showPlatFirstSettingsRoot = ref(false)

vi.mock('~/composables/usePlatStaffMenu', () => ({
  usePlatStaffMenu: () => ({ staffRootEntry, hasPlatPortal }),
}))

vi.mock('~/composables/usePlatPilotSettings', () => ({
  usePlatPilotSettings: () => ({
    showPlatFirstSettingsRoot,
    platRequestStatusLabel: 'Pending',
    platRequestSubtitle: 'Place in line: 2',
  }),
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
  it('shows Plat-first root for Plat pilots on web', async () => {
    showPlatFirstSettingsRoot.value = true
    staffRootEntry.value = null
    hasPlatPortal.value = false
    const wrapper = mountRoot()
    expect(wrapper.text()).toContain('Plat request')
    expect(wrapper.text()).toContain('Logifi logbook settings')
    expect(wrapper.text()).not.toContain('Open Digifi')
    await wrapper.findAll('button').find((b) => b.text().includes('Logifi logbook settings'))?.trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual(['logifi-logbook'])
    showPlatFirstSettingsRoot.value = false
  })

  it('navigates Plat email and profile inside the Plat settings shell', async () => {
    showPlatFirstSettingsRoot.value = true
    staffRootEntry.value = null
    hasPlatPortal.value = false
    const wrapper = mount(SettingsRootView, {
      props: {
        isDarkMode: false,
        profilePreview: { name: 'Pat Pilot', callsign: 'MAV', initials: 'PP' },
      },
      global: {
        stubs: {
          Icon: true,
          NuxtLink: defineComponent({
            props: ['to'],
            setup(linkProps, { slots }) {
              return () => h('a', { href: linkProps.to }, slots.default?.())
            },
          }),
        },
      },
    })
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Email notifications'))
      ?.trigger('click')
    expect(wrapper.emitted('navigate')?.find((e) => e[0] === 'plat-notifications')).toEqual([
      'plat-notifications',
    ])
    await wrapper.findAll('button').find((b) => b.text().includes('Pat Pilot'))?.trigger('click')
    expect(wrapper.emitted('navigate')?.find((e) => e[0] === 'plat-profile')).toEqual(['plat-profile'])
    showPlatFirstSettingsRoot.value = false
  })

  it('hides staff links for pilots and failed lookups', () => {
    showPlatFirstSettingsRoot.value = false
    staffRootEntry.value = null
    hasPlatPortal.value = false
    const wrapper = mountRoot()
    expect(wrapper.text()).not.toContain('Admin')
    expect(wrapper.text()).not.toContain('Plat Jobs')
    expect(wrapper.text()).not.toContain('Plat Queue')
    expect(wrapper.text()).not.toContain('Plat Portal')
    expect(wrapper.find('a[href="/plat-work"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/plat-portal"]').exists()).toBe(false)
  })

  it('shows a single Admin row that drills into plat-admin', async () => {
    staffRootEntry.value = { kind: 'admin', icon: 'ri:shield-user-line' }
    hasPlatPortal.value = false
    const wrapper = mountRoot()
    expect(wrapper.text()).toContain('Admin')
    expect(wrapper.text()).not.toContain('Plat Jobs')
    expect(wrapper.find('a[href="/admin?tab=ops"]').exists()).toBe(false)
    await wrapper.findAll('button').find((b) => b.text().includes('Admin'))?.trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual(['plat-admin'])
  })

  it('shows only Plat Queue for plat workers', () => {
    staffRootEntry.value = {
      kind: 'plat_queue',
      label: 'Plat Queue',
      to: '/plat-work',
      icon: 'ri:inbox-line',
    }
    hasPlatPortal.value = false
    const wrapper = mountRoot()
    expect(wrapper.text()).not.toContain('Admin')
    expect(wrapper.get('a[href="/plat-work"]').text()).toContain('Plat Queue')
  })

  it('shows Plat Portal only when the pilot has a Plat session', () => {
    staffRootEntry.value = null
    hasPlatPortal.value = true
    const wrapper = mountRoot()
    expect(wrapper.get('a[href="/plat-portal"]').text()).toContain('Plat Portal')
    expect(wrapper.text()).not.toContain('Plat Queue')
  })
})
