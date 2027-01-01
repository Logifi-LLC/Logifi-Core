import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { isUuid } from '../../../utils/platUpload'
import { loadPlatPeople } from '../../../utils/platPeople'
import { sendPlatPublishEmail } from '../../../utils/platPublishEmail'
import { platPublishCompletion } from '../../../utils/platPortal'
import { notifyPlatSlotOpenedIfQueued } from '../../../utils/platSlotNotify'
import {
  mapPlatRowToLogEntry,
  pagesShareOnePilot,
  preparePlatPagePublish,
  selectPagesToPublish,
  type PlatPublishPage,
  type PlatPublishPageError,
} from '../../../utils/platPublish'

type PublishRpcResult = {
  ok?: boolean
  alreadyImported?: boolean
  importedEntries?: number
}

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
    .select('id, user_id, session_id, status, worker_corrections, ai_extracted')
  if (sessionId) request = request.eq('session_id', sessionId)
  else request = request.in('id', pageIds)

  const { data, error } = await request
  if (error) {
    console.error('[admin-plat] publish lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load pages to publish' })
  }

  const pages = selectPagesToPublish((data ?? []) as PlatPublishPage[])
  if (pages.length === 0) {
    return {
      ok: true as const,
      importedPages: 0,
      importedEntries: 0,
      batchId: null,
      emailSent: false,
      errors: [] as PlatPublishPageError[],
    }
  }

  const pilotId = pagesShareOnePilot(pages)
  if (!pilotId) {
    throw createError({ statusCode: 400, statusMessage: 'Publish pages must belong to one pilot' })
  }

  const pageErrors: PlatPublishPageError[] = []
  const ready: Array<{ page: PlatPublishPage; entries: ReturnType<typeof mapPlatRowToLogEntry>[] }> = []
  for (const page of pages) {
    const prepared = preparePlatPagePublish(page)
    if (prepared.errors.length) {
      pageErrors.push({ pageId: page.id, messages: prepared.errors })
      continue
    }
    const mapped = prepared.entries.map((row) =>
      mapPlatRowToLogEntry({
        userId: page.user_id,
        pageId: page.id,
        batchId: 'pending',
        row,
      })
    )
    if (mapped.some((entry) => !entry)) {
      pageErrors.push({ pageId: page.id, messages: ['A row could not be mapped'] })
      continue
    }
    ready.push({ page, entries: mapped })
  }

  if (ready.length === 0) {
    return {
      ok: false as const,
      importedPages: 0,
      importedEntries: 0,
      batchId: null,
      emailSent: false,
      errors: pageErrors,
    }
  }

  const { data: batch, error: batchError } = await service
    .from('import_batches')
    .insert({
      user_id: pilotId,
      source_type: 'plat',
      total_entries: 0,
      successful_imports: 0,
      duplicates_skipped: 0,
      errors: pageErrors.length,
      import_metadata: { source: 'plat' },
    })
    .select('id')
    .single()

  if (batchError || !batch) {
    console.error('[admin-plat] import batch insert failed:', batchError?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not create import batch' })
  }

  let importedEntries = 0
  let importedPages = 0
  const rpcErrors: PlatPublishPageError[] = [...pageErrors]

  for (const item of ready) {
    const entries = item.entries.map((entry) =>
      entry ? { ...entry, import_batch_id: batch.id } : entry
    )
    const { data: rpcData, error: rpcError } = await service.rpc('publish_plat_page', {
      p_page_id: item.page.id,
      p_batch_id: batch.id,
      p_entries: entries,
    })
    if (rpcError) {
      console.error('[admin-plat] publish_plat_page failed:', rpcError.message)
      rpcErrors.push({ pageId: item.page.id, messages: ['Could not insert flights'] })
      continue
    }
    const result = rpcData as PublishRpcResult | null
    const count = typeof result?.importedEntries === 'number' ? result.importedEntries : entries.length
    importedEntries += count
    importedPages += 1
  }

  await service
    .from('import_batches')
    .update({
      total_entries: importedEntries + rpcErrors.length,
      successful_imports: importedEntries,
      errors: rpcErrors.length,
    })
    .eq('id', batch.id)

  let emailSent = false
  const completionSessionId = sessionId || pages[0]?.session_id || ''
  if (importedEntries > 0 && completionSessionId) {
    const { data: sessionPages } = await service
      .from('plat_pages')
      .select('status')
      .eq('session_id', completionSessionId)
    const completion = platPublishCompletion(completionSessionId, sessionPages ?? [])
    if (completion) {
      const { data: linkedRequest } = await service
        .from('plat_requests')
        .select('id, work_started_at')
        .eq('upload_session_id', completionSessionId)
        .eq('status', 'approved')
        .maybeSingle()
      if (linkedRequest?.id) {
        await service
          .from('plat_requests')
          .update({ status: 'closed', updated_at: new Date().toISOString() })
          .eq('id', linkedRequest.id)
      }
      try {
        const people = await loadPlatPeople(service, [pilotId])
        const person = people[pilotId]
        const to = person?.email?.trim() ?? ''
        const { data: sessionPageIds } = await service
          .from('plat_pages')
          .select('id')
          .eq('session_id', completionSessionId)
        const ids = (sessionPageIds ?? []).map((row) => row.id)
        let emailEntries = importedEntries
        if (ids.length > 0 && ids.length <= 500) {
          const { count } = await service
            .from('log_entries')
            .select('id', { count: 'exact', head: true })
            .in('plat_page_id', ids)
          if (typeof count === 'number') emailEntries = count
        }
        if (to) {
          emailSent = await sendPlatPublishEmail({
            to,
            name: person?.name ?? null,
            importedEntries: emailEntries,
            importedPages: completion.importedPages,
          })
        } else {
          console.error('[admin-plat] publish email skipped: missing pilot email')
        }
      } catch (emailError) {
        console.error('[admin-plat] publish email failed:', emailError)
        emailSent = false
      }
      await notifyPlatSlotOpenedIfQueued(service, {
        freedInProgressSlot: !!linkedRequest?.work_started_at,
      })
    }
  }

  return {
    ok: rpcErrors.length === 0,
    importedPages,
    importedEntries,
    batchId: batch.id,
    emailSent,
    errors: rpcErrors,
  }
})
