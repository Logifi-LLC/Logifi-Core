import { defineEventHandler, getRouterParam, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { getUserIdFromEvent } from '../../../../utils/supabase'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { createAccountDeps } from '../../../../utils/partner/accountDb'
import { parseReviewAction, resolveAccountReview } from '../../../../utils/partner/accountResolve'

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
  const action = parseReviewAction(await readBody(event))
  if (!action) {
    setResponseStatus(event, 400)
    return { error: 'invalid_request' }
  }
  const admin = getSupabaseServiceClient()
  if (!admin) {
    setResponseStatus(event, 503)
    return { error: 'unavailable' }
  }
  const result = await resolveAccountReview(createAccountDeps(admin), userId, id, action, new Date())
  if (!result.ok) {
    setResponseStatus(event, result.status)
    return { error: result.error, message: result.message }
  }
  return { status: result.status, entryId: result.entryId ?? null }
})
