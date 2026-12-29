import { createError, defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { requireLogifiAdmin } from '../../utils/platAuth'
import {
  isMissingAnalyticsRpc,
  sanitizeAnalyticsKpis,
  sanitizeAnalyticsSeries,
} from '../../utils/platAnalytics'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const query = getQuery(event)
  const end = typeof query.end === 'string' && query.end ? query.end : new Date().toISOString().slice(0, 10)
  const startDefault = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const start = typeof query.start === 'string' && query.start ? query.start : startDefault
  const granularity = typeof query.granularity === 'string' ? query.granularity : 'day'
  const mode = typeof query.mode === 'string' ? query.mode : 'activity'

  const untyped = service as unknown as {
    rpc(
      name: string,
      args?: Record<string, unknown>
    ): Promise<{ data: unknown; error: { message: string; code?: string } | null }>
  }

  const kpis = await untyped.rpc('get_logifi_analytics')
  if (kpis.error) {
    if (isMissingAnalyticsRpc(kpis.error)) {
      return { available: false as const, reason: 'Analytics RPCs are not available in this database' }
    }
    console.error('[admin-analytics] KPI RPC failed:', kpis.error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load analytics' })
  }

  const series = await untyped.rpc('get_logifi_analytics_timeseries', {
    p_start: start,
    p_end: end,
    p_granularity: granularity,
    p_mode: mode,
  })
  if (series.error) {
    if (isMissingAnalyticsRpc(series.error)) {
      return { available: false as const, reason: 'Analytics RPCs are not available in this database' }
    }
    console.error('[admin-analytics] timeseries RPC failed:', series.error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load analytics timeseries' })
  }

  return {
    available: true as const,
    kpis: sanitizeAnalyticsKpis(kpis.data),
    series: sanitizeAnalyticsSeries(series.data),
  }
})
