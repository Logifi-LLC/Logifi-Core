import { defineEventHandler, getHeader, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { partnerFlightLookup } from '../../../../utils/partner/flightApply'
import { createSupabaseFlightStore } from '../../../../utils/partner/flightDb'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../../utils/partner/http'
import { readPartnerPrincipal } from '../../../../utils/partner/bearer'
import { PARTNER_RATE_LIMITS } from '../../../../utils/partner/rateBucket'
import { PARTNER_SCOPE_FLIGHTS } from '../../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const ipRate = await allowPartnerRate(`flights:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.writePerMinute)
  if (!ipRate.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, ipRate.retryAfter)

  const auth = await readPartnerPrincipal(
    partnerStore(),
    getHeader(event, 'authorization'),
    PARTNER_SCOPE_FLIGHTS,
    new Date()
  )
  if (!auth.ok) return sendPartnerJson(event, auth.status, { error: auth.error })
  const minute = await allowPartnerRate(
    `write:min:${auth.principal.connectionId}`,
    PARTNER_RATE_LIMITS.writePerMinute
  )
  if (!minute.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, minute.retryAfter)

  const externalId = decodeExternalId(getRouterParam(event, 'externalId'))
  if (!externalId) return sendPartnerJson(event, 400, { error: 'invalid_request' })

  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })

  const store = createSupabaseFlightStore(admin)
  const source = `partner:${auth.principal.slug}`
  const entry = await store.findExact(auth.principal.userId, source, externalId)
  const review = await store.findLatestReview(auth.principal.userId, auth.principal.partnerAppId, externalId)
  const body = partnerFlightLookup(externalId, entry, review)
  if (!body) return sendPartnerJson(event, 404, { error: 'not_found' })
  return sendPartnerJson(event, 200, body as Record<string, unknown>)
})

function decodeExternalId(value: string | undefined): string | null {
  if (!value) return null
  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return null
  }
  const trimmed = decoded.trim()
  if (!trimmed || trimmed.length > 128 || trimmed.includes('/') || trimmed.includes('\\')) return null
  return trimmed
}
