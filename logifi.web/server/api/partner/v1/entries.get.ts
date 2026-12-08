import { defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { sendPartnerJson } from '../../../utils/partner/http'
import { loadOwnedEntries, loadTimeDisplayMode } from '../../../utils/partner/readDb'
import { requirePartnerScope } from '../../../utils/partner/readGuard'
import { pageEntries } from '../../../utils/partner/readLogbook'
import { parseReadQuery } from '../../../utils/partner/readQuery'
import { PARTNER_SCOPE_LOGBOOK_READ } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const gate = await requirePartnerScope(event, PARTNER_SCOPE_LOGBOOK_READ)
  if (!gate.ok) return sendPartnerJson(event, gate.status, gate.body, gate.retryAfter)
  const parsed = parseReadQuery(getQuery(event))
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  try {
    const rows = await loadOwnedEntries(admin, gate.principal.userId, parsed.query)
    const mode = await loadTimeDisplayMode(admin, gate.principal.userId)
    const page = pageEntries(rows, parsed.query, mode)
    return sendPartnerJson(event, 200, { entries: page.entries, nextCursor: page.nextCursor })
  } catch {
    return sendPartnerJson(event, 503, { error: 'unavailable' })
  }
})
