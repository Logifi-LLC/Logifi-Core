import { createError, getRouterParam, setHeader } from 'h3'
import type { H3Event } from 'h3'
import {
  buildLogbookExportArtifact,
  buildLogbookExportZip,
  type LogbookExportFormatId,
} from '../../shared/logbookExport'
import { getUserIdFromEvent } from './supabase'
import { requireLogifiAdmin } from './platAuth'
import { isUuid } from './platUpload'
import { loadLogbookEntriesAsService, loadLogbookEntriesForUser } from './logbookExportEntries'

const FORMAT_ALIASES: Record<string, LogbookExportFormatId> = {
  foreflight: 'foreflight',
  logten: 'logten',
  myflightbook: 'myflightbook',
  generic: 'generic',
  csv: 'generic',
  'ai-assistant': 'ai-assistant',
  'ai-md': 'ai-assistant',
  'ai-json': 'ai-assistant-json',
  'ai-assistant-json': 'ai-assistant-json',
  'totals-summary': 'totals-summary',
  totals: 'totals-summary',
  zip: 'zip-all',
  'zip-all': 'zip-all',
  all: 'zip-all',
}

function parseFormat(raw: string | undefined): LogbookExportFormatId {
  const key = (raw ?? '').toLowerCase()
  const mapped = FORMAT_ALIASES[key]
  if (!mapped) {
    throw createError({ statusCode: 404, statusMessage: 'Unknown export format' })
  }
  return mapped
}

async function resolveEntries(event: H3Event, targetUserId: string, asAdmin: boolean) {
  if (asAdmin) {
    return loadLogbookEntriesAsService(targetUserId)
  }
  return loadLogbookEntriesForUser(event, targetUserId)
}

export async function handleLogbookExportGet(
  event: H3Event,
  options: { targetUserId?: string; requireAdmin?: boolean },
): Promise<Buffer | string | Uint8Array> {
  const format = parseFormat(getRouterParam(event, 'format'))
  const authUserId = await getUserIdFromEvent(event)
  if (!authUserId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  let targetUserId = authUserId
  if (options.targetUserId) {
    if (!isUuid(options.targetUserId)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid pilot id' })
    }
    if (options.targetUserId !== authUserId) {
      await requireLogifiAdmin(event)
      targetUserId = options.targetUserId
    }
  } else if (options.requireAdmin) {
    await requireLogifiAdmin(event)
  }

  const entries = await resolveEntries(event, targetUserId, targetUserId !== authUserId)

  if (format === 'zip-all') {
    const zip = await buildLogbookExportZip(entries)
    setHeader(event, 'Content-Type', zip.mimeType)
    setHeader(event, 'Content-Disposition', `attachment; filename="${zip.filename}"`)
    return zip.bytes
  }

  const artifact = buildLogbookExportArtifact(format, entries) as {
    filename: string
    mimeType: string
    content: string
    bom?: boolean
  }
  const body =
    artifact.bom && !artifact.content.startsWith('\uFEFF')
      ? `\uFEFF${artifact.content}`
      : artifact.content
  setHeader(event, 'Content-Type', artifact.mimeType)
  setHeader(event, 'Content-Disposition', `attachment; filename="${artifact.filename}"`)
  return body
}