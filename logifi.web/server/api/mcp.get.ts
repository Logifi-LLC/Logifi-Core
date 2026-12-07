import { defineEventHandler, getHeader, setResponseHeader, setResponseStatus } from 'h3'
import { mcpChallenge, partnerIssuer } from '../utils/partner/oauthMeta'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'www-authenticate', mcpChallenge(partnerIssuer(getHeader(event, 'host'))))
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseStatus(event, 401)
  return { error: 'invalid_token' }
})
