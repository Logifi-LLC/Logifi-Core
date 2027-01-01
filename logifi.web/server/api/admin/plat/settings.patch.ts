import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { maxOpenJobs?: unknown }
  const value = Number(body.maxOpenJobs)
  if (!Number.isFinite(value) || value < 1 || value > 50 || !Number.isInteger(value)) {
    throw createError({ statusCode: 400, statusMessage: 'maxOpenJobs must be an integer from 1 to 50' })
  }

  const { error } = await service
    .from('plat_settings')
    .update({ max_open_jobs: value, updated_at: new Date().toISOString() })
    .eq('id', 1)

  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not save Plat settings' })
  }

  return { ok: true as const, maxOpenJobs: value }
})