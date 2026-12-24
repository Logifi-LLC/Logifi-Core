import type { DigifiFewShotPair } from '../../app/utils/digifiFewShot'
import type { DigifiSessionPriorPage } from './digifiSessionContext'
import type { DigifiScanRow, DigifiScanStrategy } from '../../app/utils/digifiTypes'
import type { DigifiScanMetaInput } from './digifiSchema'

export type DigifiProvider = 'gemini' | 'anthropic' | 'openrouter'

export type DigifiExtractorErrorCode = 'CAPACITY' | 'CONFIG' | 'INVALID_RESPONSE' | 'UNKNOWN'

/** @deprecated Use DigifiExtractorError */
export type DigifiGeminiErrorCode = DigifiExtractorErrorCode

export class DigifiExtractorError extends Error {
  readonly code: DigifiExtractorErrorCode
  readonly modelsAttempted: string[]

  constructor(
    message: string,
    code: DigifiExtractorErrorCode,
    modelsAttempted: string[] = []
  ) {
    super(message)
    this.name = 'DigifiExtractorError'
    this.code = code
    this.modelsAttempted = modelsAttempted
  }
}

/** @deprecated Use DigifiExtractorError */
export class DigifiGeminiError extends DigifiExtractorError {
  constructor(
    message: string,
    code: DigifiExtractorErrorCode,
    modelsAttempted: string[] = []
  ) {
    super(message, code, modelsAttempted)
    this.name = 'DigifiGeminiError'
  }
}

export interface DigifiImagePart {
  label: string
  imageBase64: string
  mimeType: string
}

export interface ScanLogbookImageOptions {
  imageBase64: string
  mimeType: string
  meta: DigifiScanMetaInput
  fewShotExamples?: DigifiFewShotPair[]
  sessionPriorPages?: DigifiSessionPriorPage[]
  chunkImages?: Array<{
    partName: string
    rowStart: number
    rowEnd: number
    imageBase64: string
    mimeType: string
  }>
  /** OpenRouter model id; defaults to NUXT_DIGIFI_OPENROUTER_MODEL (Plat passes NUXT_DIGIFI_OPENROUTER_PLAT_MODEL). */
  openrouterModel?: string
  /** When set, each Gemini generateContent call is logged to digifi_scan_events. */
  scanEventContext?: {
    userId: string
    scanSessionId: string
    spreadId: string
    pageSide: 'left' | 'right'
  }
}

export interface DigifiScanTimings {
  primaryMs: number
  rescueMs: number
  totalMs: number
}

export interface DigifiScanResult {
  rows: DigifiScanRow[]
  modelUsed: string
  providerUsed: DigifiProvider
  strategyUsed: DigifiScanStrategy
  chunkCount: number
  rescueAttempted: boolean
  rescueRecoveredCount: number
  duplicateRowIndices: number[]
  fallbackUsed: boolean
  modelsAttempted: string[]
  apiCallCount: number
  timings: DigifiScanTimings
}

export interface DigifiCallStats {
  apiRequests: number
}
