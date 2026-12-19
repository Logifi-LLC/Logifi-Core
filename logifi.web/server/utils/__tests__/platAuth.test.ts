import { describe, expect, it, vi } from 'vitest'
import {
  isLogifiAdminRole,
  isPlatStaffRole,
  loadPlatformRole,
  parsePlatformRole,
} from '../platAuth'

describe('platAuth role checks', () => {
  it('parses only the three platform roles', () => {
    expect(parsePlatformRole('pilot')).toBe('pilot')
    expect(parsePlatformRole('plat_worker')).toBe('plat_worker')
    expect(parsePlatformRole('admin')).toBe('admin')
    expect(parsePlatformRole('STUDENT')).toBeNull()
    expect(parsePlatformRole('INSTRUCTOR')).toBeNull()
  })

  it('treats plat_worker and admin as staff', () => {
    expect(isPlatStaffRole('pilot')).toBe(false)
    expect(isPlatStaffRole('plat_worker')).toBe(true)
    expect(isPlatStaffRole('admin')).toBe(true)
    expect(isLogifiAdminRole('plat_worker')).toBe(false)
    expect(isLogifiAdminRole('admin')).toBe(true)
  })

  it('loads platform_role from user_profiles and defaults missing rows to pilot', async () => {
    const maybeSingle = vi.fn()
    const service = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    }

    maybeSingle.mockResolvedValueOnce({ data: { platform_role: 'plat_worker' }, error: null })
    await expect(loadPlatformRole(service as never, 'user-1')).resolves.toBe('plat_worker')

    maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(loadPlatformRole(service as never, 'user-2')).resolves.toBe('pilot')
  })
})
