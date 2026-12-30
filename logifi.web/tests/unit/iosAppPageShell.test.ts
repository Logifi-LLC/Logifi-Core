import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('~/composables/useTheme', () => ({ useTheme: () => ({ isDark: ref(true) }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ back: vi.fn() }) }))

const { default: IosAppPageShell } = await import('~/components/ios/IosAppPageShell.vue')

describe('IosAppPageShell', () => {
  it('follows the app theme unless a page passes isDark', () => {
    const global = { stubs: { Icon: true } }
    const themed = mount(IosAppPageShell, { props: { title: 'Digifi' }, global })
    expect(themed.classes()).toContain('bg-slate-950')
    const light = mount(IosAppPageShell, { props: { title: 'Digifi', isDark: false }, global })
    expect(light.classes()).toContain('bg-gray-50')
  })
})
