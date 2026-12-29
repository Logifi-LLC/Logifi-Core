import { randomBytes, randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { getCompanionCaptureOrigin } from './digifiCapture'

export const PLAT_UPLOAD_BUCKET = 'logbooks'
export const PLAT_UPLOAD_ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])
export const PLAT_UPLOAD_MAX_BYTES = 50 * 1024 * 1024
export const PLAT_UPLOAD_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const PLAT_UPLOAD_DEFAULT_MAX_PHOTOS = 500

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function generatePlatUploadToken(): string {
  return randomBytes(18).toString('base64url')
}

export function buildPlatUploadUrl(event: H3Event, token: string): string {
  return `${getCompanionCaptureOrigin(event)}/plat/upload/${token}`
}

export function extForPlatMime(mime: string): string | null {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/heic') return 'heic'
  if (mime === 'image/heif') return 'heif'
  if (mime === 'application/pdf') return 'pdf'
  return null
}

export function isAllowedPlatMime(mime: string): boolean {
  return PLAT_UPLOAD_ALLOWED_MIME.has(mime)
}

export function isPlatHeicMime(mime: string): boolean {
  const normalized = mime.trim().toLowerCase()
  return normalized === 'image/heic' || normalized === 'image/heif'
}

export function platUploadMimeRejectMessage(mime: string): string {
  if (mime.trim().toLowerCase() === 'application/pdf') {
    return 'PDF is not supported. Photograph or scan each page as JPEG, PNG, WebP, or HEIC.'
  }
  return 'Use JPEG, PNG, WebP, or HEIC photos. PDF is not supported.'
}

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
}

export function inferPlatMime(mime: string, fileName = ''): string {
  const trimmed = mime.trim().toLowerCase()
  if (isAllowedPlatMime(trimmed)) return trimmed
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_MIME[ext] ?? trimmed
}

export function mimeForPlatStoragePath(storagePath: string): string {
  const ext = storagePath.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_MIME[ext] ?? 'application/octet-stream'
}

export function isAllowedPlatSize(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes > 0 && sizeBytes <= PLAT_UPLOAD_MAX_BYTES
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function buildPlatStoragePath(
  userId: string,
  sessionId: string,
  pageId: string,
  mime: string
): string | null {
  const ext = extForPlatMime(mime)
  if (!ext || !isUuid(userId) || !isUuid(sessionId) || !isUuid(pageId)) return null
  return `${userId}/plat/${sessionId}/${pageId}.${ext}`
}

export function isSafePlatStoragePath(
  storagePath: string,
  userId: string,
  sessionId: string,
  pageId?: string
): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false
  const prefix = `${userId}/plat/${sessionId}/`
  if (!storagePath.startsWith(prefix)) return false
  const rest = storagePath.slice(prefix.length)
  if (!rest || rest.includes('/')) return false
  if (pageId) {
    const ext = rest.slice(pageId.length + 1)
    return rest.startsWith(`${pageId}.`) && /^(jpg|png|webp|heic|heif|pdf)$/.test(ext)
  }
  return /^[0-9a-f-]{36}\.(jpg|png|webp|heic|heif|pdf)$/i.test(rest)
}

export type PlatSessionGate =
  | { ok: true }
  | { ok: false; statusCode: number; statusMessage: string }

export function gatePlatUploadSession(session: {
  status: string
  expires_at: string
} | null): PlatSessionGate {
  if (!session) {
    return { ok: false, statusCode: 404, statusMessage: 'Upload session not found' }
  }
  if (session.status !== 'active') {
    return { ok: false, statusCode: 409, statusMessage: 'Upload session is closed' }
  }
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    return { ok: false, statusCode: 410, statusMessage: 'Upload session has expired' }
  }
  return { ok: true }
}

export function parsePlatPageSide(value: unknown): 'left' | 'right' | 'single' | null | undefined {
  if (value === undefined || value === null || value === '') return null
  if (value === 'left' || value === 'right' || value === 'single') return value
  return undefined
}

export function parseOptionalSpreadNumber(value: unknown): number | null | undefined {
  return parseOptionalPageNumber(value)
}

export function parseOptionalPageNumber(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(n) || n <= 0) return undefined
  return n
}

export function parseMaxPhotos(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(n) || n <= 0) return undefined
  return n
}

export function newPlatPageId(): string {
  return randomUUID()
}
