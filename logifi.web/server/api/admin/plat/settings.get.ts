import { createError, defineEventHandler } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { loadPlatMaxOpenJobs, loadPlatOpenJobs } from '../../../utils/platOpenJobs'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const [maxOpenJobs, openJobs] = await Promise.all([
    loadPlatMaxOpenJobs(service),
    loadPlatOpenJobs(service),
  ])

  return {
    ok: true as const,
    maxOpenJobs,
    openJobCount: openJobs.length,
  }
})