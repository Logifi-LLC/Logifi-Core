import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import AppDashboardHeader from '../AppDashboardHeader.vue'

vi.mock('~/components/header/HeaderUtcClockBar.vue', () => ({
  default: defineComponent({
    name: 'HeaderUtcClockBar',
    props: ['displayClock', 'isDarkMode', 'clockTextClass', 'compactClock'],
    setup(props) {
      return () => h('div', { 'data-testid': 'clock' }, String(props.displayClock))
    },
  }),
}))

vi.mock('~/composables/useEndorsements', () => ({
  useEndorsements: () => ({
    pendingSignatureCount: { value: 0 },
    fetchMyEndorsements: vi.fn(),
    fetchInstructorEndorsements: vi.fn(),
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

  it('uses identical 44px circles with a soft-tint profile button', () => {
    const wrapper = mountHeader({ isDarkMode: true, activeNav: 'flight-map' })
    const globe = wrapper.get('[aria-label="Flight map"]')
    const send = wrapper.get('[aria-label="Profile & Settings"]')
    const feedback = wrapper.get('[aria-label="Send feedback about Logifi"]')
    const report = wrapper.get('[aria-label="Endorsements"]')
    expect(globe.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-gray-700']))
    expect(globe.classes()).not.toContain('rounded-lg')
    expect(report.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-gray-800']))
    expect(send.classes()).toEqual(
      expect.arrayContaining([
        'h-11',
        'w-11',
        'rounded-full',
        'border',
        'bg-blue-600/20',
        'text-blue-400',
        'border-blue-500/30',
      ])
    )
    expect(send.classes()).not.toContain('bg-blue-600')
    expect(send.classes()).not.toContain('text-white')
    expect(feedback.classes()).toEqual(expect.arrayContaining(['h-11']))
    expect(feedback.classes()).not.toContain('mr-2')
    expect(wrapper.get('[data-testid="header-trailing-nav"]').classes()).toContain('gap-2')
  })

  it('gives idle icon buttons the same subtle circle fill', () => {
    const wrapper = mountHeader({ isDarkMode: false, activeNav: 'dashboard' })
    const globe = wrapper.get('[aria-label="Flight map"]')
    const report = wrapper.get('[aria-label="Endorsements"]')
    const send = wrapper.get('[aria-label="Profile & Settings"]')
    expect(globe.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-gray-100']))
    expect(report.classes()).toEqual(expect.arrayContaining(['h-11', 'w-11', 'rounded-full', 'bg-gray-100']))
    expect(send.classes()).toEqual(
      expect.arrayContaining([
        'border',
        'bg-blue-50',
        'text-blue-700',
        'border-blue-200',
        'hover:bg-blue-100',
      ])
    )
  })

  it('brightens the selected globe one gray step in light mode', () => {
    const wrapper = mountHeader({ isDarkMode: false, activeNav: 'flight-map' })
    expect(wrapper.get('[aria-label="Flight map"]').classes()).toContain('bg-gray-200')
    expect(wrapper.get('[aria-label="Endorsements"]').classes()).toContain('bg-gray-100')
  })

  it('marks the endorsements icon current and one gray step brighter', () => {
    const dark = mountHeader({ isDarkMode: true, activeNav: 'endorsements' })
    expect(dark.get('[aria-label="Endorsements"]').attributes('aria-current')).toBe('page')
    expect(dark.get('[aria-label="Endorsements"]').classes()).toContain('bg-gray-700')
    expect(dark.get('[aria-label="Flight map"]').attributes('aria-current')).toBeUndefined()
    expect(dark.get('[aria-label="Flight map"]').classes()).toContain('bg-gray-800')

    const light = mountHeader({ isDarkMode: false, activeNav: 'endorsements' })
    expect(light.get('[aria-label="Endorsements"]').classes()).toContain('bg-gray-200')
    expect(light.get('[aria-label="Flight map"]').classes()).toContain('bg-gray-100')
  })

  it('gives the clock its own slot and hides it under 400px so 44px icons cannot cover it', () => {
    const wrapper = mountHeader()
    const slot = wrapper.get('[data-testid="header-utc-clock-slot"]')
    expect(slot.classes()).toEqual(
      expect.arrayContaining([
        'hidden',
        'min-[400px]:block',
        'absolute',
        'left-1/2',
        '-translate-x-1/2',
      ])
    )
    expect(slot.classes()).not.toContain('flex-1')
    expect(wrapper.get('[data-testid="header-trailing-nav"]').classes()).toContain('shrink-0')
    expect(wrapper.get('[data-testid="clock"]').text()).toBe('11:14 UTC')
  })
})
