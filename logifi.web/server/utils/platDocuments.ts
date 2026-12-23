import { randomUUID } from 'node:crypto'
import { isUuid } from './platUpload'

export const PLAT_DOCUMENTS_BUCKET = 'plat-documents'
export const PLAT_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024
export const PLAT_DOCUMENT_FILE_NAME_MAX = 200
export const PLAT_DOCUMENT_NOTE_MAX = 500

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g

export const PLAT_DOCUMENT_ALLOWED_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/tab-separated-values',
  'application/pdf',
  'text/plain',
  'application/json',
  'application/zip',
  'application/x-iwork-numbers-sffnumbers',
  'application/vnd.apple.numbers',
  'image/png',
  'image/jpeg',
])

const EXT_TO_MIME: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  pdf: 'application/pdf',
  txt: 'text/plain',
  json: 'application/json',
  zip: 'application/zip',
  numbers: 'application/vnd.apple.numbers',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

const ALLOWED_EXTENSIONS = new Set(Object.keys(EXT_TO_MIME))

export function inferPlatDocumentMime(mime: string, fileName = ''): string {
  const trimmed = mime.trim().toLowerCase()
  if (PLAT_DOCUMENT_ALLOWED_MIME.has(trimmed)) return trimmed
  const ext = fileExtension(fileName)
  return EXT_TO_MIME[ext] ?? trimmed
}

export function isAllowedPlatDocumentMime(mime: string): boolean {
  return PLAT_DOCUMENT_ALLOWED_MIME.has(mime)
}

export function isAllowedPlatDocumentExtension(fileName: string): boolean {
  const ext = fileExtension(fileName)
  return ext.length > 0 && ALLOWED_EXTENSIONS.has(ext)
}

export function isAllowedPlatDocumentSize(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes > 0 && sizeBytes <= PLAT_DOCUMENT_MAX_BYTES
}

export function fileExtension(fileName: string): string {
  const base = basenameOnly(fileName)
  const idx = base.lastIndexOf('.')
  if (idx <= 0) return ''
  return base.slice(idx + 1).toLowerCase()
}

export function basenameOnly(fileName: string): string {
  const normalized = fileName.replace(/\\/g, '/').trim()
  const parts = normalized.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? normalized
}

export function sanitizePlatDocumentFileName(fileName: string): string | null {
  let base = basenameOnly(fileName)
  base = base.replace(CONTROL_CHARS, '').trim()
  base = base.replace(/[^a-zA-Z0-9._ -]+/g, '_')
  base = base.replace(/\s+/g, ' ').trim()
  if (!base || base === '.' || base === '..') return null
  if (!isAllowedPlatDocumentExtension(base)) return null
  if (base.length > PLAT_DOCUMENT_FILE_NAME_MAX) {
    const ext = fileExtension(base)
    const stem = base.slice(0, base.length - ext.length - 1)
    const maxStem = PLAT_DOCUMENT_FILE_NAME_MAX - ext.length - 1
    base = `${stem.slice(0, Math.max(1, maxStem))}.${ext}`
  }
  return base
}

export function newPlatDocumentId(): string {
  return randomUUID()
}

export function buildPlatDocumentStoragePath(
  userId: string,
  sessionId: string,
  documentId: string,
  sanitizedFileName: string
): string | null {
  if (!isUuid(userId) || !isUuid(sessionId) || !isUuid(documentId)) return null
  if (!sanitizedFileName || sanitizedFileName.includes('/') || sanitizedFileName.includes('..')) {
    return null
  }
  return `${userId}/plat-docs/${sessionId}/${documentId}-${sanitizedFileName}`
}

export function isSafePlatDocumentStoragePath(
  storagePath: string,
  userId: string,
  sessionId: string,
  documentId: string,
  sanitizedFileName: string
): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false
  const expected = buildPlatDocumentStoragePath(userId, sessionId, documentId, sanitizedFileName)
  return expected !== null && storagePath === expected
}

export function storageObjectNameForPlatDocumentPath(storagePath: string): string {
  const parts = storagePath.split('/')
  return parts[parts.length - 1] ?? storagePath
}