import { defineEventHandler, getRouterParam, setResponseHeader, setResponseStatus } from 'h3'
import { getUserIdFromEvent } from '../../../../utils/supabase'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { createAccountDeps } from '../../../../utils/partner/accountDb'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    setResponseStatus(event, 401)
    return { error: 'unauthorized' }
  }
  const id = getRouterParam(event, 'id')?.trim() ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    setResponseStatus(event, 400)
    return { error: 'invalid_request' }
  }
  const admin = getSupabaseServiceClient()
  if (!admin) {
    setResponseStatus(event, 503)
    return { error: 'unavailable' }
  }
  const revoked = await createAccountDeps(admin).revokeConnection(userId, id, new Date().toISOString())
  if (!revoked) {
    setResponseStatus(event, 404)
    return { error: 'not_found' }
  }
  return { status: 'revoked' }
})
