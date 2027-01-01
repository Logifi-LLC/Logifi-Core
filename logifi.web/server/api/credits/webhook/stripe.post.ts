import { createError, defineEventHandler, getHeader, readRawBody } from 'h3'
import type Stripe from 'stripe'
import { getStripeClient } from '../../../utils/stripeClient'
import { getStripeEnv } from '../../../utils/stripeEnv'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { clawbackCreditsIdempotent, grantCreditsIdempotent } from '../../../utils/creditsPayment'
import { rewardReferrerForPaidPurchase } from '../../../utils/referrals'
import {
  markPlatInvoicePaid,
  markPlatInvoiceUncollectible,
  markPlatInvoiceVoided,
} from '../../../utils/platStripeInvoice'
import { reportPilotImpactHttpFailure } from '../../../utils/sentryPilotImpact'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../../app/types/database'

type ServiceClient = SupabaseClient<Database>

export type StripeCheckoutSessionLike = {
  id: string
  payment_status?: string | null
  metadata?: Record<string, string> | null
}

export async function fulfillStripeCredits(
  service: ServiceClient,
  session: StripeCheckoutSessionLike
): Promise<{ skipped: boolean; granted: boolean }> {
  if (session.payment_status !== 'paid') {
    return { skipped: true, granted: false }
  }

  const userId = session.metadata?.userId
  const numberOfCredits = Number.parseInt(session.metadata?.numberOfCredits ?? '', 10)
  const purpose = session.metadata?.purpose

  if (purpose !== 'digifi_credits' || !userId || !Number.isInteger(numberOfCredits) || numberOfCredits <= 0) {
    return { skipped: true, granted: false }
  }

  let result
  try {
    result = await grantCreditsIdempotent(service, userId, numberOfCredits, {
      referenceId: `stripe:${session.id}`,
      paymentMethod: 'stripe',
      description: `Purchased ${numberOfCredits} credits (Stripe)`,
    })
  } catch (err) {
    console.error('[stripe] credit grant failed:', err)
    reportPilotImpactHttpFailure('payments', 'Stripe webhook credit grant failed', 500, userId)
    throw createError({ statusCode: 500, statusMessage: 'Could not grant credits' })
  }

  if (result.granted) {
    try {
      await rewardReferrerForPaidPurchase(service, userId, 'stripe')
    } catch (err) {
      console.error('[referrals] referrer reward failed:', err)
    }
  }

  return { skipped: false, granted: result.granted }
}

function paymentIntentIdOf(
  value: string | { id?: string } | null | undefined
): string | null {
  if (!value) return null
  return typeof value === 'string' ? value : value.id ?? null
}

function chargeIdOf(value: string | { id?: string } | null | undefined): string | null {
  if (!value) return null
  return typeof value === 'string' ? value : value.id ?? null
}

async function lookupCheckoutSessionForPaymentIntent(
  stripe: Stripe,
  paymentIntentId: string | null
): Promise<StripeCheckoutSessionLike | null> {
  if (!paymentIntentId) return null
  const sessions = await stripe.checkout.sessions.list({
    payment_intent: paymentIntentId,
    limit: 1,
  })
  const session = sessions.data[0]
  if (!session) return null
  return {
    id: session.id,
    payment_status: session.payment_status,
    metadata: session.metadata,
  }
}

async function clawbackStripeCredits(
  service: ServiceClient,
  session: StripeCheckoutSessionLike,
  chargeId: string
): Promise<void> {
  const userId = session.metadata?.userId
  const numberOfCredits = Number.parseInt(session.metadata?.numberOfCredits ?? '', 10)
  const purpose = session.metadata?.purpose

  if (purpose !== 'digifi_credits' || !userId || !Number.isInteger(numberOfCredits) || numberOfCredits <= 0) {
    return
  }

  try {
    await clawbackCreditsIdempotent(service, userId, numberOfCredits, {
      referenceId: `stripe:refund:${chargeId}`,
      paymentMethod: 'stripe',
      description: `Refunded ${numberOfCredits} credits (Stripe)`,
    })
  } catch (err) {
    console.error('[stripe] credit refund clawback failed:', err)
    reportPilotImpactHttpFailure('payments', 'Stripe webhook credit refund failed', 500, userId)
    throw createError({ statusCode: 500, statusMessage: 'Could not reverse credits' })
  }
}

export default defineEventHandler(async (event) => {
  const stripe = getStripeClient()
  const { webhookSecret } = getStripeEnv()
  if (!stripe || !webhookSecret) {
    throw createError({ statusCode: 503, statusMessage: 'Stripe webhook is not configured' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Credits service is not configured' })
  }

  const signature = getHeader(event, 'stripe-signature')
  if (!signature) {
    throw createError({ statusCode: 400, statusMessage: 'Missing Stripe signature' })
  }

  const rawBody = await readRawBody(event)
  if (!rawBody) {
    throw createError({ statusCode: 400, statusMessage: 'Missing webhook body' })
  }

  let stripeEvent
  try {
    stripeEvent = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'invalid signature'
    console.error('[stripe] webhook signature verification failed:', message)
    throw createError({ statusCode: 400, statusMessage: 'Invalid Stripe signature' })
  }

  if (
    stripeEvent.type === 'invoice.paid' ||
    stripeEvent.type === 'invoice.voided' ||
    stripeEvent.type === 'invoice.marked_uncollectible'
  ) {
    const invoice = stripeEvent.data.object as Stripe.Invoice
    const purpose = invoice.metadata?.purpose
    const platRequestId = invoice.metadata?.platRequestId
    if (purpose === 'plat_job' && platRequestId && invoice.id) {
      const match = { platRequestId, invoiceId: invoice.id, purpose }
      try {
        if (stripeEvent.type === 'invoice.paid') {
          await markPlatInvoicePaid(service, match)
        } else if (stripeEvent.type === 'invoice.voided') {
          await markPlatInvoiceVoided(service, match)
        } else {
          await markPlatInvoiceUncollectible(service, match)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'invoice update failed'
        console.error('[stripe] Plat invoice webhook failed:', message)
        throw createError({ statusCode: 500, statusMessage: 'Could not update Plat invoice' })
      }
    }
  }

  if (stripeEvent.type === 'checkout.session.completed') {
    const session = stripeEvent.data.object
    await fulfillStripeCredits(service, session)
  }

  if (stripeEvent.type === 'checkout.session.async_payment_succeeded') {
    const session = stripeEvent.data.object
    await fulfillStripeCredits(service, session)
  }

  if (stripeEvent.type === 'charge.refunded') {
    const charge = stripeEvent.data.object
    const session = await lookupCheckoutSessionForPaymentIntent(
      stripe,
      paymentIntentIdOf(charge.payment_intent)
    )
    if (session) {
      await clawbackStripeCredits(service, session, charge.id)
    }
  }

  if (stripeEvent.type === 'charge.dispute.created') {
    const dispute = stripeEvent.data.object
    const chargeId = chargeIdOf(dispute.charge)
    if (chargeId) {
      const session = await lookupCheckoutSessionForPaymentIntent(
        stripe,
        paymentIntentIdOf(dispute.payment_intent)
      )
      if (session) {
        await clawbackStripeCredits(service, session, chargeId)
      }
    }
  }

  return { received: true }
})
