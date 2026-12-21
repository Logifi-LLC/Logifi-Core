import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'
import { platSpreadOcrCacheHit } from '../../../../utils/platSpreadDigifi'
import { runPlatSpreadDigifi } from '../../../../utils/platSpreadDigifiRun'

export default defineEventHandler(async (event) => {
  const staff = await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
  const pageIds = Array.isArray(body.pageIds)
    ? body.pageIds.filter((value): value is string => typeof value === 'string')
    : []
  const force = body.force === true

  if (!isUuid(sessionId) || pageIds.length === 0 || pageIds.some((id) => !isUuid(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid spread Digifi request' })
  }

  const result = await runPlatSpreadDigifi({
    service,
    staff,
    sessionId,
    pageIds,
    force,
  })

  return {
    ok: true as const,
    cached: result.cached && platSpreadOcrCacheHit(result.ocrJson, force),
    ocrJson: result.ocrJson,
  }
})
