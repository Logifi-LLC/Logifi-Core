import { createError, defineEventHandler, readBody } from 'h3'
import { parsePlatEstimatedPages } from '../../../shared/platRequestFields'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { platQueuePosition, sortPendingPlatRequestsOldestFirst } from '../../utils/platRequests'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { estimatedPages?: unknown; notes?: unknown }

  const { data: request } = await service
    .from('plat_requests')
    .select('id, status')
    .eq('user_id', userId)
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!request || request.status !== 'pending') {
    throw createError({ statusCode: 409, statusMessage: 'No pending Plat request to update' })
  }

  const patch: { estimated_pages?: number; notes?: string | null; updated_at: string } = {
    updated_at: new Date().toISOString(),
  }

  if (body.estimatedPages !== undefined) {
    const pages = parsePlatEstimatedPages(body.estimatedPages)
    if (pages == null) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid estimated pages' })
    }
    patch.estimated_pages = pages
  }

  if (body.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'Notes must be text' })
    }
    const trimmed = typeof body.notes === 'string' ? body.notes.trim() : ''
    patch.notes = trimmed ? trimmed.slice(0, 4000) : null
  }

  const { data: updated, error } = await service
    .from('plat_requests')
    .update(patch)
    .eq('id', request.id)
    .select('id, status, estimated_pages, notes, created_at')
    .single()

  if (error || !updated) {
    throw createError({ statusCode: 500, statusMessage: 'Could not update request' })
  }

  const { data: pending } = await service
    .from('plat_requests')
    .select('id, created_at')
    .eq('status', 'pending')

  const queuePosition = platQueuePosition(
    sortPendingPlatRequestsOldestFirst(pending ?? []),
    updated.id
  )

  return { ok: true as const, request: updated, queuePosition }
})