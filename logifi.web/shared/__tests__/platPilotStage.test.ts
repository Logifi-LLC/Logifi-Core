import { describe, expect, it } from 'vitest'
import { derivePlatPilotStage } from '../platPilotStage'

describe('derivePlatPilotStage', () => {
  it('starts in uploading', () => {
    expect(
      derivePlatPilotStage({
        uploadsSubmittedAt: null,
        invoiceSentAt: null,
        stripeInvoiceStatus: null,
        paidAt: null,
        workStartedAt: null,
        pages: [],
      })
    ).toBe('uploading')
  })

  it('moves to submitted after upload submit', () => {
    expect(
      derivePlatPilotStage({
        uploadsSubmittedAt: '2026-01-01',
        invoiceSentAt: null,
        stripeInvoiceStatus: null,
        paidAt: null,
        workStartedAt: null,
        pages: [{ status: 'uploaded' }],
      })
    ).toBe('submitted')
  })

  it('shows paid queue after payment', () => {
    expect(
      derivePlatPilotStage({
        uploadsSubmittedAt: '2026-01-01',
        invoiceSentAt: '2026-01-02',
        stripeInvoiceStatus: 'paid',
        paidAt: '2026-01-03',
        workStartedAt: null,
        pages: [{ status: 'uploaded' }],
      })
    ).toBe('paid_queued')
  })

  it('returns to submitted after a voided invoice', () => {
    expect(
      derivePlatPilotStage({
        uploadsSubmittedAt: '2026-01-01',
        invoiceSentAt: null,
        stripeInvoiceStatus: 'void',
        paidAt: null,
        workStartedAt: null,
        pages: [{ status: 'uploaded' }],
      })
    ).toBe('submitted')
  })
})
