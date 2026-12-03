import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import LogbookPdfExportDialog from '../LogbookPdfExportDialog.vue'
import type { LogEntry } from '~/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '~/utils/logbookTypes'

function entry(partial: Partial<LogEntry> & { id: string; date: string }): LogEntry {
  return {
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
    performance: createEmptyPerformance(),
    ...partial,
  }
}

function mountDialog() {
  return mount(LogbookPdfExportDialog, {
    props: {
      open: true,
      isDarkMode: false,
      isIos: false,
      pilotName: 'Test Pilot',
      entries: [
        entry({ id: 'early', date: '2024-01-01' }),
        entry({ id: 'later', date: '2024-06-01' }),
      ],
    },
    attachTo: document.body,
    global: { stubs: { Icon: true } },
  })
}

describe('LogbookPdfExportDialog scope', () => {
  it('defaults to the whole logbook and only shows dates for a range', async () => {
    const wrapper = mountDialog()
    const whole = document.getElementById('logbook-pdf-scope-whole') as HTMLInputElement
    const range = document.getElementById('logbook-pdf-scope-range') as HTMLInputElement
    const wholeLabel = document.querySelector('label[for="logbook-pdf-scope-whole"]')
    const rangeLabel = document.querySelector('label[for="logbook-pdf-scope-range"]')

    expect(whole.checked).toBe(true)
    expect(wholeLabel?.textContent).toContain('Whole logbook')
    expect(rangeLabel?.textContent).toContain('Date range')
    expect(wholeLabel?.className).toContain('min-h-[44px]')
    expect(rangeLabel?.className).toContain('min-h-[44px]')
    expect(document.getElementById('logbook-pdf-start')).toBeNull()
    expect(document.getElementById('logbook-pdf-scope-help')?.textContent).toContain('Includes every entry.')
    expect(document.body.textContent).toContain('2 entries')

    range.checked = true
    range.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(range.checked).toBe(true)
    expect(document.getElementById('logbook-pdf-start')).toBeTruthy()
    expect(document.getElementById('logbook-pdf-end')).toBeTruthy()
    expect(document.querySelector('label[for="logbook-pdf-start"]')?.textContent).toContain('From')
    expect(document.getElementById('logbook-pdf-scope-help')?.textContent).toContain(
      'Entries before From are amount forwarded.'
    )

    const start = document.getElementById('logbook-pdf-start') as HTMLInputElement
    start.value = '2024-06-01'
    start.dispatchEvent(new Event('input', { bubbles: true }))
    start.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(document.body.textContent).toContain('1 entry')
    expect(document.body.textContent).toContain('1 before range')

    whole.checked = true
    whole.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(document.getElementById('logbook-pdf-start')).toBeNull()
    expect(document.body.textContent).toContain('2 entries')
    expect(document.body.textContent).not.toContain('before range')

    wrapper.unmount()
  })
})
