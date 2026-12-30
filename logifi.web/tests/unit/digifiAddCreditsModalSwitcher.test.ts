import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import DigifiAddCreditsModal from '~/components/digifi/DigifiAddCreditsModal.vue'
import ProductSwitcher from '~/components/ProductSwitcher.vue'

const purchaseCredits = vi.fn()
const native = vi.hoisted(() => ({ value: false }))

vi.mock('~/composables/useCapacitorPlatform', () => ({
  useCapacitorPlatform: () => ({ isIos: ref(native.value), isNative: ref(native.value) }),
}))
vi.mock('~/composables/useTheme', () => ({ useTheme: () => ({ isDark: ref(false) }) }))
vi.mock('~/composables/useIapPurchase', () => ({
  useIapPurchase: () => ({
    isAvailable: ref(false),
    products: ref([]),
    initialize: vi.fn(),
    purchaseProduct: vi.fn(),
    loading: ref(false),
    error: ref(null),
  }),
}))
vi.mock('~/composables/useDigifiCredits', () => ({
  useDigifiCredits: () => ({
    purchaseCredits,
    pollLightningInvoiceStatus: vi.fn(),
    fetchBalance: vi.fn(),
    isPurchaseValid: () => true,
    calculateTotalDollars: () => 10,
    minPagesForMethod: () => 1,
    rateDollarsForMethod: () => 0.4,
  }),
}))

const open = () =>
  mount(DigifiAddCreditsModal, {
    props: { isOpen: true },
    global: { stubs: { NuxtLink: RouterLinkStub, Icon: true, Teleport: true } },
  })

describe('Digifi credits box switcher', () => {
  beforeEach(() => {
    purchaseCredits.mockReset()
    native.value = false
  })

  it('shows the switcher with Digifi selected and closes when a product is picked', async () => {
    const wrapper = open()
    const switcher = wrapper.getComponent(ProductSwitcher)
    expect(switcher.props('activeProduct')).toBe('digifi')
    await switcher.get('a').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('hides the switcher in the native app', () => {
    native.value = true
    const wrapper = open()
    expect(wrapper.findComponent(ProductSwitcher).exists()).toBe(false)
  })

  it('hides the switcher once a payment has started', async () => {
    purchaseCredits.mockReturnValue(new Promise(() => {}))
    const wrapper = open()
    await wrapper.findAll('button').find((b) => b.text() === 'Proceed to Payment')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Processing payment')
    expect(wrapper.findComponent(ProductSwitcher).exists()).toBe(false)
  })
})
