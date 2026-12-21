import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { isUuid } from '../../../utils/platUpload'
import { loadPlatPeople } from '../../../utils/platPeople'
import { sendPlatPublishEmail } from '../../../utils/platPublishEmail'
import {
  collectImportedPlatPageIds,
  mapPlatRowToLogEntry,
  pagesShareOnePilot,
  selectPagesToPublish,
  verifiedRowsForPage,
  type PlatPublishPage,
} from '../../../utils/platPublish'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { sessionId?: unknown; pageIds?: unknown }
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
  const pageIds = Array.isArray(body.pageIds)
    ? body.pageIds.filter((id): id is string => typeof id === 'string' && isUuid(id))
    : []

  if (!sessionId && pageIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'sessionId or pageIds is required' })
  }
  if (sessionId && !isUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sessionId' })
  }

  let request = service
    .from('plat_pages')
    .select('id, user_id, status, worker_corrections, ai_extracted')
  if (sessionId) request = request.eq('session_id', sessionId)
  else request = request.in('id', pageIds)

  const { data, error } = await request
  if (error) {
    console.error('[admin-plat] publish lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load pages to publish' })
  }

  const pages = selectPagesToPublish((data ?? []) as PlatPublishPage[])
  if (pages.length === 0) {
    return { ok: true as const, importedPages: 0, importedEntries: 0, batchId: null, emailSent: false }
  }

  const pilotId = pagesShareOnePilot(pages)
  if (!pilotId) {
    throw createError({ statusCode: 400, statusMessage: 'Publish pages must belong to one pilot' })
  }

  const { data: batch, error: batchError } = await service
    .from('import_batches')
    .insert({
      user_id: pilotId,
      source_type: 'plat',
      total_entries: 0,
      successful_imports: 0,
      duplicates_skipped: 0,
      errors: 0,
      import_metadata: { source: 'plat' },
    })
    .select('id')
    .single()

  if (batchError || !batch) {
    console.error('[admin-plat] import batch insert failed:', batchError?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not create import batch' })
  }

  let importedEntries = 0
  let errors = 0
  const importedPrimaryIds: string[] = []

  for (const page of pages) {
    const rows = verifiedRowsForPage(page)
    let pageInserted = 0
    for (const row of rows) {
      const entry = mapPlatRowToLogEntry({
        userId: page.user_id,
        pageId: page.id,
        batchId: batch.id,
        row,
      })
      if (!entry) {
        errors++
        continue
      }
      const { error: insertError } = await service.from('log_entries').insert(entry)
      if (insertError) {
        console.error('[admin-plat] log_entries insert failed:', insertError.message)
        errors++
        continue
      }
      pageInserted++
      importedEntries++
    }
    if (pageInserted > 0) importedPrimaryIds.push(page.id)
  }

  const importedPageIds = collectImportedPlatPageIds(pages, importedPrimaryIds)

  if (importedPageIds.length > 0) {
    const { error: pageUpdateError } = await service
      .from('plat_pages')
      .update({ status: 'imported', import_batch_id: batch.id })
      .in('id', importedPageIds)
      .eq('status', 'approved')
    if (pageUpdateError) {
      console.error('[admin-plat] page import flag failed:', pageUpdateError.message)
      throw createError({ statusCode: 500, statusMessage: 'Entries imported but page status update failed' })
    }
  }

  await service
    .from('import_batches')
    .update({
      total_entries: importedEntries + errors,
      successful_imports: importedEntries,
      errors,
    })
    .eq('id', batch.id)

  let emailSent = false
  if (importedEntries > 0) {
    try {
      const people = await loadPlatPeople(service, [pilotId])
      const person = people[pilotId]
      const to = person?.email?.trim() ?? ''
      if (to) {
        emailSent = await sendPlatPublishEmail({
          to,
          name: person?.name ?? null,
          importedEntries,
          importedPages: importedPageIds.length,
        })
      } else {
        console.error('[admin-plat] publish email skipped: missing pilot email')
      }
    } catch (error) {
      console.error('[admin-plat] publish email failed:', error)
      emailSent = false
    }
  }

  return {
    ok: true as const,
    importedPages: importedPageIds.length,
    importedEntries,
    batchId: batch.id,
    emailSent,
  }
})
