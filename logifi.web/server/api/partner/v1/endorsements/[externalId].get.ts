import { defineEventHandler, getHeader, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { readPartnerPrincipal } from '../../../../utils/partner/bearer'
import { createSupabaseEndorsementStore } from '../../../../utils/partner/endorsementDb'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../../utils/partner/http'
import { PARTNER_RATE_LIMITS } from '../../../../utils/partner/rateBucket'
import { PARTNER_SCOPE_ENDORSEMENTS } from '../../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const ipRate = await allowPartnerRate(`flights:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.writePerMinute)
  if (!ipRate.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, ipRate.retryAfter)
  const auth = await readPartnerPrincipal(
    partnerStore(),
    getHeader(event, 'authorization'),
    PARTNER_SCOPE_ENDORSEMENTS,
    new Date()
  )
  if (!auth.ok) return sendPartnerJson(event, auth.status, { error: auth.error })
  const minute = await allowPartnerRate(`write:min:${auth.principal.connectionId}`, PARTNER_RATE_LIMITS.writePerMinute)
  if (!minute.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, minute.retryAfter)

  const externalId = decodeExternalId(getRouterParam(event, 'externalId'))
  if (!externalId) return sendPartnerJson(event, 400, { error: 'invalid_request' })
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })

  const row = await createSupabaseEndorsementStore(admin).findExact(
    auth.principal.userId,
    `partner:${auth.principal.slug}`,
    externalId
  )
  if (!row) return sendPartnerJson(event, 404, { error: 'not_found' })
  return sendPartnerJson(event, 200, { externalId, endorsementId: row.id, status: row.status })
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
