import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { isUuid, parseOptionalPageNumber } from '../../../../utils/platUpload'
import {
  PILOT_NOTE_MAX,
  canPilotEditPlatPage,
  sanitizePilotNote,
} from '../../../../utils/platPortal'
import { requirePlatPortalUser } from '../../../../utils/platPortalAuth'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid page id' })
  }

  const body = (await readBody(event)) as {
    pilot_note?: unknown
    page_number?: unknown
    user_id?: unknown
  }
  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }

  const { data: page, error } = await service
    .from('plat_pages')
    .select('id, user_id, status, page_number, pilot_note')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-portal] page lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page || page.user_id !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }
  if (!canPilotEditPlatPage(page.status)) {
    throw createError({ statusCode: 409, statusMessage: 'Imported pages cannot be edited' })
  }

  const patch: { pilot_note?: string | null; page_number?: number | null } = {}
  if (body.pilot_note !== undefined) {
    const note = sanitizePilotNote(body.pilot_note, PILOT_NOTE_MAX)
    if (!note.ok) {
      throw createError({ statusCode: 400, statusMessage: note.statusMessage })
    }
    patch.pilot_note = note.value
  }
  if (body.page_number !== undefined) {
    const pageNumber = parseOptionalPageNumber(body.page_number)
    if (pageNumber === undefined) {
      throw createError({ statusCode: 400, statusMessage: 'page_number must be a positive integer' })
    }
    patch.page_number = pageNumber
  }
  if (Object.keys(patch).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No valid fields to update' })
  }

  const { data: updated, error: updateError } = await service
    .from('plat_pages')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, page_number, status, pilot_note')
    .single()

  if (updateError || !updated) {
    console.error('[plat-portal] page update failed:', updateError?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not update page' })
  }

  return { ok: true as const, page: updated }
})
