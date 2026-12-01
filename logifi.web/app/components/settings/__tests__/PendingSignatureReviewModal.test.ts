import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PendingSignatureReviewModal from '../PendingSignatureReviewModal.vue'
import type { Database } from '~/types/database'

type LogEntryRow = Database['public']['Tables']['log_entries']['Row']

/** Fictional pending row. Not a real logbook. */
function row(overrides: Partial<LogEntryRow> = {}): LogEntryRow {
  return {
    id: 'fiction-pending-1',
    user_id: 'user-fiction',
    date: '2025-03-07',
    role: 'PIC',
    aircraft_category_class: 'ASEL',
    category_class_time: 1.3,
    aircraft_make_model: 'C172',
    registration: 'N172FX',
    flight_number: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: null,
    training_elements: null,
    training_instructor: null,
    instructor_certificate: null,
    pic_name: null,
    sic_name: null,
    flight_conditions: [],
    tags: [],
    remarks: 'Pattern',
    flight_time: { total: 1.3, pic: 1.3 },
    performance: {},
    oooi: null,
    meters: null,
    flagged: false,
    created_at: '2025-03-07T00:00:00.000Z',
    updated_at: '2025-03-07T00:00:00.000Z',
    data_hash: null,
    version: 1,
    is_imported: false,
    import_source: null,
    import_batch_id: null,
    original_entry_date: null,
    import_metadata: null,
    fcv_flight_id: null,
    signature_pending: true,
    pending_instructor_id: null,
    amends_entry_id: null,
    is_void: false,
    logbook_type: 'flight',
    ...overrides,
  } as LogEntryRow
}

function mountReview(entry: LogEntryRow) {
  return mount(PendingSignatureReviewModal, {
    props: {
      open: true,
      isDarkMode: false,
      studentName: 'Alex Fictional',
      entry,
      identityReady: true,
    },
    attachTo: document.body,
  })
}

function inputValues(): string[] {
  return [...document.body.querySelectorAll('input')].map((el) => (el as HTMLInputElement).value)
}

describe('PendingSignatureReviewModal meters', () => {
  it('shows Tach/Hobbs readings when meters are present and hides them otherwise', () => {
    const withMeters = mountReview(
      row({
        meters: {
          hobbsOut: 412.3,
          hobbsIn: 413.6,
          tachOut: 200,
          tachIn: 201.1,
        },
      })
    )
    expect(document.body.textContent).toContain('Tach/Hobbs Active')
    expect(document.body.textContent).toContain('Hobbs Out')
    expect(inputValues()).toEqual(expect.arrayContaining(['412.3', '413.6', '200.0', '201.1']))
    expect(document.body.textContent).not.toContain('OOOI Active')
    withMeters.unmount()

    const withOooi = mountReview(
      row({
        oooi: { out: '08:00', off: '08:10', on: '09:10', in: '09:20', isZulu: true },
      })
    )
    expect(document.body.textContent).toContain('OOOI Active')
    expect(inputValues()).toContain('08:00')
    expect(document.body.textContent).not.toContain('Tach/Hobbs Active')
    expect(document.body.textContent).not.toContain('Hobbs Out')
    withOooi.unmount()

    const neither = mountReview(row())
    expect(document.body.textContent).not.toContain('Tach/Hobbs Active')
    expect(document.body.textContent).not.toContain('OOOI Active')
    neither.unmount()
  })
})
