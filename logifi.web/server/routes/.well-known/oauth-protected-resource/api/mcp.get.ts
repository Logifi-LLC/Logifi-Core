import { defineEventHandler, getHeader, setResponseHeader } from 'h3'
import { partnerIssuer, protectedResourceMetadata } from '../../../../utils/partner/oauthMeta'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'cache-control', 'public, max-age=300')
  setResponseHeader(event, 'access-control-allow-origin', '*')
  return protectedResourceMetadata(partnerIssuer(getHeader(event, 'host')))
})
