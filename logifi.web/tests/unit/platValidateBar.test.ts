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
  formatColumnTotal: (row: { total: number; isInteger: boolean }) =>
    row.isInteger ? String(row.total) : row.total.toFixed(1),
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

  it('shows live running totals before Validate, including Plat session totals', async () => {
    const grid = useLogbookBuilderGrid()
    const totalCol = grid.visibleColumns.value.find((column) => column.fieldKey === 'total')
    const picCol = grid.visibleColumns.value.find((column) => column.fieldKey === 'pic')
    expect(totalCol).toBeTruthy()
    expect(picCol).toBeTruthy()
    grid.setCell(0, totalCol!.id, '1.5')
    grid.setCell(0, picCol!.id, '1.5')

    const wrapper = mount(LogbookBuilderValidateBar, {
      props: {
        platMode: true,
        priorTotals: [{ fieldKey: 'total', label: 'Total', total: 4, isInteger: false }],
      },
      global: {
        provide: {
          logbookBuilderGrid: grid,
        },
      },
    })

    expect(wrapper.text()).toContain('Running totals')
    expect(wrapper.text()).toContain('This spread')
    expect(wrapper.text()).toContain('Running session total')
    expect(wrapper.text()).toContain('1.5')
    expect(wrapper.text()).toContain('5.5')

    const table = wrapper.get('[data-testid="plat-session-totals"]')
    const rows = table.findAll('tbody tr')
    expect(rows.length).toBeGreaterThan(0)
    const labels = rows.map((row) => row.findAll('td')[0]?.text())
    expect(labels.indexOf('PIC')).toBeLessThan(labels.indexOf('Total'))
    const totalRow = rows.find((row) => row.findAll('td')[0]?.text() === 'Total')
    expect(totalRow).toBeTruthy()
    expect(totalRow!.findAll('td').map((cell) => cell.text())).toEqual(['Total', '1.5', '5.5'])
    wrapper.unmount()
  })

  it('shows one totals block after Validate in Plat and Digifi modes', async () => {
    const grid = useLogbookBuilderGrid()
    const totalCol = grid.visibleColumns.value.find((column) => column.fieldKey === 'total')
    expect(totalCol).toBeTruthy()
    grid.setCell(0, totalCol!.id, '1.5')

    validateOnly.mockResolvedValue({
      valid: true,
      errors: [],
      validRowCount: 1,
      columnTotals: [{ fieldKey: 'total', label: 'Total', total: 1.5, isInteger: false }],
    })

    const plat = mount(LogbookBuilderValidateBar, {
      props: {
        platMode: true,
        priorTotals: [{ fieldKey: 'total', label: 'Total', total: 4, isInteger: false }],
      },
      global: {
        provide: {
          logbookBuilderGrid: grid,
        },
      },
    })
    await plat.get('button').trigger('click')
    await flushPromises()
    expect(plat.text()).toContain('1 row(s) will be saved to this spread.')
    expect(plat.text()).toContain('Running totals')
    expect(plat.text()).not.toContain('Column totals')
    expect(plat.findAll('[data-testid="validate-totals"]').length).toBe(1)
    plat.unmount()

    const digifi = mount(LogbookBuilderValidateBar, {
      global: {
        provide: {
          logbookBuilderGrid: grid,
        },
      },
    })
    await digifi.get('button').trigger('click')
    await flushPromises()
    expect(digifi.text()).toContain('1 row(s) will be imported.')
    expect(digifi.text()).toContain('Running totals')
    expect(digifi.text()).not.toContain('Column totals')
    expect(digifi.findAll('[data-testid="validate-totals"]').length).toBe(1)
    digifi.unmount()
  })
})
