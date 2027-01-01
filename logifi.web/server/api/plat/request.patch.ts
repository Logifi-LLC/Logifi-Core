import { createError, defineEventHandler, readBody } from 'h3'
import { parsePlatEstimatedPages } from '../../../shared/platRequestFields'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { loadPlatPaidWorkQueue, platWorkQueuePosition } from '../../utils/platWorkQueue'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    estimatedPages?: unknown
    notes?: unknown
    dismissPageEstimatePrompt?: unknown
  }

  const { data: request } = await service
    .from('plat_requests')
    .select('id, status')
    .eq('user_id', userId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'No Plat job to update' })
  }

  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updated_at: now }

  if (body.dismissPageEstimatePrompt === true) {
    patch.page_estimate_prompt_dismissed_at = now
  }

  if (body.estimatedPages !== undefined) {
    if (body.estimatedPages === null || body.estimatedPages === '') {
      patch.estimated_pages = null
    } else {
      const pages = parsePlatEstimatedPages(body.estimatedPages)
      if (pages == null) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid estimated pages' })
      }
      patch.estimated_pages = pages
    }
  }

  if (body.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'Notes must be text' })
    }
    const trimmed = typeof body.notes === 'string' ? body.notes.trim() : ''
    patch.notes = trimmed ? trimmed.slice(0, 4000) : null
  }

  if (Object.keys(patch).length === 1) {
    throw createError({ statusCode: 400, statusMessage: 'No valid fields to update' })
  }

  const { data: updated, error } = await service
    .from('plat_requests')
    .update(patch)
    .eq('id', request.id)
    .select(
      'id, status, estimated_pages, notes, page_estimate_prompt_dismissed_at, paid_at, work_started_at'
    )
    .single()

  if (error || !updated) {
    throw createError({ statusCode: 500, statusMessage: 'Could not update request' })
  }

  const paidQueue = await loadPlatPaidWorkQueue(service)
  const workQueuePosition =
    updated.paid_at && !updated.work_started_at
      ? platWorkQueuePosition(paidQueue, updated.id)
      : null

  return { ok: true as const, request: updated, workQueuePosition }
})