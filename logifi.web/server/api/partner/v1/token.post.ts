import { defineEventHandler, getHeader, readBody } from 'h3'
import { PARTNER_RATE_LIMITS } from '../../../utils/partner/rateBucket'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../utils/partner/http'
import { exchangeToken, readClientCredentials } from '../../../utils/partner/protocol'

export default defineEventHandler(async (event) => {
  const ipOk = await allowPartnerRate(`token:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.tokenIp)
  if (!ipOk) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' })

  const body = (await readBody(event)) as Record<string, unknown> | null
  const record = body && typeof body === 'object' ? body : {}
  const credentials = readClientCredentials(getHeader(event, 'authorization'), record)
  if (credentials) {
    const clientOk = await allowPartnerRate(
      `token:client:${credentials.clientId}`,
      PARTNER_RATE_LIMITS.tokenClient
    )
    if (!clientOk) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' })
  }

  const result = await exchangeToken(partnerStore(), {
    credentials,
    grantType: record.grant_type,
    code: record.code,
    redirectUri: record.redirect_uri,
    codeVerifier: record.code_verifier,
    refreshToken: record.refresh_token,
    now: new Date(),
  })
  if (!result.ok) return sendPartnerJson(event, 401, result.failure)
  return sendPartnerJson(event, 200, result.token)
})
