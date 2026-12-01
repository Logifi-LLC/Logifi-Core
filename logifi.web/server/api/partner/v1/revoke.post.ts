import { defineEventHandler, getHeader, readBody } from 'h3'
import { PARTNER_RATE_LIMITS } from '../../../utils/partner/rateBucket'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../utils/partner/http'
import { readClientCredentials, revokePresentedToken } from '../../../utils/partner/protocol'

export default defineEventHandler(async (event) => {
  const ipOk = await allowPartnerRate(`revoke:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.revokeIp)
  if (!ipOk) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' })

  const body = (await readBody(event)) as Record<string, unknown> | null
  const record = body && typeof body === 'object' ? body : {}
  const credentials = readClientCredentials(getHeader(event, 'authorization'), record)
  if (credentials) {
    const clientOk = await allowPartnerRate(
      `revoke:client:${credentials.clientId}`,
      PARTNER_RATE_LIMITS.revokeClient
    )
    if (!clientOk) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' })
  }

  const result = await revokePresentedToken(partnerStore(), {
    credentials,
    token: record.token,
    now: new Date(),
  })
  if (result === 'invalid_client') return sendPartnerJson(event, 401, { error: 'invalid_client' })
  return sendPartnerJson(event, 200, {})
})
