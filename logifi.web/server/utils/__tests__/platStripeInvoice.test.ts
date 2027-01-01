import { describe, expect, it, vi, beforeEach } from 'vitest'
import { markPlatInvoicePaid } from '../platStripeInvoice'

describe('markPlatInvoicePaid', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets paid_at when invoice matches', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ error: null })
    update.mockReturnValue({ eq })
    const service = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'req-1', stripe_invoice_id: 'inv_1', paid_at: null },
          error: null,
        }),
        update,
      })),
    }

    const ok = await markPlatInvoicePaid(service as never, 'req-1', 'inv_1')
    expect(ok).toBe(true)
    expect(update).toHaveBeenCalled()
  })
})