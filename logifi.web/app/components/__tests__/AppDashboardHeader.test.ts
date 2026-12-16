import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import AppDashboardHeader from '../AppDashboardHeader.vue'

vi.mock('~/components/header/HeaderUtcClockBar.vue', () => ({
  default: defineComponent({
    name: 'HeaderUtcClockBar',
    props: ['displayClock', 'isDarkMode', 'clockTextClass'],
    setup(props) {
      return () => h('div', { 'data-testid': 'clock' }, String(props.displayClock))
    },
  }),
}))

vi.mock('~/components/endorsements/EndorsementsNavButton.vue', () => ({
  default: defineComponent({
    name: 'EndorsementsNavButton',
    props: ['isDarkMode'],
    setup() {
      return () => h('a', { href: '/endorsements', 'aria-label': 'Endorsements' }, 'E')
    },
  }),
}))

function mountHeader(props: Record<string, unknown> = {}) {
  return mount(AppDashboardHeader, {
    props: {
      isDarkMode: false,
      isIos: false,
      displayClock: '11:14 UTC',
      ...props,
    },
    global: {
      stubs: {
        Icon: true,
        NuxtLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

describe('AppDashboardHeader', () => {
  it('renders the logo, clock, flight-map icon, and settings', () => {
    const wrapper = mountHeader()
    expect(wrapper.get('img[alt="logifi"]').attributes('src')).toBe('/images/logifi-logo.webp')
    expect(wrapper.get('[data-testid="clock"]').text()).toBe('11:14 UTC')
    expect(wrapper.get('[aria-label="Flight map"]').attributes('href')).toBe('/flight-map')
    expect(wrapper.get('[aria-label="Profile & Settings"]').exists()).toBe(true)
    expect(wrapper.find('[aria-current="page"]').exists()).toBe(false)
  })

  it('uses the light-on-dark logo (no brightness) in dark mode', () => {
    const wrapper = mountHeader({ isDarkMode: true })
    expect(wrapper.get('img[alt="logifi"]').classes()).not.toContain('brightness-[0.2]')
  })

  it('marks the globe icon current on the flight-map page', () => {
    const wrapper = mountHeader({ isDarkMode: true, activeNav: 'flight-map' })
    expect(wrapper.get('[aria-label="Flight map"]').attributes('aria-current')).toBe('page')
  })

  it('uses identical 44px circles with a solid primary send button', () => {
    const wrapper = mountHeader({ isDarkMode: true, activeNav: 'flight-map' })
    const globe = wrapper.get('[aria-label="Flight map"]')
    const send = wrapper.get('[aria-label="Profile & Settings"]')
    const feedback = wrapper.get('[aria-label="Send feedback about Logifi"]')
    expect(globe.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-gray-800']))
    expect(globe.classes()).not.toContain('rounded-lg')
    expect(send.classes()).toEqual(
      expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-blue-600', 'text-white'])
    )
    expect(send.classes()).not.toContain('shadow-sm')
    expect(send.classes()).not.toContain('border')
    expect(feedback.classes()).toEqual(expect.arrayContaining(['h-11']))
    expect(feedback.classes()).not.toContain('mr-2')
    expect(wrapper.get('[data-testid="header-trailing-nav"]').classes()).toContain('gap-2')
  })

  it('keeps unselected icons as transparent circles', () => {
    const wrapper = mountHeader({ isDarkMode: false, activeNav: 'dashboard' })
    const globe = wrapper.get('[aria-label="Flight map"]')
    const send = wrapper.get('[aria-label="Profile & Settings"]')
    expect(globe.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full']))
    expect(globe.classes()).not.toContain('bg-gray-100')
    expect(globe.classes()).not.toContain('bg-gray-800')
    expect(send.classes()).toContain('bg-blue-600')
  })

  it('uses a low-contrast gray fill on the selected globe in light mode', () => {
    const wrapper = mountHeader({ isDarkMode: false, activeNav: 'flight-map' })
    expect(wrapper.get('[aria-label="Flight map"]').classes()).toContain('bg-gray-100')
  })
})
