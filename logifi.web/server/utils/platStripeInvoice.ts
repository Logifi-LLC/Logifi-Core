import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import type { Database } from '../../app/types/database'
import { getStripeClient } from './stripeClient'
import { loadPlatPeople } from './platPeople'

const INVOICE_DUE_DAYS = 7
export const PLAT_INVOICE_MIN_CENTS = 50
export const PLAT_INVOICE_MAX_CENTS = 1_000_000
const CLAIM_STALE_MS = 2 * 60 * 1000

type Service = SupabaseClient<Database>

export type PlatInvoiceMatch = {
  platRequestId: string
  invoiceId: string
  purpose: string | null | undefined
}

export function parsePlatInvoiceAmountCents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < PLAT_INVOICE_MIN_CENTS || value > PLAT_INVOICE_MAX_CENTS) return null
  return value
}

function stripeErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Stripe request failed'
}

async function findOrCreateStripeCustomer(
  stripe: Stripe,
  input: { email: string; name: string | null; userId: string }
): Promise<string> {
  const existing = await stripe.customers.list({ email: input.email, limit: 10 })
  const reusable = existing.data.find((customer) => {
    const owner = customer.metadata?.logifiUserId
    return !owner || owner === input.userId
  })
  if (reusable?.id) return reusable.id

  const created = await stripe.customers.create(
    {
      email: input.email,
      name: input.name ?? undefined,
      metadata: { logifiUserId: input.userId, purpose: 'plat_job' },
    },
    { idempotencyKey: `plat-customer-${input.userId}` }
  )
  return created.id
}

async function releaseInvoiceClaim(service: Service, requestId: string): Promise<void> {
  await service
    .from('plat_requests')
    .update({ invoice_claimed_at: null, updated_at: new Date().toISOString() })
    .eq('id', requestId)
}

export async function sendPlatStripeInvoice(
  service: Service,
  input: {
    requestId: string
    amountCents: number
    memo?: string | null
  }
): Promise<{
  invoiceId: string
  status: string | null
  hostedInvoiceUrl: string | null
  alreadySent?: boolean
}> {
  const stripe = getStripeClient()
  if (!stripe) {
    throw createError({ statusCode: 503, statusMessage: 'Stripe is not configured' })
  }

  const amountCents = parsePlatInvoiceAmountCents(input.amountCents)
  if (amountCents == null) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invoice amount must be a whole number of cents between 50 and 1000000',
    })
  }

  const { data: request, error } = await service
    .from('plat_requests')
    .select(
      'id, user_id, upload_session_id, status, stripe_invoice_id, stripe_invoice_status, stripe_hosted_invoice_url, invoice_sent_at, invoice_claimed_at, invoice_attempt, paid_at'
    )
    .eq('id', input.requestId)
    .eq('status', 'approved')
    .maybeSingle()

  if (error || !request?.upload_session_id) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }
  if (request.paid_at) {
    throw createError({ statusCode: 409, statusMessage: 'This job is already paid' })
  }

  const { data: session } = await service
    .from('plat_upload_sessions')
    .select('uploads_submitted_at')
    .eq('id', request.upload_session_id)
    .maybeSingle()
  if (!session?.uploads_submitted_at) {
    throw createError({ statusCode: 409, statusMessage: 'Pilot has not submitted pages yet' })
  }

  if (
    request.stripe_invoice_id &&
    request.stripe_invoice_status !== 'void' &&
    request.invoice_sent_at
  ) {
    return {
      invoiceId: request.stripe_invoice_id,
      status: request.stripe_invoice_status,
      hostedInvoiceUrl: request.stripe_hosted_invoice_url,
      alreadySent: true,
    }
  }

  const claimedAt = request.invoice_claimed_at ? Date.parse(request.invoice_claimed_at) : NaN
  if (Number.isFinite(claimedAt) && Date.now() - claimedAt < CLAIM_STALE_MS && !request.stripe_invoice_id) {
    throw createError({ statusCode: 409, statusMessage: 'Invoice is already being sent' })
  }

  const now = new Date().toISOString()
  const staleBefore = new Date(Date.now() - CLAIM_STALE_MS).toISOString()
  const nextAttempt =
    request.stripe_invoice_status === 'void' ? (request.invoice_attempt ?? 0) + 1 : Math.max(request.invoice_attempt ?? 0, 1)

  const { data: claimed, error: claimError } = await service
    .from('plat_requests')
    .update({
      invoice_claimed_at: now,
      invoice_attempt: nextAttempt,
      updated_at: now,
    })
    .eq('id', request.id)
    .is('paid_at', null)
    .or(`invoice_claimed_at.is.null,invoice_claimed_at.lt."${staleBefore}"`)
    .select('id, invoice_attempt')
    .maybeSingle()

  if (claimError || !claimed) {
    throw createError({ statusCode: 409, statusMessage: 'Invoice is already being sent' })
  }

  const people = await loadPlatPeople(service, [request.user_id])
  const person = people[request.user_id]
  const email = person?.email?.trim() ?? ''
  if (!email) {
    await releaseInvoiceClaim(service, request.id)
    throw createError({ statusCode: 400, statusMessage: 'Pilot email is required for invoicing' })
  }

  const attempt = claimed.invoice_attempt ?? nextAttempt
  const memo = (input.memo?.trim() || 'Plat logbook digitization').slice(0, 500)

  try {
    if (request.stripe_invoice_id && request.stripe_invoice_status !== 'void') {
      const existing = await stripe.invoices.retrieve(request.stripe_invoice_id)
      if (existing.status === 'open' || existing.status === 'paid') {
        await service
          .from('plat_requests')
          .update({
            stripe_invoice_status: existing.status,
            stripe_hosted_invoice_url: existing.hosted_invoice_url ?? null,
            invoice_sent_at: request.invoice_sent_at ?? now,
            invoice_claimed_at: null,
            updated_at: now,
          })
          .eq('id', request.id)
        return {
          invoiceId: existing.id,
          status: existing.status,
          hostedInvoiceUrl: existing.hosted_invoice_url ?? null,
          alreadySent: true,
        }
      }
    }

    const customerId = await findOrCreateStripeCustomer(stripe, {
      email,
      name: person?.name ?? null,
      userId: request.user_id,
    })

    const invoice = await stripe.invoices.create(
      {
        customer: customerId,
        collection_method: 'send_invoice',
        days_until_due: INVOICE_DUE_DAYS,
        auto_advance: false,
        pending_invoice_items_behavior: 'exclude',
        metadata: {
          purpose: 'plat_job',
          platRequestId: request.id,
          logifiUserId: request.user_id,
        },
      },
      { idempotencyKey: `plat-invoice-${request.id}-${attempt}` }
    )

    await service
      .from('plat_requests')
      .update({
        stripe_invoice_id: invoice.id,
        stripe_invoice_status: invoice.status,
        invoice_amount_cents: amountCents,
        invoice_memo: input.memo?.trim() || null,
        updated_at: now,
      })
      .eq('id', request.id)

    await stripe.invoiceItems.create(
      {
        customer: customerId,
        invoice: invoice.id,
        amount: amountCents,
        currency: 'usd',
        description: memo,
      },
      { idempotencyKey: `plat-invoice-item-${request.id}-${attempt}` }
    )

    const finalized = await stripe.invoices.finalizeInvoice(invoice.id, undefined, {
      idempotencyKey: `plat-invoice-finalize-${invoice.id}`,
    })
    const sent = await stripe.invoices.sendInvoice(finalized.id, undefined, {
      idempotencyKey: `plat-invoice-send-${invoice.id}`,
    })

    const { error: updateError } = await service
      .from('plat_requests')
      .update({
        stripe_invoice_id: sent.id,
        stripe_invoice_status: sent.status,
        stripe_hosted_invoice_url: sent.hosted_invoice_url ?? null,
        invoice_amount_cents: amountCents,
        invoice_memo: input.memo?.trim() || null,
        invoice_sent_at: now,
        invoice_claimed_at: null,
        updated_at: now,
      })
      .eq('id', request.id)

    if (updateError) {
      console.error('[plat-invoice] db update failed:', updateError.message)
      throw createError({ statusCode: 500, statusMessage: 'Could not save invoice' })
    }

    return {
      invoiceId: sent.id,
      status: sent.status,
      hostedInvoiceUrl: sent.hosted_invoice_url ?? null,
    }
  } catch (err) {
    await releaseInvoiceClaim(service, request.id)
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    console.error('[plat-invoice] Stripe invoice failed:', stripeErrorMessage(err))
    throw createError({ statusCode: 502, statusMessage: 'Could not send invoice' })
  }
}

async function loadMatchedRequest(service: Service, input: PlatInvoiceMatch) {
  if (input.purpose !== 'plat_job' || !input.platRequestId || !input.invoiceId) {
    return null
  }
  const { data, error } = await service
    .from('plat_requests')
    .select('id, stripe_invoice_id, stripe_invoice_status, paid_at, invoice_sent_at')
    .eq('id', input.platRequestId)
    .maybeSingle()
  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat invoice' })
  }
  if (!data || data.stripe_invoice_id !== input.invoiceId) return null
  return data
}

export async function markPlatInvoicePaid(
  service: Service,
  input: PlatInvoiceMatch
): Promise<'paid' | 'already_paid' | 'ignored'> {
  const request = await loadMatchedRequest(service, input)
  if (!request) return 'ignored'
  if (request.paid_at) return 'already_paid'

  const now = new Date().toISOString()
  const { data, error } = await service
    .from('plat_requests')
    .update({
      paid_at: now,
      stripe_invoice_status: 'paid',
      updated_at: now,
    })
    .eq('id', request.id)
    .eq('stripe_invoice_id', input.invoiceId)
    .is('paid_at', null)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('[plat-invoice] paid update failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not mark Plat invoice paid' })
  }
  return data ? 'paid' : 'already_paid'
}

export async function markPlatInvoiceVoided(
  service: Service,
  input: PlatInvoiceMatch
): Promise<'voided' | 'ignored'> {
  const request = await loadMatchedRequest(service, input)
  if (!request) return 'ignored'
  if (request.paid_at) return 'ignored'

  const now = new Date().toISOString()
  const { error } = await service
    .from('plat_requests')
    .update({
      stripe_invoice_id: null,
      stripe_invoice_status: 'void',
      stripe_hosted_invoice_url: null,
      invoice_sent_at: null,
      invoice_claimed_at: null,
      updated_at: now,
    })
    .eq('id', request.id)
    .eq('stripe_invoice_id', input.invoiceId)
    .is('paid_at', null)

  if (error) {
    console.error('[plat-invoice] void update failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not record voided Plat invoice' })
  }
  return 'voided'
}

export async function markPlatInvoiceUncollectible(
  service: Service,
  input: PlatInvoiceMatch
): Promise<'uncollectible' | 'ignored'> {
  const request = await loadMatchedRequest(service, input)
  if (!request) return 'ignored'
  if (request.paid_at) return 'ignored'

  const now = new Date().toISOString()
  const { error } = await service
    .from('plat_requests')
    .update({
      stripe_invoice_status: 'uncollectible',
      updated_at: now,
    })
    .eq('id', request.id)
    .eq('stripe_invoice_id', input.invoiceId)
    .is('paid_at', null)

  if (error) {
    console.error('[plat-invoice] uncollectible update failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not record uncollectible Plat invoice' })
  }
  return 'uncollectible'
}

export async function voidOpenPlatInvoice(
  service: Service,
  requestId: string
): Promise<void> {
  const stripe = getStripeClient()
  const { data: request } = await service
    .from('plat_requests')
    .select('id, stripe_invoice_id, stripe_invoice_status, paid_at')
    .eq('id', requestId)
    .maybeSingle()
  if (!request?.stripe_invoice_id || request.paid_at) return
  if (!stripe) {
    throw createError({ statusCode: 503, statusMessage: 'Stripe is not configured' })
  }

  try {
    const invoice = await stripe.invoices.retrieve(request.stripe_invoice_id)
    if (invoice.status === 'draft') {
      await stripe.invoices.del(invoice.id)
    } else if (invoice.status === 'open' || invoice.status === 'uncollectible') {
      await stripe.invoices.voidInvoice(invoice.id)
    } else if (invoice.status === 'paid') {
      throw createError({ statusCode: 409, statusMessage: 'Paid invoices cannot be closed unpaid' })
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    console.error('[plat-invoice] could not void invoice:', stripeErrorMessage(err))
    throw createError({ statusCode: 502, statusMessage: 'Could not void the open invoice' })
  }

  await markPlatInvoiceVoided(service, {
    platRequestId: request.id,
    invoiceId: request.stripe_invoice_id,
    purpose: 'plat_job',
  })
}
