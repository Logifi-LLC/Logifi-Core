import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { scanLogbookImage } from './digifiExtractor'
import { DigifiExtractorError } from './digifiExtractorTypes'
import { getDigifiEnv, isDigifiConfigured } from './digifiEnv'
import { loadDigifiFewShotExamples } from './digifiFewShot'
import { personalizeDigifiScanRows } from './digifiPersonalization'
import { buildTargetColumns } from './digifiPrompt'
import { normalizeScanRows } from './digifiNormalize'
import { sanitizeDigifiScanRows } from './digifiScanSanitize'
import type { DigifiSessionPriorPage } from './digifiSessionContext'
import type { DigifiFewShotPair } from './digifiFewShot'
import { mimeForPlatStoragePath, PLAT_UPLOAD_BUCKET } from './platUpload'
import { canAccessPlatPage } from './platWork'
import type { PlatformRole } from './platAuth'
import {
  defaultPlatLogbookLayout,
  mergePlatSpreadScanRows,
  parsePlatLogbookLayout,
  platPrimarySpreadPage,
  platRowsFromDigifiScan,
  platSpreadOcrCacheHit,
  type PlatLogbookLayout,
} from './platSpreadDigifi'
import type { DigifiScanMetaInput } from './digifiSchema'
import type { DigifiScanRow } from '../../app/utils/digifiTypes'
import { resolvePlatOwnedStorageOrThrow } from './platStorageGuard'

const DIGIFI_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])

type Service = SupabaseClient<Database>

type SpreadPage = {
  id: string
  user_id: string
  session_id: string | null
  assigned_worker_id: string | null
  storage_bucket: string | null
  storage_path: string
  page_side: 'left' | 'right' | 'single' | null
  ocr_json: Record<string, unknown> | null
}

async function downloadPageImage(
  service: Service,
  page: SpreadPage
): Promise<{ buffer: Buffer; mimeType: string }> {
  const mimeType = mimeForPlatStoragePath(page.storage_path)
  if (!DIGIFI_MIME.has(mimeType)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Digifi needs a JPEG, PNG, or WebP photo for this page.',
    })
  }
  const bucket = resolvePlatOwnedStorageOrThrow(
    page.user_id,
    page.storage_bucket,
    page.storage_path,
    PLAT_UPLOAD_BUCKET
  )
  const { data, error } = await service.storage
    .from(bucket)
    .download(page.storage_path)
  if (error || !data) {
    console.error('[plat-digifi] download failed:', error?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not download page image' })
  }
  return { buffer: Buffer.from(await data.arrayBuffer()), mimeType }
}

async function scanPlatPage(input: {
  service: Service
  page: SpreadPage
  sessionId: string
  layout: PlatLogbookLayout
  pageSide: 'left' | 'right'
  fewShotExamples: DigifiFewShotPair[]
  sessionPriorPages?: DigifiSessionPriorPage[]
}): Promise<DigifiScanRow[]> {
  const image = await downloadPageImage(input.service, input.page)
  const splitIndex =
    input.layout.splitIndex && input.layout.splitIndex > 0
      ? input.layout.splitIndex
      : Math.max(1, Math.ceil(input.layout.columns.length / 2))
  const meta: DigifiScanMetaInput = {
    spreadId: input.sessionId,
    pageSide: input.pageSide,
    layout: input.layout.layout,
    rowCount: input.layout.defaultRowCount,
    twoPageSplitIndex: Math.min(99, Math.max(1, splitIndex)),
    defaultYear: null,
    templateName: input.layout.name,
    columns: input.layout.columns.map((column) => ({
      id: column.id,
      label: column.label,
      fieldKey: column.fieldKey,
      order: column.order,
      categoryClassValue: column.categoryClassValue,
      columnKind: column.columnKind,
    })),
  }
  const scanResult = await scanLogbookImage({
    imageBase64: image.buffer.toString('base64'),
    mimeType: image.mimeType,
    meta,
    openrouterModel: getDigifiEnv().openrouterPlatModel,
    fewShotExamples: input.fewShotExamples,
    sessionPriorPages: input.sessionPriorPages,
  })
  const targetColumns = buildTargetColumns(meta)
  const sanitized = sanitizeDigifiScanRows(scanResult.rows, targetColumns, meta.rowCount)
  const normalizedRows = normalizeScanRows(sanitized.rows, meta.columns, meta.defaultYear)
  try {
    const personalized = await personalizeDigifiScanRows({
      userId: input.page.user_id,
      supabase: input.service,
      rows: sanitized.rows,
      normalizedRows,
      columns: meta.columns,
    })
    return personalized.rows
  } catch (error) {
    console.warn('[plat-digifi] personalization skipped:', error)
    return normalizedRows
  }
}

export async function runPlatSpreadDigifi(input: {
  service: Service
  staff: { userId: string; role: PlatformRole }
  sessionId: string
  pageIds: string[]
  force: boolean
}): Promise<{ cached: boolean; ocrJson: Record<string, unknown> }> {
  const { data: session, error: sessionError } = await input.service
    .from('plat_upload_sessions')
    .select('id, logbook_layout')
    .eq('id', input.sessionId)
    .maybeSingle()
  if (sessionError) {
    console.error('[plat-digifi] session lookup failed:', sessionError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load session' })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }

  const { data: pages, error: pagesError } = await input.service
    .from('plat_pages')
    .select(
      'id, user_id, session_id, assigned_worker_id, storage_bucket, storage_path, page_side, ocr_json'
    )
    .in('id', input.pageIds)
  if (pagesError) {
    console.error('[plat-digifi] page lookup failed:', pagesError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load spread pages' })
  }
  const spreadPages = (pages ?? []) as SpreadPage[]
  if (spreadPages.length !== input.pageIds.length) {
    throw createError({ statusCode: 404, statusMessage: 'Spread page not found' })
  }
  if (spreadPages.some((page) => page.session_id !== input.sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Pages do not belong to this session' })
  }
  if (
    spreadPages.some(
      (page) => !canAccessPlatPage(input.staff.role, input.staff.userId, page.assigned_worker_id)
    )
  ) {
    throw createError({ statusCode: 403, statusMessage: 'Page is assigned to another worker' })
  }

  const primary = platPrimarySpreadPage(spreadPages)
  if (!primary) {
    throw createError({ statusCode: 400, statusMessage: 'Spread has no pages' })
  }
  if (platSpreadOcrCacheHit(primary.ocr_json, input.force) && primary.ocr_json) {
    return { cached: true, ocrJson: primary.ocr_json }
  }

  if (!isDigifiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Digifi scanning is not configured on this server',
    })
  }

  const layout = parsePlatLogbookLayout(session.logbook_layout) ?? defaultPlatLogbookLayout()
  const left =
    spreadPages.find((page) => page.page_side === 'left') ??
    spreadPages.find((page) => page.page_side === 'single') ??
    primary
  const right = spreadPages.find((page) => page.page_side === 'right') ?? null

  let fewShotExamples: DigifiFewShotPair[] = []
  try {
    fewShotExamples = await loadDigifiFewShotExamples(input.service, left.user_id)
  } catch (error) {
    console.warn('[plat-digifi] few-shot examples skipped:', error)
  }

  try {
    const leftRows = await scanPlatPage({
      service: input.service,
      page: left,
      sessionId: input.sessionId,
      layout,
      pageSide: 'left',
      fewShotExamples,
    })
    const rightRows = right
      ? await scanPlatPage({
          service: input.service,
          page: right,
          sessionId: input.sessionId,
          layout,
          pageSide: layout.layout === 'two-page' ? 'right' : 'left',
          fewShotExamples,
          sessionPriorPages: [{ pageSide: 'left', rows: leftRows }],
        })
      : []
    const merged = mergePlatSpreadScanRows(leftRows, rightRows)
    const platRows = platRowsFromDigifiScan(merged, layout.columns)
    const ocrJson = {
      platRows,
      leftRows,
      rightRows,
      layoutName: layout.name,
    }
    const { error: updateError } = await input.service
      .from('plat_pages')
      .update({ ocr_json: ocrJson, ai_extracted: { rows: platRows } })
      .eq('id', primary.id)
    if (updateError) {
      console.error('[plat-digifi] cache persist failed:', updateError.message)
      throw createError({ statusCode: 500, statusMessage: 'Could not save Digifi result' })
    }
    return { cached: false, ocrJson }
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    const msg = error instanceof Error ? error.message : 'Scan failed'
    if (msg === 'DIGIFI_NOT_CONFIGURED') {
      throw createError({ statusCode: 503, statusMessage: 'Digifi scanning is not configured' })
    }
    if (error instanceof DigifiExtractorError && error.code === 'CAPACITY') {
      throw createError({
        statusCode: 503,
        statusMessage: 'The AI scan service is busy right now. Wait a minute and try again.',
      })
    }
    console.error('[plat-digifi] scan error:', msg)
    throw createError({
      statusCode: 502,
      statusMessage: 'Could not read the logbook page. Try a clearer photo or different lighting.',
    })
  }
}
