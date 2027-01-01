import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import handler from '../webhook/stripe.post'
import * as creditsPaymentUtils from '../../../utils/creditsPayment'
import * as platInvoice from '../../../utils/platStripeInvoice'

const { constructEvent } = vi.hoisted(() => ({
  constructEvent: vi.fn(),
}))

vi.mock('../../../utils/stripeClient', () => ({
  getStripeClient: () => ({
    webhooks: { constructEvent },
    checkout: { sessions: { list: vi.fn() } },
  }),
}))

vi.mock('../../../utils/stripeEnv', () => ({
  getStripeEnv: () => ({ webhookSecret: 'whsec_test' }),
}))

vi.mock('../../../utils/supabaseService', () => ({
  getSupabaseServiceClient: () => ({ role: 'service' }),
}))

vi.mock('../../../utils/creditsPayment', () => ({
  grantCreditsIdempotent: vi.fn(),
  clawbackCreditsIdempotent: vi.fn(),
}))

vi.mock('../../../utils/referrals', () => ({
  rewardReferrerForPaidPurchase: vi.fn(async () => ({ granted: true })),
}))

vi.mock('../../../utils/platStripeInvoice', () => ({
  markPlatInvoicePaid: vi.fn(),
  markPlatInvoiceVoided: vi.fn(),
  markPlatInvoiceUncollectible: vi.fn(),
}))

vi.mock('h3', async () => {
  const actual = await vi.importActual<typeof import('h3')>('h3')
  return {
    ...actual,
    getHeader: () => 'sig',
    readRawBody: async () => 'raw-body',
    createError: (opts: { statusCode: number; statusMessage: string }) => {
      const error = new Error(opts.statusMessage) as Error & { statusCode: number }
      error.statusCode = opts.statusCode
      return error
    },
  }
})

describe('POST /api/credits/webhook/stripe Plat invoices', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('marks a Plat job paid from invoice.paid metadata and invoice id', async () => {
    constructEvent.mockReturnValue({
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_plat_1',
          metadata: { purpose: 'plat_job', platRequestId: 'req-1' },
        },
      },
    })
    vi.mocked(platInvoice.markPlatInvoicePaid).mockResolvedValue('paid')

    const result = await handler({} as H3Event)

    expect(constructEvent).toHaveBeenCalledWith('raw-body', 'sig', 'whsec_test')
    expect(platInvoice.markPlatInvoicePaid).toHaveBeenCalledWith(
      { role: 'service' },
      { platRequestId: 'req-1', invoiceId: 'in_plat_1', purpose: 'plat_job' }
    )
    expect(result).toEqual({ received: true })
    expect(creditsPaymentUtils.grantCreditsIdempotent).not.toHaveBeenCalled()
  })

  it('returns success on an invoice.paid replay', async () => {
    constructEvent.mockReturnValue({
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_plat_1',
          metadata: { purpose: 'plat_job', platRequestId: 'req-1' },
        },
      },
    })
    vi.mocked(platInvoice.markPlatInvoicePaid).mockResolvedValue('already_paid')

    await expect(handler({} as H3Event)).resolves.toEqual({ received: true })
  })

  it('returns 500 when marking a Plat invoice paid fails so Stripe retries', async () => {
    constructEvent.mockReturnValue({
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_plat_1',
          metadata: { purpose: 'plat_job', platRequestId: 'req-1' },
        },
      },
    })
    vi.mocked(platInvoice.markPlatInvoicePaid).mockRejectedValue(new Error('db down'))

    await expect(handler({} as H3Event)).rejects.toMatchObject({ statusCode: 500 })
  })

  it('still grants Digifi credits on checkout.session.completed', async () => {
    constructEvent.mockReturnValue({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_1',
          payment_status: 'paid',
          metadata: { userId: 'buyer', numberOfCredits: '25', purpose: 'digifi_credits' },
        },
      },
    })
    vi.mocked(creditsPaymentUtils.grantCreditsIdempotent).mockResolvedValue({
      credits: 35,
      granted: true,
    })

    await handler({} as H3Event)

    expect(creditsPaymentUtils.grantCreditsIdempotent).toHaveBeenCalled()
    expect(platInvoice.markPlatInvoicePaid).not.toHaveBeenCalled()
  })

  it('handles invoice.voided for a Plat job', async () => {
    constructEvent.mockReturnValue({
      type: 'invoice.voided',
      data: {
        object: {
          id: 'in_plat_1',
          metadata: { purpose: 'plat_job', platRequestId: 'req-1' },
        },
      },
    })
    vi.mocked(platInvoice.markPlatInvoiceVoided).mockResolvedValue('voided')

    await handler({} as H3Event)

    expect(platInvoice.markPlatInvoiceVoided).toHaveBeenCalledWith(
      { role: 'service' },
      { platRequestId: 'req-1', invoiceId: 'in_plat_1', purpose: 'plat_job' }
    )
  })
})
