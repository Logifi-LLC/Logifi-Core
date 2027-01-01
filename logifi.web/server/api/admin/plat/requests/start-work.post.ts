import { createError, defineEventHandler, readBody } from 'h3'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { isUuid } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { requestId?: string }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!requestId || !isUuid(requestId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid requestId' })
  }

  const { data, error } = await service.rpc('start_plat_work', { p_request_id: requestId })
  if (error) {
    console.error('[plat-work] start_plat_work failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not start work' })
  }

  const result = data as { ok?: boolean; code?: string; alreadyStarted?: boolean; maxOpenJobs?: number } | null
  if (!result?.ok) {
    if (result?.code === 'not_found') {
      throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
    }
    if (result?.code === 'unpaid') {
      throw createError({ statusCode: 409, statusMessage: 'Job must be paid before work can start' })
    }
    if (result?.code === 'cap') {
      const maxOpen = result.maxOpenJobs ?? 3
      throw createError({
        statusCode: 409,
        statusMessage: `All ${maxOpen} Plat work slots are in use. Finish or close a job first.`,
      })
    }
    throw createError({ statusCode: 500, statusMessage: 'Could not start work' })
  }

  return { ok: true as const, alreadyStarted: result.alreadyStarted === true }
})
