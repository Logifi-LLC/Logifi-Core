import { createHash } from 'node:crypto'
import { defineEventHandler, getHeader, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { getSupabaseServiceClient } from '../utils/supabaseService'
import { allowPartnerRate, requestIp } from '../utils/partner/http'
import { handleMcpPost } from '../utils/partner/mcp'
import { isAllowedMcpOrigin, partnerIssuer } from '../utils/partner/oauthMeta'
import { PARTNER_RATE_LIMITS } from '../utils/partner/rateBucket'
import { loadOwnedEndorsements, loadOwnedEntries, loadOwnedProfile, loadTimeDisplayMode } from '../utils/partner/readDb'
import { createSupabasePartnerStore } from '../utils/partner/supabaseStore'

export default defineEventHandler(async (event) => {
  const issuer = partnerIssuer(getHeader(event, 'host'))
  const origin = getHeader(event, 'origin')
  const ipRate = await allowPartnerRate(`mcp:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.readPerMinute)
  if (!ipRate.allowed) {
    setResponseStatus(event, 429)
    setResponseHeader(event, 'cache-control', 'no-store')
    setResponseHeader(event, 'retry-after', String(ipRate.retryAfter))
    return { error: 'temporarily_unavailable' }
  }

  const authorization = getHeader(event, 'authorization')
  const token = /^Bearer\s+(\S+)$/i.exec(authorization || '')?.[1]
  if (token) {
    const key = createHash('sha256').update(token).digest('hex').slice(0, 32)
    const tokenRate = await allowPartnerRate(`mcp:tok:${key}`, PARTNER_RATE_LIMITS.readPerMinute)
    if (!tokenRate.allowed) {
      setResponseStatus(event, 429)
      setResponseHeader(event, 'cache-control', 'no-store')
      setResponseHeader(event, 'retry-after', String(tokenRate.retryAfter))
      return { error: 'temporarily_unavailable' }
    }
  }

  const admin = getSupabaseServiceClient()
  if (!admin) {
    setResponseStatus(event, 503)
    setResponseHeader(event, 'cache-control', 'no-store')
    return { error: 'unavailable' }
  }

  let body: unknown = null
  try {
    body = await readBody(event)
  } catch {
    body = null
  }

  const result = await handleMcpPost({
    authorization,
    origin,
    protocolVersion: getHeader(event, 'mcp-protocol-version'),
    mcpMethod: getHeader(event, 'mcp-method'),
    issuer,
    body,
    store: createSupabasePartnerStore(admin),
    now: new Date(),
    reads: {
      entries: (userId, query) => loadOwnedEntries(admin, userId, query),
      endorsements: (userId) => loadOwnedEndorsements(admin, userId),
      profile: (userId) => loadOwnedProfile(admin, userId),
      timeDisplay: (userId) => loadTimeDisplayMode(admin, userId),
    },
  })

  if (origin && isAllowedMcpOrigin(origin)) {
    setResponseHeader(event, 'access-control-allow-origin', origin)
    setResponseHeader(event, 'vary', 'origin')
  }
  for (const [key, value] of Object.entries(result.headers)) setResponseHeader(event, key, value)
  setResponseStatus(event, result.status)
  return result.body
})
