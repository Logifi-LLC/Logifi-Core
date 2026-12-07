import { defineEventHandler, getHeader, readBody } from 'h3'
import { getUserIdFromEvent } from '../../../utils/supabase'
import { PARTNER_RATE_LIMITS } from '../../../utils/partner/rateBucket'
import {
  allowPartnerRate,
  partnerStore,
  requestIp,
  sendPartnerJson,
} from '../../../utils/partner/http'
import { partnerIssuer } from '../../../utils/partner/oauthMeta'
import { completeAuthorize, parseAuthorizeQuery } from '../../../utils/partner/protocol'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) return sendPartnerJson(event, 401, { error: 'invalid_request' })

  const ipRate = await allowPartnerRate(`authorize:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.authorizeIp)
  if (!ipRate.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, ipRate.retryAfter)
  const userRate = await allowPartnerRate(`authorize:user:${userId}`, PARTNER_RATE_LIMITS.authorizeUser)
  if (!userRate.allowed) {
    return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, userRate.retryAfter)
  }

  const body = (await readBody(event)) as Record<string, unknown> | null
  const record = body && typeof body === 'object' ? body : {}
  const parsed = parseAuthorizeQuery({
    clientId: record.client_id,
    redirectUri: record.redirect_uri,
    responseType: record.response_type,
    state: record.state,
    scope: record.scope,
    codeChallenge: record.code_challenge,
    codeChallengeMethod: record.code_challenge_method,
    resource: record.resource,
  })
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })

  const clientRate = await allowPartnerRate(
    `authorize:client:${parsed.query.clientId}`,
    PARTNER_RATE_LIMITS.authorizeClient
  )
  if (!clientRate.allowed) {
    return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, clientRate.retryAfter)
  }

  const decision = record.decision === 'deny' ? 'deny' : record.decision === 'allow' ? 'allow' : null
  if (!decision) return sendPartnerJson(event, 400, { error: 'invalid_request' })

  const outcome = await completeAuthorize(partnerStore(), {
    userId,
    query: parsed.query,
    decision,
    now: new Date(),
    issuer: partnerIssuer(getHeader(event, 'host')),
  })
  if (outcome.kind === 'error_page') return sendPartnerJson(event, 400, { error: 'invalid_request' })
  return sendPartnerJson(event, 200, { redirectTo: outcome.location })
})
