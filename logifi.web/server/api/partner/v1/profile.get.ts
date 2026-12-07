import { defineEventHandler } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { sendPartnerJson } from '../../../utils/partner/http'
import { loadOwnedProfile } from '../../../utils/partner/readDb'
import { requirePartnerScope } from '../../../utils/partner/readGuard'
import { PARTNER_SCOPE_PROFILE_READ } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const gate = await requirePartnerScope(event, PARTNER_SCOPE_PROFILE_READ)
  if (!gate.ok) return sendPartnerJson(event, gate.status, gate.body, gate.retryAfter)
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  try {
    const profile = await loadOwnedProfile(admin, gate.principal.userId)
    if (!profile) return sendPartnerJson(event, 404, { error: 'invalid_request' })
    return sendPartnerJson(event, 200, profile)
  } catch {
    return sendPartnerJson(event, 503, { error: 'unavailable' })
  }
})
