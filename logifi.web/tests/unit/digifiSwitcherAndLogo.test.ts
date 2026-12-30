import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import DigifiAppHeader from '~/components/digifi/DigifiAppHeader.vue'
import DigifiHeader from '~/components/digifi/DigifiHeader.vue'
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import ProductSwitcher from '~/components/ProductSwitcher.vue'
import digifiSvg from '../../public/images/digifi-logo.svg?raw'

const native = vi.hoisted(() => ({ value: false }))

vi.mock('~/composables/useCapacitorPlatform', () => ({
  useCapacitorPlatform: () => ({ isIos: ref(native.value), isNative: ref(native.value) }),
}))

const global = {
  stubs: { NuxtLink: RouterLinkStub, Icon: true, AppStoreLink: true, Teleport: true },
}
const SQUARE = 1024

describe('Digifi header logo', () => {
  it('puts the cropped artwork back where it sits in the square Logifi logo', () => {
    const [x, y, width] = digifiSvg.match(/viewBox="([^"]+)"/)![1]!.split(' ').map(Number)
    const image = mount(DigifiLogo, { props: { size: 'header' } }).get('img').classes().join(' ')
    const percent = (prefix: string) => Number(image.match(new RegExp(`${prefix}-\\[([\\d.]+)%\\]`))![1])

    expect(percent('left')).toBeCloseTo((x! / SQUARE) * 100, 3)
    expect(percent('top')).toBeCloseTo((y! / SQUARE) * 100, 3)
    expect(percent('w')).toBeCloseTo((width! / SQUARE) * 100, 3)
  })

  it('uses the same height and page gutters as the Logifi header', () => {
    const logifi = mount(MarketingHeader, { global })
    const bar = ['max-w-7xl', 'mx-auto', 'px-4', 'sm:px-6', 'lg:px-8', 'h-20', 'items-center']
    expect(logifi.get('img').classes()).toContain('h-32')
    expect(logifi.get('header > div').classes()).toEqual(expect.arrayContaining(bar))

    for (const digifi of [
      mount(DigifiHeader, { props: { signedIn: false }, global }),
      mount(DigifiAppHeader, { props: { isDark: false }, global }),
    ]) {
      expect(digifi.get('header > div').classes()).toEqual(expect.arrayContaining(bar))
      expect(digifi.getComponent(DigifiLogo).classes()).toEqual(expect.arrayContaining(['h-32', 'w-32']))
    }
  })
})

describe('Digifi app header', () => {
  it.each([true, false])('shows the switcher with Digifi selected on the web (dark: %s)', (isDark) => {
    native.value = false
    const wrapper = mount(DigifiAppHeader, {
      props: { isDark },
      slots: { default: '<nav>Directions</nav>' },
      global,
    })
    expect(wrapper.getComponent(ProductSwitcher).props()).toMatchObject({ activeProduct: 'digifi', isDark })
    expect(wrapper.text()).toContain('Directions')
  })

  it('hides the switcher in the native app', () => {
    native.value = true
    const wrapper = mount(DigifiAppHeader, {
      props: { isDark: false },
      slots: { default: '<nav>Directions</nav>' },
      global,
    })
    expect(wrapper.findComponent(ProductSwitcher).exists()).toBe(false)
    expect(wrapper.text()).toContain('Directions')
  })
})
