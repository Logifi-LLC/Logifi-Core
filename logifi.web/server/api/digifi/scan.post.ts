import { defineEventHandler, readMultipartFormData, createError } from 'h3'
import { randomUUID } from 'node:crypto'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { digifiScanMetaSchema } from '../../utils/digifiSchema'
import { digifiModelUnavailableMessage, getDigifiEnv, isDigifiConfigured } from '../../utils/digifiEnv'
import { DigifiExtractorError } from '../../utils/digifiExtractorTypes'
import { scanLogbookImage } from '../../utils/digifiExtractor'
import { buildTargetColumns } from '../../utils/digifiPrompt'
import { normalizeScanRows } from '../../utils/digifiNormalize'
import { sanitizeDigifiScanRows } from '../../utils/digifiScanSanitize'
import { personalizeDigifiScanRows } from '../../utils/digifiPersonalization'
import { analyzeDigifiScanRows } from '../../../app/utils/digifiScanDiagnostics'
import { foldExtractedPilotIntoRemarks } from '../../../app/utils/digifiRemarksPilotMatch'
import {
  applyRemarksMergeSuspectMeta,
  findRemarksMergeSuspects,
  formatPageFooterDropMessage,
} from '../../../app/utils/digifiScanRowReview'
import { assertCanScanSpread, consumeCreditForSpread, refundSpreadScanCredit } from '../../utils/creditsBalance'
import { buildDigifiScanSessionPayload } from '../../utils/digifiScanPayload'
import { finalizeDigifiScanBilling } from '../../utils/digifiScanBilling'
import { loadDigifiFewShotExamples } from '../../utils/digifiFewShot'
import { loadDigifiSpreadSessionContext } from '../../utils/digifiSessionContext'
import { reportPilotImpact, reportPilotImpactHttpFailure } from '../../utils/sentryPilotImpact'

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])

function extForMime(mime: string): string {
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  return 'jpg'
}

/**
 * Digifi: scan a paper logbook page image and return structured grid rows.
 * Multipart: `image` (file), `meta` (JSON string).
 * Requires Authorization: Bearer <supabase_access_token>.
 */
export default defineEventHandler(async (event) => {
  const requestStartedAt = Date.now()
  const t: Record<string, number> = {}
  const mark = (key: string) => {
    t[key] = Date.now()
  }

  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  if (!isDigifiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Digifi scanning is not configured on this server',
    })
  }

  const env = getDigifiEnv()

  const supabase = getSupabaseClient(event)
  const service = getSupabaseServiceClient()

  if (!service) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Digifi scanning is not configured on this server',
    })
  }

  mark('afterAuth')
  const parts = await readMultipartFormData(event)
  if (!parts?.length) {
    throw createError({ statusCode: 400, statusMessage: 'Expected multipart form with image and meta' })
  }

  let imageBuffer: Buffer | null = null
  let imageMime = ''
  let metaRaw = ''
  const extraImageParts = new Map<string, { buffer: Buffer; mimeType: string }>()

  for (const part of parts) {
    if (part.name === 'image' && part.data) {
      imageBuffer = Buffer.from(part.data)
      imageMime = part.type || 'image/jpeg'
    } else if (part.name === 'meta' && part.data) {
      metaRaw = Buffer.from(part.data).toString('utf8')
    } else if (part.name && part.data) {
      extraImageParts.set(part.name, {
        buffer: Buffer.from(part.data),
        mimeType: part.type || 'image/jpeg',
      })
    }
  }

  if (!imageBuffer?.length || !metaRaw) {
    throw createError({ statusCode: 400, statusMessage: 'Missing image or meta field' })
  }

  let meta
  try {
    meta = digifiScanMetaSchema.parse(JSON.parse(metaRaw))
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid meta JSON' })
  }

  if (imageBuffer.length > env.maxImageBytes) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Image is too large. Please use a smaller photo (max 8 MB).',
    })
  }

  if (!ALLOWED_MIME.has(imageMime)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unsupported image type. Use JPEG, PNG, or WebP.',
    })
  }

  const chunkImages = (meta.chunkedScan?.chunks ?? []).map((chunk) => {
    const part = extraImageParts.get(chunk.partName)
    if (!part?.buffer.length) {
      throw createError({ statusCode: 400, statusMessage: `Missing Digifi chunk image: ${chunk.partName}` })
    }
    if (!ALLOWED_MIME.has(part.mimeType)) {
      throw createError({
        statusCode: 400,
        statusMessage: `Unsupported chunk image type for ${chunk.partName}. Use JPEG, PNG, or WebP.`,
      })
    }
    return {
      ...chunk,
      imageBase64: part.buffer.toString('base64'),
      mimeType: part.mimeType,
      byteLength: part.buffer.length,
    }
  })

  const totalUploadBytes = imageBuffer.length + chunkImages.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  if (totalUploadBytes > env.maxImageBytes * 4) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Digifi upload is too large after generating row-band images. Try a smaller or more tightly cropped photo.',
    })
  }

  if (meta.layout === 'two-page' && meta.pageSide === 'right') {
    const { count: leftCount } = await supabase
      .from('digifi_scan_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('spread_id', meta.spreadId)
      .eq('page_side', 'left')

    if (!leftCount) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Scan the left page first when using two-page layout.',
      })
    }
  }

  const scanEligibility = await assertCanScanSpread(service, userId, meta.spreadId)
  if (!scanEligibility.allowed) {
    throw createError({
      statusCode: 402,
      statusMessage: 'Insufficient credits. Add pages from your dashboard.',
    })
  }

  const reservedCredit = await consumeCreditForSpread(service, userId, {
    spreadId: meta.spreadId,
    layout: meta.layout,
  })
  if (!reservedCredit.ok) {
    throw createError({
      statusCode: 402,
      statusMessage: 'Insufficient credits. Add pages from your dashboard.',
    })
  }

  mark('afterCreditCheck')

  const scanId = randomUUID()
  const ext = extForMime(imageMime)
  const storagePath = `${userId}/${scanId}.${ext}`

  let storageUploaded = false
  if (service) {
    const { error: uploadError } = await service.storage
      .from('digifi-scans')
      .upload(storagePath, imageBuffer, {
        contentType: imageMime,
        upsert: false,
      })
    if (uploadError) {
      console.error('[digifi] storage upload failed:', uploadError.message)
      reportPilotImpact('digifi', 'Digifi scan image storage upload failed', {
        userId,
        fingerprint: ['digifi', 'storage_upload'],
        extra: { phase: 'storage_upload' },
      })
    } else {
      storageUploaded = true
    }
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  const { error: stubSessionInsertError } = await supabase.from('digifi_scan_sessions').insert({
    id: scanId,
    user_id: userId,
    storage_path: storagePath,
    page_side: meta.pageSide,
    spread_id: meta.spreadId,
    template_name: meta.templateName ?? null,
    layout: meta.layout,
    row_count: meta.rowCount,
    expires_at: expiresAt,
    scan_payload: null,
  })

  let scanSessionStubCreated = !stubSessionInsertError
  if (stubSessionInsertError) {
    console.error(
      '[digifi] scan session stub insert failed (scan events may not link):',
      stubSessionInsertError.message,
      stubSessionInsertError.code ?? ''
    )
    reportPilotImpact('digifi', 'Digifi scan session stub insert failed', {
      userId,
      fingerprint: ['digifi', 'session_stub_insert'],
      extra: { phase: 'session_stub_insert', code: stubSessionInsertError.code ?? '' },
    })
  }

  let fewShotExamples: Awaited<ReturnType<typeof loadDigifiFewShotExamples>> = []
  try {
    fewShotExamples = await loadDigifiFewShotExamples(supabase, userId)
  } catch (error) {
    console.warn('[digifi] few-shot examples skipped:', error)
  }

  let sessionPriorPages: Awaited<ReturnType<typeof loadDigifiSpreadSessionContext>> = []
  try {
    sessionPriorPages = await loadDigifiSpreadSessionContext(
      supabase,
      userId,
      meta.spreadId,
      meta.pageSide
    )
  } catch (error) {
    console.warn('[digifi] session context skipped:', error)
  }

  let scanResult
  try {
    mark('extractStart')
    scanResult = await scanLogbookImage({
      imageBase64: imageBuffer.toString('base64'),
      mimeType: imageMime,
      meta,
      chunkImages,
      fewShotExamples,
      sessionPriorPages,
      scanEventContext: {
        userId,
        scanSessionId: scanId,
        spreadId: meta.spreadId,
        pageSide: meta.pageSide,
      },
    })
    mark('afterExtract')
  } catch (e) {
    if (reservedCredit.charged) {
      try {
        await refundSpreadScanCredit(service, userId, meta.spreadId)
      } catch (refundError) {
        console.error('[digifi] failed to refund credit after scan error:', refundError)
      }
    }

    if (scanSessionStubCreated && service) {
      const { error: rollbackError } = await service
        .from('digifi_scan_sessions')
        .delete()
        .eq('id', scanId)
      if (rollbackError) {
        console.warn('[digifi] failed to roll back scan session after extraction error:', rollbackError.message)
      } else {
        scanSessionStubCreated = false
      }
    }

    // The 48h purge walks session rows, so a photo without a row would never be deleted.
    if (storageUploaded && service && !scanSessionStubCreated) {
      const { error: removeError } = await service.storage.from('digifi-scans').remove([storagePath])
      if (removeError) {
        console.warn('[digifi] failed to remove scan image after extraction error:', removeError.message)
      }
    }

    const msg = e instanceof Error ? e.message : 'Scan failed'
    if (msg === 'DIGIFI_NOT_CONFIGURED') {
      throw createError({ statusCode: 503, statusMessage: 'Digifi scanning is not configured' })
    }
    if (e instanceof DigifiExtractorError && e.code === 'CAPACITY') {
      console.error('[digifi] capacity error:', msg, 'models:', e.modelsAttempted.join(' → '))
      reportPilotImpactHttpFailure(
        'digifi',
        'Digifi scan capacity error',
        503,
        userId,
        { phase: 'extract', reason: 'capacity' }
      )
      throw createError({
        statusCode: 503,
        statusMessage:
          'The AI scan service is busy right now. Wait a minute and try again.',
      })
    }
    if (
      e instanceof DigifiExtractorError &&
      (e.code === 'CONFIG' || msg.includes('404'))
    ) {
      console.error('[digifi] model error:', msg, 'models:', e.modelsAttempted.join(' → '))
      reportPilotImpactHttpFailure('digifi', 'Digifi model configuration error', 503, userId, {
        phase: 'extract',
        reason: 'model',
      })
      throw createError({
        statusCode: 503,
        statusMessage: digifiModelUnavailableMessage(getDigifiEnv()),
      })
    }
    if (msg.toLowerCase().includes('fetch failed') || msg.toLowerCase().includes('network error')) {
      console.error('[digifi] network error:', msg)
      reportPilotImpactHttpFailure('digifi', 'Digifi scan network error', 503, userId, {
        phase: 'extract',
        reason: 'network',
      })
      throw createError({
        statusCode: 503,
        statusMessage: 'Could not reach the AI scan service. Check connectivity and try again.',
      })
    }
    console.error('[digifi] scan error:', msg)
    reportPilotImpactHttpFailure('digifi', 'Digifi scan extraction failed', 502, userId, {
      phase: 'extract',
    })
    throw createError({
      statusCode: 502,
      statusMessage: 'Could not read the logbook page. Try a clearer photo or different lighting.',
    })
  }

  const targetColumns = buildTargetColumns(meta)
  const {
    rows: sanitizedRows,
    strippedRowIndices,
    footerOutlierRowIndex,
  } = sanitizeDigifiScanRows(scanResult.rows, targetColumns, meta.rowCount)
  if (strippedRowIndices.length > 0) {
    console.info('[digifi] stripped summary rows:', strippedRowIndices)
  }
  const scanReviewMessages: string[] = []
  if (footerOutlierRowIndex != null) {
    scanReviewMessages.push(formatPageFooterDropMessage(footerOutlierRowIndex))
  }

  const normalizedRows = normalizeScanRows(sanitizedRows, meta.columns, meta.defaultYear)
  mark('afterNormalize')
  let personalizedRows = normalizedRows
  let reviewMessages: string[] = []
  let reviewRequiredCount = 0
  try {
    const personalizationStartedAt = Date.now()
    const personalized = await personalizeDigifiScanRows({
      userId,
      supabase,
      rows: sanitizedRows,
      normalizedRows,
      columns: meta.columns,
    })
    personalizedRows = personalized.rows
    reviewMessages = [...scanReviewMessages, ...personalized.reviewMessages]
    reviewRequiredCount = personalized.reviewRequiredCount
    t.personalizationMs = Date.now() - personalizationStartedAt
  } catch (error) {
    console.error('[digifi] personalization failed:', error)
    reviewMessages = scanReviewMessages
  }

  personalizedRows = foldExtractedPilotIntoRemarks(personalizedRows, meta.columns)

  const mergeSuspects = meta.remarksFocusRows?.length
    ? []
    : findRemarksMergeSuspects(personalizedRows, meta.columns, meta.rowCount)
  if (mergeSuspects.length > 0) {
    personalizedRows = applyRemarksMergeSuspectMeta(personalizedRows, meta.columns, mergeSuspects)
    reviewMessages = [
      ...reviewMessages,
      ...mergeSuspects.map((suspect) => suspect.message),
    ]
    reviewRequiredCount += mergeSuspects.length
  } else if (reviewMessages.length === 0) {
    reviewMessages = scanReviewMessages
  }

  const remarksRescanOffers = mergeSuspects.map((suspect) => ({
    rowIndex: suspect.rowIndex,
    focusRows: suspect.focusRows,
  }))

  let filledCellCount = 0
  for (const row of personalizedRows) {
    for (const v of Object.values(row.cells)) {
      if (v.trim()) filledCellCount++
    }
  }

  const rowDiagnostics = analyzeDigifiScanRows(personalizedRows, meta.rowCount)
  const scanPayload = buildDigifiScanSessionPayload({
    pageSide: meta.pageSide,
    rows: personalizedRows,
    filledCellCount,
    reviewMessages,
    reviewRequiredCount,
    rowsReturned: rowDiagnostics.rowsReturned,
    distinctRowIndices: rowDiagnostics.distinctRowIndices,
    missingRowIndices: rowDiagnostics.missingRowIndices,
    duplicateRowIndices:
      scanResult.duplicateRowIndices.length > 0
        ? scanResult.duplicateRowIndices
        : rowDiagnostics.duplicateRowIndices,
    emptyRowIndices: rowDiagnostics.emptyRowIndices,
    hasGaps: rowDiagnostics.hasGaps,
    strategyUsed: scanResult.strategyUsed,
    chunkCount: scanResult.chunkCount,
    rescueAttempted: scanResult.rescueAttempted,
    rescueRecoveredCount: scanResult.rescueRecoveredCount,
  })

  let sessionPersistError: { message: string } | null = null
  if (scanSessionStubCreated) {
    const { error: updateError } = await service
      .from('digifi_scan_sessions')
      .update({
        model_used: scanResult.modelUsed,
        scan_payload: scanPayload,
      })
      .eq('id', scanId)
    if (updateError) {
      sessionPersistError = updateError
      console.error('[digifi] scan session update failed:', updateError.message, updateError.code ?? '')
      reportPilotImpact('digifi', 'Digifi scan session update failed', {
        userId,
        fingerprint: ['digifi', 'session_update'],
        extra: { phase: 'session_update', code: updateError.code ?? '' },
      })
    }
  } else {
    const { error: insertError } = await supabase.from('digifi_scan_sessions').insert({
      id: scanId,
      user_id: userId,
      storage_path: storagePath,
      page_side: meta.pageSide,
      spread_id: meta.spreadId,
      template_name: meta.templateName ?? null,
      layout: meta.layout,
      row_count: meta.rowCount,
      model_used: scanResult.modelUsed,
      expires_at: expiresAt,
      scan_payload: scanPayload,
    })
    if (insertError) {
      sessionPersistError = insertError
      console.error('[digifi] session insert failed:', insertError.message)
      reportPilotImpact('digifi', 'Digifi scan session insert failed', {
        userId,
        fingerprint: ['digifi', 'session_insert'],
        extra: { phase: 'session_insert', code: insertError.code ?? '' },
      })
    }
  }

  if (sessionPersistError && reservedCredit.charged) {
    try {
      const refund = await refundSpreadScanCredit(service, userId, meta.spreadId)
      reservedCredit.balance = refund.balance
      reservedCredit.charged = false
    } catch (refundError) {
      console.error('[digifi] failed to refund credit after persist error:', refundError)
    }
  }

  let creditResult = await finalizeDigifiScanBilling(service, userId, {
    spreadId: meta.spreadId,
    layout: meta.layout,
    pageSide: meta.pageSide,
    scanId,
    insertError: sessionPersistError,
    fallbackBalance: reservedCredit.balance,
  })
  if (!sessionPersistError) {
    creditResult = {
      ...creditResult,
      charged: creditResult.charged || reservedCredit.charged,
      balance: creditResult.balance,
    }
  } else {
    creditResult = {
      ok: true,
      charged: false,
      balance: reservedCredit.balance,
    }
  }

  const totalMs = Date.now() - requestStartedAt
  const extractMs = t.afterExtract && t.extractStart ? t.afterExtract - t.extractStart : undefined
  const normalizeMs = t.afterNormalize && t.afterExtract ? t.afterNormalize - t.afterExtract : undefined
  console.info('[digifi] scan timing', {
    totalMs,
    extractMs: extractMs ?? null,
    normalizeMs: normalizeMs ?? null,
    personalizationMs: t.personalizationMs ?? null,
    providerUsed: scanResult.providerUsed,
    fallbackUsed: scanResult.fallbackUsed,
    modelsAttempted: scanResult.modelsAttempted,
    apiCallCount: scanResult.apiCallCount,
  })

  return {
    ok: true as const,
    scanId,
    credits: creditResult.balance,
    creditCharged: creditResult.charged,
    rows: personalizedRows,
    filledCellCount,
    modelUsed: scanResult.modelUsed,
    providerUsed: scanResult.providerUsed,
    strategyUsed: scanResult.strategyUsed,
    chunkCount: scanResult.chunkCount,
    rescueAttempted: scanResult.rescueAttempted,
    rescueRecoveredCount: scanResult.rescueRecoveredCount,
    fallbackUsed: scanResult.fallbackUsed,
    modelsAttempted: scanResult.modelsAttempted,
    apiCallCount: scanResult.apiCallCount,
    geminiApiCallCount: scanResult.apiCallCount,
    scanTimings: {
      ...scanResult.timings,
      totalRequestMs: totalMs,
      geminiMs: extractMs ?? scanResult.timings.primaryMs + scanResult.timings.rescueMs,
      normalizeMs: normalizeMs ?? 0,
      personalizationMs: t.personalizationMs ?? 0,
    },
    rowsReturned: rowDiagnostics.rowsReturned,
    distinctRowIndices: rowDiagnostics.distinctRowIndices,
    missingRowIndices: rowDiagnostics.missingRowIndices,
    duplicateRowIndices: scanResult.duplicateRowIndices.length > 0
      ? scanResult.duplicateRowIndices
      : rowDiagnostics.duplicateRowIndices,
    strippedRowIndices,
    emptyRowIndices: rowDiagnostics.emptyRowIndices,
    hasGaps: rowDiagnostics.hasGaps,
    reviewMessages,
    reviewRequiredCount,
    remarksRescanOffers,
  }
})
