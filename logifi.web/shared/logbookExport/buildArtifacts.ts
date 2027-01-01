import {
  exportToForeFlight,
  exportToLogifiNative,
  exportToMyFlightbook,
  buildExportFilename,
} from '../logbookDataBridge/exportService'
import type { ExportBuildOptions } from '../logbookDataBridge/types'
import type { LogEntry } from '../../app/utils/logbookTypes'
import { buildLogTenPackage } from '../../app/utils/logtenHandoff'
import { buildAiAssistantJson, buildAiAssistantMarkdown } from './aiExport'
import { buildTotalsSummaryHtml } from './totalsSummaryDocument'
import { filterEntriesForExport } from './filterEntries'
import type { LogbookExportArtifact, LogbookExportFormatId } from './types'

/**
 * ForeFlight headers: FOREFLIGHT_* in exportMappers.ts (mirrors ForeFlightImporterDriver / fileParser).
 * MyFlightbook headers: MYFLIGHTBOOK_HEADERS in exportMappers.ts (mirrors MyFlightBookImporterDriver).
 * Logbook CSV headers: LOGIFI_NATIVE_HEADERS in exportMappers.ts (same as Settings Export logbook CSV).
 * LogTen JSON: buildLogTenPackage in app/utils/logtenHandoff.ts (entity_name Flight fields).
 */

function resolveBaseDate(options?: ExportBuildOptions): string {
  return options?.baseDate ?? new Date().toISOString().split('T')[0] ?? ''
}

export function buildLogTenJsonExport(
  entries: LogEntry[],
  options?: ExportBuildOptions,
): LogbookExportArtifact {
  const baseDate = resolveBaseDate(options)
  const payload = buildLogTenPackage(entries)
  return {
    format: 'logten',
    filename: `logifi-export-logten-package-${baseDate}.json`,
    mimeType: 'application/json;charset=utf-8',
    content: JSON.stringify(payload, null, 2),
  }
}

export function buildLogbookExportArtifact(
  format: LogbookExportFormatId,
  allEntries: LogEntry[],
  options?: ExportBuildOptions,
): LogbookExportArtifact | Uint8Array {
  const external = filterEntriesForExport(allEntries, { includeAmendmentsAndVoids: false })

  switch (format) {
    case 'foreflight': {
      const result = exportToForeFlight(external, options)
      return { format, ...result }
    }
    case 'myflightbook': {
      const result = exportToMyFlightbook(external, options)
      return { format, ...result }
    }
    case 'generic': {
      const result = exportToLogifiNative(allEntries, options)
      return { format, ...result }
    }
    case 'logten':
      return buildLogTenJsonExport(external, options)
    case 'ai-assistant': {
      const md = buildAiAssistantMarkdown(external, options)
      return {
        format,
        filename: md.filename,
        mimeType: 'text/markdown;charset=utf-8',
        content: md.content,
      }
    }
    case 'ai-assistant-json': {
      const json = buildAiAssistantJson(external, options)
      return {
        format,
        filename: json.filename,
        mimeType: 'application/json;charset=utf-8',
        content: json.content,
      }
    }
    case 'totals-summary': {
      const html = buildTotalsSummaryHtml(external, resolveBaseDate(options))
      return { format, ...html }
    }
    case 'zip-all':
      throw new Error('Use buildLogbookExportZip for zip-all')
    default: {
      const _exhaustive: never = format
      return _exhaustive
    }
  }
}

export async function buildLogbookExportZip(
  allEntries: LogEntry[],
  options?: ExportBuildOptions,
): Promise<{ filename: string; mimeType: string; bytes: Uint8Array }> {
  const baseDate = resolveBaseDate(options)
  const formats: LogbookExportFormatId[] = [
    'foreflight',
    'logten',
    'myflightbook',
    'generic',
    'ai-assistant',
    'ai-assistant-json',
    'totals-summary',
  ]
  const files: Record<string, Uint8Array> = {}
  for (const format of formats) {
    const artifact = buildLogbookExportArtifact(format, allEntries, options) as LogbookExportArtifact
    const encoder = new TextEncoder()
    let bytes = encoder.encode(artifact.content)
    if (artifact.bom && !artifact.content.startsWith('\uFEFF')) {
      const bom = encoder.encode('\uFEFF')
      const merged = new Uint8Array(bom.length + bytes.length)
      merged.set(bom, 0)
      merged.set(bytes, bom.length)
      bytes = merged
    }
    files[artifact.filename] = bytes
  }
  const { zipSync } = await import('fflate')
  const bytes = zipSync(files)
  return {
    filename: `logifi-logbook-exports-${baseDate}.zip`,
    mimeType: 'application/zip',
    bytes,
  }
}

export function logbookExportFilenameForFormat(
  format: LogbookExportFormatId,
  options?: ExportBuildOptions,
): string {
  if (format === 'zip-all') {
    return `logifi-logbook-exports-${resolveBaseDate(options)}.zip`
  }
  if (format === 'logten') {
    return buildLogTenJsonExport([], options).filename
  }
  if (format === 'ai-assistant') {
    return buildAiAssistantMarkdown([], options).filename
  }
  if (format === 'ai-assistant-json') {
    return buildAiAssistantJson([], options).filename
  }
  if (format === 'totals-summary') {
    return buildTotalsSummaryHtml([], resolveBaseDate(options)).filename
  }
  if (format === 'foreflight') {
    return buildExportFilename('foreflight', options)
  }
  if (format === 'myflightbook') {
    return buildExportFilename('myflightbook', options)
  }
  if (format === 'generic') {
    return buildExportFilename('logifi-native', options)
  }
  return `logifi-export-${format}-${resolveBaseDate(options)}`
}