import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../../utils/platAuth'
import { isUuid } from '../../../../../utils/platUpload'
import { parsePlatLogbookLayout } from '../../../../../utils/platSpreadDigifi'

export default defineEventHandler(async (event) => {
  await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session id' })
  }

  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>
  const layout = parsePlatLogbookLayout(body.logbookLayout ?? body.logbook_layout ?? body)
  if (!layout) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid logbook layout' })
  }

  const { data: session, error } = await service
    .from('plat_upload_sessions')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    console.error('[plat-work] layout session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load session' })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }

  const { error: updateError } = await service
    .from('plat_upload_sessions')
    .update({ logbook_layout: layout })
    .eq('id', id)
  if (updateError) {
    console.error('[plat-work] layout save failed:', updateError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not save layout' })
  }

  return { ok: true as const, logbookLayout: layout }
})
