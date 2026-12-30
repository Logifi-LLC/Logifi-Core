import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import DigifiDestinationModal from '../../app/components/digifi/DigifiDestinationModal.vue'
import DigifiMobileValidateBar from '../../app/components/digifi/DigifiMobileValidateBar.vue'
import LogbookBuilderValidateBar from '../../app/components/logbook-builder/LogbookBuilderValidateBar.vue'
import { gridToEntries } from '../../app/composables/useLogbookBuilderImport'
import { useLogbookBuilderGrid } from '../../app/composables/useLogbookBuilderGrid'
import {
  DIGIFI_DESTINATIONS,
  buildDigifiExportFile,
  type DigifiDestination,
} from '../../app/utils/digifiDestinations'
import { parseBridgeFile } from '../../shared/logbookDataBridge/fileParser'

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  validateOnly: vi.fn(),
  runValidateAndImport: vi.fn(),
  saveClientFile: vi.fn(),
  persistFeedback: vi.fn(),
}))

vi.mock('vue-router', () => ({ useRoute: () => ({ query: { digifi: 'open' } }) }))
vi.mock('~/composables/useTheme', () => ({ useTheme: () => ({ isDark: ref(false) }) }))
vi.mock('~/composables/useToast', () => ({ useToast: () => ({ showToast: mocks.showToast }) }))
vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: ref(true), user: ref({ id: 'user-1' }) }),
}))
vi.mock('~/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({
        single: async () => ({ data: null }),
        order: async () => ({ data: [], error: null }),
      }) }),
    }),
  },
}))
vi.mock('~/composables/useDigifiVocabulary', () => ({ persistDigifiVocabulary: vi.fn() }))
vi.mock('~/utils/clientFileSave', () => ({ saveClientFile: mocks.saveClientFile }))
vi.mock('~/composables/useLogbookBuilderImport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/composables/useLogbookBuilderImport')>()),
  validateOnly: mocks.validateOnly,
  runValidateAndImport: mocks.runValidateAndImport,
  persistDigifiCorrectionFeedback: mocks.persistFeedback,
}))
vi.stubGlobal('navigateTo', vi.fn())

const bars = [
  ['web', LogbookBuilderValidateBar],
  ['phone', DigifiMobileValidateBar],
] as const

/** One fictional flight: 1:23, no tail number. */
function filledGrid() {
  const grid = useLogbookBuilderGrid()
  const set = (fieldKey: string, value: string) => {
    const column = grid.columns.value.find((candidate) => candidate.fieldKey === fieldKey)
    if (!column) throw new Error(`No ${fieldKey} column`)
    grid.setCell(0, column.id, value)
  }
  grid.defaultYear.value = 2024
  set('date', '06/13/2024')
  set('total', '1:23')
  return grid
}

async function openSummary(bar: (typeof bars)[number][1], sink: DigifiDestination | null) {
  const grid = filledGrid()
  const startDigifiNextPage = vi.fn()
  const wrapper = mount(bar as typeof LogbookBuilderValidateBar, {
    global: {
      provide: {
        logbookBuilderGrid: grid,
        digifiPreferredSink: ref(sink),
        startDigifiNextPage,
      },
    },
  })
  mocks.validateOnly.mockResolvedValue({ valid: true, errors: [], validRowCount: 1, columnTotals: [] })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  return { wrapper, startDigifiNextPage }
}

const buttonNamed = (wrapper: ReturnType<typeof mount>, text: string) => {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === text)
  if (!button) throw new Error(`No "${text}" button`)
  return button
}

describe('Digifi destination picker', () => {
  it('offers every destination and emits the one picked', async () => {
    const wrapper = mount(DigifiDestinationModal, {
      props: { open: true, isDark: false },
      global: { stubs: { Teleport: true, Icon: true, Transition: false } },
    })
    expect(DIGIFI_DESTINATIONS.map((option) => option.label)).toEqual([
      'LogTen Pro', 'ForeFlight', 'MyFlightbook', 'Logifi',
    ])
    for (const { id } of DIGIFI_DESTINATIONS) {
      await wrapper.get(`[data-testid="digifi-destination-${id}"]`).trigger('click')
    }
    expect(wrapper.emitted('select')).toEqual([['logten'], ['foreflight'], ['myflightbook'], ['logifi']])
  })
})

describe.each(bars)('Sending reviewed flights from the %s bar', (_name, bar) => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.saveClientFile.mockResolvedValue(true)
  })

  it.each([
    ['foreflight', 'Download for ForeFlight', 'TotalTime'],
    ['myflightbook', 'Download for MyFlightbook', 'Total Flight Time'],
  ] as const)('downloads a %s file with exact minutes and never writes to Logifi', async (sink, label, totalColumn) => {
    const { wrapper, startDigifiNextPage } = await openSummary(bar, sink)
    expect(wrapper.find('[data-testid="import-and-scan-next"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="scan-next-page"]').exists()).toBe(false)

    await buttonNamed(wrapper, label).trigger('click')
    await flushPromises()

    const file = mocks.saveClientFile.mock.calls[0]?.[0]
    expect(file.filename).toBe(`digifi-${sink}-2024-06-13.csv`)
    const { rows } = parseBridgeFile(file.data)
    expect(rows).toHaveLength(1)
    expect(Math.round(Number(rows[0]?.[totalColumn]) * 60)).toBe(83)
    expect(file.data).not.toContain('N00000')
    expect(mocks.runValidateAndImport).not.toHaveBeenCalled()
    expect(mocks.persistFeedback).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-testid="scan-next-page"]').trigger('click')
    await flushPromises()
    expect(startDigifiNextPage).toHaveBeenCalledTimes(1)
    expect(mocks.runValidateAndImport).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not call the page sent when the share sheet is closed', async () => {
    mocks.saveClientFile.mockResolvedValue(false)
    const { wrapper } = await openSummary(bar, 'foreflight')
    await buttonNamed(wrapper, 'Download for ForeFlight').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="scan-next-page"]').exists()).toBe(false)
    expect(mocks.showToast).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('lists all four destinations when none is chosen yet', async () => {
    const { wrapper } = await openSummary(bar, null)
    for (const { action } of DIGIFI_DESTINATIONS) buttonNamed(wrapper, action)
    wrapper.unmount()
  })
})

describe('Digifi file names', () => {
  it('shows the date range on the page', () => {
    const grid = filledGrid()
    const [reviewed] = gridToEntries({ columns: grid.columns.value, rows: grid.rows.value, defaultYear: 2024 })
    const entry = (date: string) => ({ ...reviewed!, date })
    expect(buildDigifiExportFile('foreflight', [entry('2024-03-09'), entry('2024-03-01')]).filename)
      .toBe('digifi-foreflight-2024-03-01-to-2024-03-09.csv')
  })
})
