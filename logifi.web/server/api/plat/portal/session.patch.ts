import { createError, defineEventHandler, readBody } from 'h3'
import {
  PILOT_NOTES_MAX,
  nextUploadsSubmittedAt,
  sanitizePilotNote,
} from '../../../utils/platPortal'
import { handlePlatUploadsSubmitted } from '../../../utils/platOnSubmit'
import { requireOwnedPlatPortalSession, requirePlatPortalUser } from '../../../utils/platPortalAuth'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const session = await requireOwnedPlatPortalSession(service, userId)
  const body = (await readBody(event)) as {
    pilot_notes?: unknown
    uploadsSubmitted?: unknown
    user_id?: unknown
  }

  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }

  const patch: { pilot_notes?: string | null; uploads_submitted_at?: string | null } = {}
  if (body.pilot_notes !== undefined) {
    const notes = sanitizePilotNote(body.pilot_notes, PILOT_NOTES_MAX)
    if (!notes.ok) {
      throw createError({ statusCode: 400, statusMessage: notes.statusMessage })
    }
    patch.pilot_notes = notes.value
  }

  const submittedAt = nextUploadsSubmittedAt(body.uploadsSubmitted, new Date().toISOString())
  if (submittedAt !== undefined) {
    patch.uploads_submitted_at = submittedAt
  }

  if (Object.keys(patch).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No valid fields to update' })
  }

  const previousSubmittedAt = session.uploads_submitted_at

  if (patch.uploads_submitted_at === null && previousSubmittedAt) {
    const { data: request } = await service
      .from('plat_requests')
      .select('invoice_sent_at, paid_at, stripe_invoice_id')
      .eq('upload_session_id', session.id)
      .eq('status', 'approved')
      .maybeSingle()
    if (request?.paid_at || request?.invoice_sent_at || request?.stripe_invoice_id) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Pages cannot be reopened after an invoice is sent',
      })
    }
  }

  if (patch.uploads_submitted_at) {
    const { count } = await service
      .from('plat_pages')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', session.id)
    if (!count) {
      throw createError({ statusCode: 409, statusMessage: 'Upload at least one page before submitting' })
    }
  }

  let update = service
    .from('plat_upload_sessions')
    .update(patch)
    .eq('id', session.id)
    .eq('user_id', userId)
  if (patch.uploads_submitted_at) {
    update = update.is('uploads_submitted_at', null)
  }

  const { data, error } = await update
    .select('id, pilot_notes, uploads_submitted_at')
    .maybeSingle()

  if (!error && !data && patch.uploads_submitted_at) {
    return {
      ok: true as const,
      session: {
        id: session.id,
        pilot_notes: session.pilot_notes,
        uploads_submitted_at: previousSubmittedAt,
      },
    }
  }

  if (error || !data) {
    console.error('[plat-portal] session save failed:', error?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not save session' })
  }

  if (patch.uploads_submitted_at) {
    try {
      await handlePlatUploadsSubmitted(service, event, {
        sessionId: session.id,
        userId,
        previousSubmittedAt,
        nextSubmittedAt: data.uploads_submitted_at,
      })
    } catch (emailError) {
      console.error('[plat-portal] submit notify failed:', emailError)
    }
  }

  return {
    ok: true as const,
    session: {
      id: data.id,
      pilot_notes: data.pilot_notes,
      uploads_submitted_at: data.uploads_submitted_at,
    },
  }
})