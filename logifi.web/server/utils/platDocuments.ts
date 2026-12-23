import { randomUUID } from 'node:crypto'
import { isUuid } from './platUpload'

export const PLAT_DOCUMENTS_BUCKET = 'plat-documents'
export const PLAT_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024
export const PLAT_DOCUMENT_PILOT_NOTE_MAX = 500
export const PLAT_DOCUMENT_FILE_NAME_MAX = 200

const ALLOWED_EXTENSIONS = new Set([
  'xlsx',
  'xls',
  'csv',
  'tsv',
  'pdf',
  'txt',
  'json',
  'zip',
  'numbers',
  'png',
  'jpg',
  'jpeg',
])

export const PLAT_DOCUMENT_ALLOWED_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/tab-separated-values',
  'application/pdf',
  'text/plain',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.apple.numbers',
  'application/x-iwork-numbers-sffnumbers',
  'image/jpeg',
  'image/png',
  'application/octet-stream',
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

export function extensionForPlatDocumentFileName(fileName: string): string | null {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return null
  const ext = base.slice(dot + 1).toLowerCase()
  return ALLOWED_EXTENSIONS.has(ext) ? ext : null
}

export function inferPlatDocumentMime(mime: string, fileName = ''): string {
  const trimmed = mime.trim().toLowerCase()
  if (PLAT_DOCUMENT_ALLOWED_MIME.has(trimmed) && trimmed !== 'application/octet-stream') {
    return trimmed
  }
  const ext = extensionForPlatDocumentFileName(fileName)
  if (ext && EXT_TO_MIME[ext]) return EXT_TO_MIME[ext]
  return trimmed
}

export function isAllowedPlatDocumentMime(mime: string, fileName: string): boolean {
  const ext = extensionForPlatDocumentFileName(fileName)
  if (!ext) return false
  const normalized = inferPlatDocumentMime(mime, fileName)
  if (normalized === 'application/octet-stream') return true
  return PLAT_DOCUMENT_ALLOWED_MIME.has(normalized)
}

export function isAllowedPlatDocumentSize(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes > 0 && sizeBytes <= PLAT_DOCUMENT_MAX_BYTES
}

export function sanitizePlatDocumentFileName(fileName: string): string | null {
  if (!fileName || typeof fileName !== 'string') return null
  let base = fileName.replace(/\\/g, '/').split('/').pop() ?? ''
  base = base.replace(/[\0-\x1f\x7f]/g, '').trim()
  if (!base || base === '.' || base === '..') return null
  if (base.includes('..')) return null
  const ext = extensionForPlatDocumentFileName(base)
  if (!ext) return null
  const namePart = base.slice(0, base.length - ext.length - 1)
  const safeName = namePart.replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/\s+/g, ' ').trim()
  const rebuilt = `${safeName || 'document'}.${ext}`
  if (rebuilt.length > PLAT_DOCUMENT_FILE_NAME_MAX) {
    const keepExt = `.${ext}`
    const maxStem = PLAT_DOCUMENT_FILE_NAME_MAX - keepExt.length
    return `${(safeName || 'document').slice(0, Math.max(1, maxStem))}${keepExt}`
  }
  return rebuilt
}

export function buildPlatDocumentStoragePath(
  userId: string,
  sessionId: string,
  documentId: string,
  fileName: string
): string | null {
  const safeName = sanitizePlatDocumentFileName(fileName)
  if (!safeName || !isUuid(userId) || !isUuid(sessionId) || !isUuid(documentId)) return null
  return `${userId}/plat-docs/${sessionId}/${documentId}-${safeName}`
}

export function isSafePlatDocumentStoragePath(
  storagePath: string,
  userId: string,
  sessionId: string,
  documentId: string,
  fileName: string
): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false
  const prefix = `${userId}/plat-docs/${sessionId}/`
  if (!storagePath.startsWith(prefix)) return false
  const safeName = sanitizePlatDocumentFileName(fileName)
  if (!safeName) return false
  return storagePath === `${prefix}${documentId}-${safeName}`
}

export function newPlatDocumentId(): string {
  return randomUUID()
}

export function formatPlatDocumentBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}