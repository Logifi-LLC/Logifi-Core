import { defineEventHandler } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { sendPartnerJson } from '../../../utils/partner/http'
import { loadOwnedEntries } from '../../../utils/partner/readDb'
import { requirePartnerScope } from '../../../utils/partner/readGuard'
import { currencyFor, readAsOfDay } from '../../../utils/partner/readLogbook'
import { parseReadQuery } from '../../../utils/partner/readQuery'
import { PARTNER_SCOPE_CURRENCY_READ } from '../../../utils/partner/scopes'

export default defineEventHandler(async (event) => {
  const gate = await requirePartnerScope(event, PARTNER_SCOPE_CURRENCY_READ)
  if (!gate.ok) return sendPartnerJson(event, gate.status, gate.body, gate.retryAfter)
  const admin = getSupabaseServiceClient()
  if (!admin) return sendPartnerJson(event, 503, { error: 'unavailable' })
  try {
    const query = parseReadQuery({})
    if (!query.ok) return sendPartnerJson(event, 400, { error: 'invalid_request' })
    const rows = await loadOwnedEntries(admin, gate.principal.userId, query.query)
    return sendPartnerJson(event, 200, currencyFor(rows, readAsOfDay(gate.now)))
  } catch {
    return sendPartnerJson(event, 503, { error: 'unavailable' })
  }
})