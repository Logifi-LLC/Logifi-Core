import { defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { sendPartnerJson } from '../../../utils/partner/http'
import { loadOwnedEndorsements } from '../../../utils/partner/readDb'
import { requirePartnerScope } from '../../../utils/partner/readGuard'
import { pageEndorsements } from '../../../utils/partner/readLogbook'
import { parseReadQuery } from '../../../utils/partner/readQuery'
import { PARTNER_SCOPE_ENDORSEMENTS_READ } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const gate = await requirePartnerScope(event, PARTNER_SCOPE_ENDORSEMENTS_READ)
  if (!gate.ok) return sendPartnerJson(event, gate.status, gate.body, gate.retryAfter)
  const parsed = parseReadQuery(getQuery(event))
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  try {
    const rows = await loadOwnedEndorsements(admin, gate.principal.userId)
    const page = pageEndorsements(rows, parsed.query, gate.principal.userId)
    return sendPartnerJson(event, 200, { endorsements: page.endorsements, nextCursor: page.nextCursor })
  } catch {
    return sendPartnerJson(event, 503, { error: 'unavailable' })
  }
})
