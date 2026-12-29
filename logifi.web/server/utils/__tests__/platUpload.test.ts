import { describe, expect, it } from 'vitest'
import {
  PLAT_UPLOAD_MAX_BYTES,
  buildPlatStoragePath,
  gatePlatUploadSession,
  inferPlatMime,
  mimeForPlatStoragePath,
  isAllowedPlatMime,
  isAllowedPlatSize,
  isPlatHeicMime,
  isSafePlatStoragePath,
  platUploadMimeRejectMessage,
} from '../platUpload'

const USER = '11111111-1111-4111-8111-111111111111'
const SESSION = '22222222-2222-4222-8222-222222222222'
const PAGE = '33333333-3333-4333-8333-333333333333'

describe('platUpload validation and path safety', () => {
  it('accepts the logbooks MIME set and 50 MB cap', () => {
    expect(isAllowedPlatMime('image/jpeg')).toBe(true)
    expect(isAllowedPlatMime('image/heic')).toBe(true)
    expect(isAllowedPlatMime('application/pdf')).toBe(false)
    expect(isAllowedPlatMime('image/gif')).toBe(false)
    expect(isPlatHeicMime('image/heic')).toBe(true)
    expect(platUploadMimeRejectMessage('application/pdf')).toBe(
      'PDF is not supported. Photograph or scan each page as JPEG, PNG, WebP, or HEIC.'
    )
    expect(platUploadMimeRejectMessage('image/gif')).toBe(
      'Use JPEG, PNG, WebP, or HEIC photos. PDF is not supported.'
    )
    expect(inferPlatMime('', 'page.HEIC')).toBe('image/heic')
    expect(inferPlatMime('image/jpeg', 'page.heic')).toBe('image/jpeg')
    expect(mimeForPlatStoragePath(`${USER}/plat/${SESSION}/${PAGE}.pdf`)).toBe('application/pdf')
    expect(mimeForPlatStoragePath(`${USER}/plat/${SESSION}/${PAGE}.jpg`)).toBe('image/jpeg')
    expect(isAllowedPlatSize(PLAT_UPLOAD_MAX_BYTES)).toBe(true)
    expect(isAllowedPlatSize(PLAT_UPLOAD_MAX_BYTES + 1)).toBe(false)
    expect(isAllowedPlatSize(0)).toBe(false)
  })

  it('builds a user/session scoped storage path', () => {
    expect(buildPlatStoragePath(USER, SESSION, PAGE, 'image/heic')).toBe(
      `${USER}/plat/${SESSION}/${PAGE}.heic`
    )
    expect(buildPlatStoragePath(USER, SESSION, PAGE, 'image/gif')).toBeNull()
  })

  it('rejects path traversal and foreign prefixes', () => {
    const safe = `${USER}/plat/${SESSION}/${PAGE}.jpg`
    expect(isSafePlatStoragePath(safe, USER, SESSION, PAGE)).toBe(true)
    expect(isSafePlatStoragePath(`${USER}/plat/${SESSION}/../${PAGE}.jpg`, USER, SESSION, PAGE)).toBe(false)
    expect(isSafePlatStoragePath(`other/plat/${SESSION}/${PAGE}.jpg`, USER, SESSION, PAGE)).toBe(false)
    expect(isSafePlatStoragePath(`${USER}/plat/${SESSION}/nested/${PAGE}.jpg`, USER, SESSION)).toBe(false)
  })

  it('gates closed and expired sessions', () => {
    expect(gatePlatUploadSession(null).ok).toBe(false)
    expect(gatePlatUploadSession({ status: 'closed', expires_at: '2099-01-01T00:00:00.000Z' })).toMatchObject({
      statusCode: 409,
    })
    expect(gatePlatUploadSession({ status: 'active', expires_at: '2000-01-01T00:00:00.000Z' })).toMatchObject({
      statusCode: 410,
    })
    expect(gatePlatUploadSession({ status: 'active', expires_at: '2099-01-01T00:00:00.000Z' })).toEqual({ ok: true })
  })
})
