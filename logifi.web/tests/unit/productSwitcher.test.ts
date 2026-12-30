import { mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

const platform = vi.hoisted(() => ({ name: 'web' }))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platform.name,
    isNativePlatform: () => platform.name !== 'web',
  },
}))

/** The platform is read once per page load, so each case loads the component fresh. */
async function openOn(name: 'web' | 'ios') {
  platform.name = name
  vi.resetModules()
  const { default: ProductSwitcher } = await import('~/components/ProductSwitcher.vue')
  return mount(ProductSwitcher, {
    props: { activeProduct: 'digifi' },
    global: { stubs: { NuxtLink: RouterLinkStub } },
  })
}

describe('ProductSwitcher', () => {
  afterEach(() => {
    platform.name = 'web'
  })

  it('shows Logifi, Digifi, and Plat on the web', async () => {
    const wrapper = await openOn('web')
    expect(wrapper.findAll('a').map((tab) => tab.text())).toEqual(['Logifi', 'Digifi', 'Plat'])
    expect(wrapper.attributes('aria-label')).toBe('Logifi, Digifi, and Plat')
  })

  it('leaves out only Plat in the iOS app, with two equal tabs', async () => {
    const wrapper = await openOn('ios')
    const tabs = wrapper.findAll('a')
    expect(tabs.map((tab) => tab.text())).toEqual(['Logifi', 'Digifi'])
    expect(tabs.every((tab) => tab.classes().includes('flex-1'))).toBe(true)
    expect(wrapper.attributes('aria-label')).toBe('Logifi and Digifi')
  })
})
