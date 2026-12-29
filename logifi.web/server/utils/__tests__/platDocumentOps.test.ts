import { describe, expect, it } from 'vitest'
import { isLogifiAdminRole, isPlatStaffRole, parsePlatformRole } from '../platAuth'
import { gatePlatUploadSession } from '../platUpload'

describe('plat document upload guards', () => {
  it('rejects non-admin callers for admin-only UI paths', () => {
    expect(isLogifiAdminRole(parsePlatformRole('pilot'))).toBe(false)
    expect(isLogifiAdminRole(parsePlatformRole('plat_worker'))).toBe(false)
    expect(isLogifiAdminRole(parsePlatformRole('admin'))).toBe(true)
    expect(isPlatStaffRole(parsePlatformRole('plat_worker'))).toBe(true)
  })

  it('requires an active session before document uploads finalize', () => {
    expect(gatePlatUploadSession({ status: 'active', expires_at: '2099-01-01T00:00:00.000Z' })).toEqual({
      ok: true,
    })
    expect(gatePlatUploadSession({ status: 'closed', expires_at: '2099-01-01T00:00:00.000Z' })).toMatchObject({
      ok: false,
      statusCode: 409,
    })
  })
})