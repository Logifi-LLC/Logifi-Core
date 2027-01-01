import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import type { Database } from '../../app/types/database'
import { getStripeClient } from './stripeClient'
import { loadPlatPeople } from './platPeople'

const INVOICE_DUE_DAYS = 7

async function findOrCreateStripeCustomer(
  stripe: Stripe,
  input: { email: string; name: string | null; userId: string }
): Promise<string> {
  const existing = await stripe.customers.list({ email: input.email, limit: 1 })
  const customer = existing.data[0]
  if (customer?.id) {
    return customer.id
  }
  const created = await stripe.customers.create({
    email: input.email,
    name: input.name ?? undefined,
    metadata: { logifiUserId: input.userId, purpose: 'plat_job' },
  })
  return created.id
}

export async function sendPlatStripeInvoice(
  service: SupabaseClient<Database>,
  input: {
    requestId: string
    amountCents: number
    memo?: string | null
  }
): Promise<{
  invoiceId: string
  status: string | null
  hostedInvoiceUrl: string | null
}> {
  const stripe = getStripeClient()
  if (!stripe) {
    throw createError({ statusCode: 503, statusMessage: 'Stripe is not configured' })
  }

  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid invoice amount' })
  }

  const { data: request, error } = await service
    .from('plat_requests')
    .select('id, user_id, upload_session_id, status')
    .eq('id', input.requestId)
    .eq('status', 'approved')
    .maybeSingle()

  if (error || !request?.upload_session_id) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }

  const people = await loadPlatPeople(service, [request.user_id])
  const person = people[request.user_id]
  const email = person?.email?.trim() ?? ''
  if (!email) {
    throw createError({ statusCode: 400, statusMessage: 'Pilot email is required for invoicing' })
  }

  const customerId = await findOrCreateStripeCustomer(stripe, {
    email,
    name: person?.name ?? null,
    userId: request.user_id,
  })

  const dueDate = Math.floor(Date.now() / 1000) + INVOICE_DUE_DAYS * 24 * 60 * 60
  const description =
    (input.memo?.trim() || 'Plat logbook digitization').slice(0, 500)

  const invoice = await stripe.invoices.create({
    customer: customerId,
    collection_method: 'send_invoice',
    days_until_due: INVOICE_DUE_DAYS,
    due_date: dueDate,
    metadata: {
      purpose: 'plat_job',
      platRequestId: request.id,
      logifiUserId: request.user_id,
    },
  })

  await stripe.invoiceItems.create({
    customer: customerId,
    invoice: invoice.id,
    amount: input.amountCents,
    currency: 'usd',
    description,
  })

  const finalized = await stripe.invoices.finalizeInvoice(invoice.id)
  const sent = await stripe.invoices.sendInvoice(finalized.id)

  const now = new Date().toISOString()
  const { error: updateError } = await service
    .from('plat_requests')
    .update({
      stripe_invoice_id: sent.id,
      stripe_invoice_status: sent.status,
      stripe_hosted_invoice_url: sent.hosted_invoice_url ?? null,
      invoice_amount_cents: input.amountCents,
      invoice_memo: input.memo?.trim() || null,
      invoice_sent_at: now,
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
}

export async function markPlatInvoicePaid(
  service: SupabaseClient<Database>,
  platRequestId: string,
  invoiceId: string
): Promise<boolean> {
  const { data: request } = await service
    .from('plat_requests')
    .select('id, stripe_invoice_id, paid_at')
    .eq('id', platRequestId)
    .maybeSingle()

  if (!request || request.stripe_invoice_id !== invoiceId) return false
  if (request.paid_at) return false

  const now = new Date().toISOString()
  const { error } = await service
    .from('plat_requests')
    .update({
      paid_at: now,
      stripe_invoice_status: 'paid',
      updated_at: now,
    })
    .eq('id', platRequestId)

  return !error
}