import { defineEventHandler, getQuery, sendRedirect } from 'h3'
import { getUserIdFromEvent } from '../../../utils/supabase'
import { PARTNER_RATE_LIMITS } from '../../../utils/partner/rateBucket'
import {
  allowPartnerRate,
  partnerErrorHtml,
  partnerStore,
  requestIp,
  sendPartnerHtml,
  sendPartnerJson,
  wantsJson,
} from '../../../utils/partner/http'
import { describeConsent, parseAuthorizeQuery } from '../../../utils/partner/protocol'

export default defineEventHandler(async (event) => {
  const ipRate = await allowPartnerRate(`authorize:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.authorizeIp)
  if (!ipRate.allowed) return reject(event, 429, ipRate.retryAfter)

  const query = getQuery(event)
  const parsed = parseAuthorizeQuery({
    clientId: query.client_id,
    redirectUri: query.redirect_uri,
    responseType: query.response_type,
    state: query.state,
    scope: query.scope,
    codeChallenge: query.code_challenge,
    codeChallengeMethod: query.code_challenge_method,
    resource: query.resource,
  })
  if (!parsed.ok) return reject(event, 400)

  const clientRate = await allowPartnerRate(
    `authorize:client:${parsed.query.clientId}`,
    PARTNER_RATE_LIMITS.authorizeClient
  )
  if (!clientRate.allowed) return reject(event, 429, clientRate.retryAfter)

  const store = partnerStore()
  if (wantsJson(event)) {
    const userId = await getUserIdFromEvent(event)
    if (!userId) return sendPartnerJson(event, 401, { error: 'invalid_request' })
    const userRate = await allowPartnerRate(`authorize:user:${userId}`, PARTNER_RATE_LIMITS.authorizeUser)
    if (!userRate.allowed) return reject(event, 429, userRate.retryAfter)
    const consent = await describeConsent(store, parsed.query)
    if (!consent) return sendPartnerJson(event, 400, { error: 'invalid_request' })
    return sendPartnerJson(event, 200, { name: consent.name, scope: consent.scope })
  }

  const app = await store.getAppByClientId(parsed.query.clientId)
  if (!app || app.status !== 'active' || !app.redirectUris.includes(parsed.query.redirectUri)) {
    return reject(event, 400)
  }

  const params = new URLSearchParams()
  params.set('client_id', parsed.query.clientId)
  params.set('redirect_uri', parsed.query.redirectUri)
  params.set('response_type', 'code')
  params.set('state', parsed.query.state)
  if (parsed.query.scope) params.set('scope', parsed.query.scope)
  if (parsed.query.codeChallenge) params.set('code_challenge', parsed.query.codeChallenge)
  if (query.code_challenge_method === 'S256') params.set('code_challenge_method', 'S256')
  if (parsed.query.resource) params.set('resource', parsed.query.resource)
  return sendRedirect(event, `/partner/consent?${params.toString()}`, 302)
})

function reject(event: Parameters<typeof sendPartnerHtml>[0], status: number, retryAfter?: number) {
  if (wantsJson(event)) {
    return sendPartnerJson(
      event,
      status,
      { error: status === 429 ? 'temporarily_unavailable' : 'invalid_request' },
      retryAfter
    )
  }
  return sendPartnerHtml(event, status, partnerErrorHtml(), retryAfter)
}
