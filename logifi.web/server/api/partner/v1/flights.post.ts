import { defineEventHandler, getHeader, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { applyPartnerFlight } from '../../../utils/partner/flightApply'
import { createSupabaseFlightStore, loadActiveRoster } from '../../../utils/partner/flightDb'
import { PARTNER_BODY_LIMIT } from '../../../utils/partner/flightModel'
import { parsePartnerFlights } from '../../../utils/partner/flightSchema'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../utils/partner/http'
import { readPartnerPrincipal } from '../../../utils/partner/bearer'
import { PartnerHashUnreadError } from '../../../utils/partner/flightStore'
import { PARTNER_RATE_LIMITS, secondsUntilUtcMidnight } from '../../../utils/partner/rateBucket'
import { PARTNER_SCOPE_FLIGHTS } from '../../../utils/partner/scopes'
import type { FlightWriteResult } from '../../../utils/partner/flightApply'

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
    PARTNER_SCOPE_FLIGHTS,
    new Date()
  )
  if (!auth.ok) return sendPartnerJson(event, auth.status, { error: auth.error })

  const minute = await allowPartnerRate(
    `write:min:${auth.principal.connectionId}`,
    PARTNER_RATE_LIMITS.writePerMinute
  )
  if (!minute.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, minute.retryAfter)
  const now = new Date()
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
  const parsed = parsePartnerFlights(body)
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })

  const store = createSupabaseFlightStore(admin)
  const roster = await loadActiveRoster(admin, auth.principal.userId)
  const results: FlightWriteResult[] = []
  try {
    for (const flight of parsed.flights) {
      results.push(
        await applyPartnerFlight(
          store,
          {
            userId: auth.principal.userId,
            partnerAppId: auth.principal.partnerAppId,
            connectionId: auth.principal.connectionId,
            slug: auth.principal.slug,
            now,
          },
          flight,
          roster
        )
      )
    }
  } catch (error) {
    if (error instanceof PartnerHashUnreadError) return sendPartnerJson(event, 500, { error: 'unavailable' })
    throw error
  }

  const batch = body != null && typeof body === 'object' && !Array.isArray(body) && 'flights' in body
  if (!batch) {
    const one = results[0]
    if (!one) return sendPartnerJson(event, 400, { error: 'invalid_request' })
    return sendPartnerJson(event, one.httpStatus, publicResult(one))
  }
  return sendPartnerJson(event, 200, { results: results.map(publicResult) })
})

function publicResult(result: FlightWriteResult): Record<string, unknown> {
  const { httpStatus: _httpStatus, ...rest } = result
  return rest as Record<string, unknown>
}
