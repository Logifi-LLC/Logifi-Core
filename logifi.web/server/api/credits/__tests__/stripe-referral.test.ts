import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import handler from '../webhook/stripe.post'
import * as creditsPaymentUtils from '../../../utils/creditsPayment'
import * as referralUtils from '../../../utils/referrals'

const { constructEvent, listSessions } = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  listSessions: vi.fn(),
}))

vi.mock('../../../utils/stripeClient', () => ({
  getStripeClient: () => ({
    webhooks: { constructEvent },
    checkout: { sessions: { list: listSessions } },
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

vi.mock('h3', async () => {
  const actual = await vi.importActual<typeof import('h3')>('h3')
  return {
    ...actual,
    getHeader: () => 'sig',
    readRawBody: async () => 'raw',
    createError: (opts: { statusCode: number; statusMessage: string }) => {
      const error = new Error(opts.statusMessage) as Error & { statusCode: number }
      error.statusCode = opts.statusCode
      return error
    },
  }
})

describe('POST /api/credits/webhook/stripe referral hook', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
  })

  it('rewards the referrer when a Stripe credit purchase is newly granted', async () => {
    vi.mocked(creditsPaymentUtils.grantCreditsIdempotent).mockResolvedValue({
      credits: 35,
      granted: true,
    })

    await handler({} as H3Event)

    expect(referralUtils.rewardReferrerForPaidPurchase).toHaveBeenCalledWith(
      { role: 'service' },
      'buyer',
      'stripe'
    )
  })

  it('does not reward the referrer when the Stripe purchase was already granted', async () => {
    vi.mocked(creditsPaymentUtils.grantCreditsIdempotent).mockResolvedValue({
      credits: 35,
      granted: false,
    })

    await handler({} as H3Event)

    expect(referralUtils.rewardReferrerForPaidPurchase).not.toHaveBeenCalled()
  })
})

describe('POST /api/credits/webhook/stripe paid-only and refunds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(creditsPaymentUtils.grantCreditsIdempotent).mockResolvedValue({
      credits: 35,
      granted: true,
    })
    vi.mocked(creditsPaymentUtils.clawbackCreditsIdempotent).mockResolvedValue({
      credits: 10,
      debit: 25,
      clawed: true,
    })
  })

  it('does not grant on checkout.session.completed when payment_status is unpaid', async () => {
    constructEvent.mockReturnValue({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_unpaid',
          payment_status: 'unpaid',
          metadata: { userId: 'buyer', numberOfCredits: '25', purpose: 'digifi_credits' },
        },
      },
    })

    const result = await handler({} as H3Event)

    expect(result).toEqual({ received: true })
    expect(creditsPaymentUtils.grantCreditsIdempotent).not.toHaveBeenCalled()
    expect(referralUtils.rewardReferrerForPaidPurchase).not.toHaveBeenCalled()
  })

  it('grants on checkout.session.async_payment_succeeded when paid', async () => {
    constructEvent.mockReturnValue({
      type: 'checkout.session.async_payment_succeeded',
      data: {
        object: {
          id: 'cs_async',
          payment_status: 'paid',
          metadata: { userId: 'buyer', numberOfCredits: '25', purpose: 'digifi_credits' },
        },
      },
    })

    await handler({} as H3Event)

    expect(creditsPaymentUtils.grantCreditsIdempotent).toHaveBeenCalledWith(
      { role: 'service' },
      'buyer',
      25,
      expect.objectContaining({ referenceId: 'stripe:cs_async', paymentMethod: 'stripe' })
    )
  })

  it('debits on charge.refunded using checkout session metadata', async () => {
    constructEvent.mockReturnValue({
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_refunded',
          payment_intent: 'pi_1',
        },
      },
    })
    listSessions.mockResolvedValue({
      data: [
        {
          id: 'cs_test_1',
          payment_status: 'paid',
          metadata: { userId: 'buyer', numberOfCredits: '25', purpose: 'digifi_credits' },
        },
      ],
    })

    await handler({} as H3Event)

    expect(listSessions).toHaveBeenCalledWith({ payment_intent: 'pi_1', limit: 1 })
    expect(creditsPaymentUtils.clawbackCreditsIdempotent).toHaveBeenCalledWith(
      { role: 'service' },
      'buyer',
      25,
      expect.objectContaining({
        referenceId: 'stripe:refund:ch_refunded',
        paymentMethod: 'stripe',
      })
    )
    expect(creditsPaymentUtils.grantCreditsIdempotent).not.toHaveBeenCalled()
  })

  it('debits on charge.dispute.created using the charge id', async () => {
    constructEvent.mockReturnValue({
      type: 'charge.dispute.created',
      data: {
        object: {
          id: 'dp_1',
          charge: 'ch_disputed',
          payment_intent: 'pi_1',
        },
      },
    })
    listSessions.mockResolvedValue({
      data: [
        {
          id: 'cs_test_1',
          payment_status: 'paid',
          metadata: { userId: 'buyer', numberOfCredits: '25', purpose: 'digifi_credits' },
        },
      ],
    })

    await handler({} as H3Event)

    expect(creditsPaymentUtils.clawbackCreditsIdempotent).toHaveBeenCalledWith(
      { role: 'service' },
      'buyer',
      25,
      expect.objectContaining({ referenceId: 'stripe:refund:ch_disputed' })
    )
  })
})
