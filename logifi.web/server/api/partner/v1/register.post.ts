import { defineEventHandler, readBody } from 'h3'
import { PARTNER_RATE_LIMITS } from '../../../utils/partner/rateBucket'
import { allowPartnerRate, partnerStore, requestIp, sendPartnerJson } from '../../../utils/partner/http'
import { registerPublicClient, validatePublicRegistration } from '../../../utils/partner/register'

export default defineEventHandler(async (event) => {
  const ipRate = await allowPartnerRate(
    `register:ip:${requestIp(event)}`,
    PARTNER_RATE_LIMITS.registerPerHour,
    3600
  )
  if (!ipRate.allowed) return sendPartnerJson(event, 429, { error: 'temporarily_unavailable' }, ipRate.retryAfter)

  const parsed = validatePublicRegistration(await readBody(event))
  if (!parsed.ok) {
    return sendPartnerJson(event, 400, { error: parsed.error, error_description: parsed.error_description })
  }

  try {
    const created = await registerPublicClient(partnerStore(), parsed.value, new Date())
    return sendPartnerJson(event, 201, created)
  } catch {
    return sendPartnerJson(event, 503, { error: 'temporarily_unavailable' })
  }
})
