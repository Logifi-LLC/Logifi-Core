import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { gatePlatUploadSession } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token')
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const { data: session, error } = await service
    .from('plat_upload_sessions')
    .select('id, status, expires_at, max_photos')
    .eq('token', token)
    .maybeSingle()

  if (error) {
    console.error('[plat-upload] session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not validate session token' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }

  const { data: pages, error: pagesError } = await service
    .from('plat_pages')
    .select('id, page_number, spread_number, page_side, status, created_at')
    .eq('session_id', session.id)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })

  if (pagesError) {
    console.error('[plat-upload] page list failed:', pagesError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load uploaded pages' })
  }

  const rows = pages ?? []
  return {
    ok: true as const,
    sessionId: session.id,
    status: session.status,
    expiresAt: session.expires_at,
    maxPhotos: session.max_photos,
    uploadedCount: rows.length,
    pages: rows.map((page) => ({
      id: page.id,
      pageNumber: page.page_number,
      spreadNumber: page.spread_number,
      pageSide: page.page_side,
      status: page.status,
      createdAt: page.created_at,
    })),
  }
})
