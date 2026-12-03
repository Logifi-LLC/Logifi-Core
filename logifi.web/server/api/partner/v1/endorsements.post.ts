import { defineEventHandler, getHeader, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { readPartnerPrincipal } from '../../../utils/partner/bearer'
import { applyPartnerEndorsement, type EndorsementWriteResult } from '../../../utils/partner/endorsementApply'
import { createSupabaseEndorsementStore } from '../../../utils/partner/endorsementDb'
import { parsePartnerEndorsements } from '../../../utils/partner/endorsementSchema'
import { PARTNER_BODY_LIMIT } from '../../../utils/partner/flightModel'
import { loadActiveRoster } from '../../../utils/partner/flightDb'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../utils/partner/http'
import { PARTNER_RATE_LIMITS, secondsUntilUtcMidnight } from '../../../utils/partner/rateBucket'
import { PARTNER_SCOPE_ENDORSEMENTS } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const ipRate = await allowPartnerRate(`flights:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.writePerMinute)
  if (!ipRate.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, ipRate.retryAfter)
  const length = Number(getHeader(event, 'content-length') || 0)
  if (Number.isFinite(length) && length > PARTNER_BODY_LIMIT) {
    return sendPartnerJson(event, 413, { error: 'invalid_request' })
  }

  const auth = await readPartnerPrincipal(
    partnerStore(),
    getHeader(event, 'authorization'),
    PARTNER_SCOPE_ENDORSEMENTS,
    new Date()
  )
  if (!auth.ok) return sendPartnerJson(event, auth.status, { error: auth.error })

  const now = new Date()
  const minute = await allowPartnerRate(`write:min:${auth.principal.connectionId}`, PARTNER_RATE_LIMITS.writePerMinute)
  if (!minute.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, minute.retryAfter)
  const day = await allowPartnerRate(
    `write:day:${auth.principal.connectionId}:${now.toISOString().slice(0, 10)}`,
    PARTNER_RATE_LIMITS.writePerDay,
    secondsUntilUtcMidnight(now)
  )
  if (!day.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, day.retryAfter)

  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  const body = await readBody(event)
  if (JSON.stringify(body ?? null).length > PARTNER_BODY_LIMIT) {
    return sendPartnerJson(event, 413, { error: 'invalid_request' })
  }
  const parsed = parsePartnerEndorsements(body)
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })

  const store = createSupabaseEndorsementStore(admin)
  const roster = await loadActiveRoster(admin, auth.principal.userId)
  const results: EndorsementWriteResult[] = []
  for (const endorsement of parsed.endorsements) {
    results.push(
      await applyPartnerEndorsement(
        store,
        { userId: auth.principal.userId, slug: auth.principal.slug },
        endorsement,
        roster
      )
    )
  }
  const batch = body != null && typeof body === 'object' && !Array.isArray(body) && 'endorsements' in body
  if (!batch) {
    const one = results[0]
    if (!one) return sendPartnerJson(event, 400, { error: 'invalid_request' })
    return sendPartnerJson(event, one.httpStatus, publicResult(one))
  }
  return sendPartnerJson(event, 200, { results: results.map(publicResult) })
})

function publicResult(result: EndorsementWriteResult): Record<string, unknown> {
  const { httpStatus: _httpStatus, ...rest } = result
  return rest as Record<string, unknown>
}
