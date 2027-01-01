import { createError, defineEventHandler, readBody } from 'h3'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { sendPlatStripeInvoice } from '../../../../utils/platStripeInvoice'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { requestId?: string; amountCents?: unknown; memo?: unknown }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!requestId) {
    throw createError({ statusCode: 400, statusMessage: 'requestId is required' })
  }

  const amountCents = Number(body.amountCents)
  const memo = typeof body.memo === 'string' ? body.memo : null

  const invoice = await sendPlatStripeInvoice(service, { requestId, amountCents, memo })
  return { ok: true as const, invoice }
})