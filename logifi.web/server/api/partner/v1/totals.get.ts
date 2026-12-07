import { defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { sendPartnerJson } from '../../../utils/partner/http'
import { loadOwnedEntries, loadTimeDisplayMode } from '../../../utils/partner/readDb'
import { requirePartnerScope } from '../../../utils/partner/readGuard'
import { totalsFor, readAsOfDay } from '../../../utils/partner/readLogbook'
import { parseReadQuery } from '../../../utils/partner/readQuery'
import { PARTNER_SCOPE_TOTALS_READ } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const gate = await requirePartnerScope(event, PARTNER_SCOPE_TOTALS_READ)
  if (!gate.ok) return sendPartnerJson(event, gate.status, gate.body, gate.retryAfter)
  const parsed = parseReadQuery(getQuery(event))
  if (!parsed.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  try {
    const rows = await loadOwnedEntries(admin, gate.principal.userId, parsed.query)
    const mode = await loadTimeDisplayMode(admin, gate.principal.userId)
    const asOf = readAsOfDay(gate.now)
    return sendPartnerJson(event, 200, {
      filters: {
        from: parsed.query.from,
        to: parsed.query.to,
        role: parsed.query.role,
        excludeFlightNumberPrefix: parsed.query.excludeFlightNumberPrefix,
        window: parsed.query.window,
      },
      report: totalsFor(rows, parsed.query, asOf, mode),
    })
  } catch {
    return sendPartnerJson(event, 503, { error: 'unavailable' })
  }
})
