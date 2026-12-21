import { createError, defineEventHandler, readBody } from 'h3'
import { PILOT_NOTES_MAX, sanitizePilotNote } from '../../../utils/platPortal'
import { requireOwnedPlatPortalSession, requirePlatPortalUser } from '../../../utils/platPortalAuth'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const session = await requireOwnedPlatPortalSession(service, userId)
  const body = (await readBody(event)) as { pilot_notes?: unknown; user_id?: unknown }

  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }

  const notes = sanitizePilotNote(body.pilot_notes, PILOT_NOTES_MAX)
  if (!notes.ok) {
    throw createError({ statusCode: 400, statusMessage: notes.statusMessage })
  }

  const { data, error } = await service
    .from('plat_upload_sessions')
    .update({ pilot_notes: notes.value })
    .eq('id', session.id)
    .eq('user_id', userId)
    .select('id, pilot_notes')
    .single()

  if (error || !data) {
    console.error('[plat-portal] session notes save failed:', error?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not save notes' })
  }

  return { ok: true as const, session: { id: data.id, pilot_notes: data.pilot_notes } }
})
