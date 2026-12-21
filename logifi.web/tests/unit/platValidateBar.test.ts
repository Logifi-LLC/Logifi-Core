import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { useLogbookBuilderGrid } from '../../app/composables/useLogbookBuilderGrid'
import LogbookBuilderValidateBar from '../../app/components/logbook-builder/LogbookBuilderValidateBar.vue'

const { showToast, validateOnly, runValidateAndImport, navigateTo } = vi.hoisted(() => ({
  showToast: vi.fn(),
  validateOnly: vi.fn(),
  runValidateAndImport: vi.fn(),
  navigateTo: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
}))

vi.mock('~/composables/useTheme', () => ({
  useTheme: () => ({ isDark: ref(false) }),
}))

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    isAuthenticated: ref(true),
    user: ref({ id: 'staff-1' }),
  }),
}))

vi.mock('~/composables/useLogbookBuilderImport', () => ({
  formatColumnTotal: () => '1.0',
  gridToEntries: () => [],
  validateOnly: (...args: unknown[]) => validateOnly(...args),
  runValidateAndImport: (...args: unknown[]) => runValidateAndImport(...args),
}))

vi.stubGlobal('navigateTo', navigateTo)

describe('Plat confirm mode on LogbookBuilderValidateBar', () => {
  beforeEach(() => {
    showToast.mockReset()
    validateOnly.mockReset()
    runValidateAndImport.mockReset()
    navigateTo.mockReset()
  })

  it('saves the spread through plat-confirm and never imports into log_entries', async () => {
    const grid = useLogbookBuilderGrid()
    const wrapper = mount(LogbookBuilderValidateBar, {
      props: {
        platMode: true,
        platConfirmLabel: 'Confirm Spread & Next',
      },
      global: {
        provide: {
          logbookBuilderGrid: grid,
        },
      },
    })

    validateOnly.mockResolvedValue({
      valid: true,
      errors: [],
      validRowCount: 2,
      columnTotals: [],
    })
    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('2 row(s) will be saved to this spread.')
    expect(wrapper.text()).not.toContain('Import to Logifi')
    expect(wrapper.text()).not.toContain('Send to LogTen Pro')
    expect(wrapper.find('[data-testid="import-and-scan-next"]').exists()).toBe(false)

    const confirm = wrapper.findAll('button').find((button) => button.text() === 'Confirm Spread & Next')
    expect(confirm).toBeTruthy()
    await confirm!.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('plat-confirm')).toHaveLength(1)
    expect(runValidateAndImport).not.toHaveBeenCalled()
    expect(navigateTo).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
