import type { ExportResult } from '../logbookDataBridge/types'

/** Downloadable logbook export variants for other apps, AI, and totals. */
export type LogbookExportFormatId =
  | 'foreflight'
  | 'logten'
  | 'myflightbook'
  | 'generic'
  | 'ai-assistant'
  | 'ai-assistant-json'
  | 'totals-summary'
  | 'zip-all'

export interface LogbookExportArtifact extends ExportResult {
  format: LogbookExportFormatId
}

export interface LogbookExportButtonSpec {
  format: LogbookExportFormatId
  label: string
  /** One-line hint for the destination app import flow. */
  importHint: string
  filenameExtension: string
}

export const LOGBOOK_EXPORT_BUTTON_SPECS: LogbookExportButtonSpec[] = [
  {
    format: 'foreflight',
    label: 'ForeFlight',
    importHint:
      'ForeFlight Web: Logbook, then Import, and choose the ForeFlight CSV template with aircraft hangar rows.',
    filenameExtension: 'csv',
  },
  {
    format: 'logten',
    label: 'LogTen Pro',
    importHint:
      'LogTen on Mac or iOS: use Open in LogTen from a logten:// link, or import the JSON entities package if your build supports it.',
    filenameExtension: 'json',
  },
  {
    format: 'myflightbook',
    label: 'MyFlightbook',
    importHint: 'MyFlightbook.com: Logbook, View Logbook, Import, and choose CSV.',
    filenameExtension: 'csv',
  },
  {
    format: 'generic',
    label: 'Logbook CSV',
    importHint:
      'Full Logifi export with entry IDs. Re-import in Logifi to update matching flights without double counting.',
    filenameExtension: 'csv',
  },
  {
    format: 'ai-assistant',
    label: 'For AI assistants',
    importHint: 'Markdown summary with a TOON flight table for ChatGPT, Claude, or similar tools.',
    filenameExtension: 'md',
  },
]