import { defineEventHandler, setResponseHeader, setResponseStatus } from 'h3'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { createAccountDeps } from '../../utils/partner/accountDb'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    setResponseStatus(event, 401)
    return { error: 'unauthorized' }
  }
  const admin = getSupabaseServiceClient()
  if (!admin) {
    setResponseStatus(event, 503)
    return { error: 'unavailable' }
  }
  const reviews = await createAccountDeps(admin).listReviews(userId)
  return { reviews }
})
