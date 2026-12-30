import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { isPlatStaffRole } from '../platAuth'
import { canPilotDeletePlatPage } from '../platPortal'
import {
  canStaffDeletePlatPage,
  deletePlatStoredPage,
} from '../platPageDelete'

const root = resolve(__dirname, '../../..')

describe('staff plat page deletion', () => {
  it('refuses imported pages with 409 and allows uploaded, in_review, and approved', () => {
    expect(canStaffDeletePlatPage('imported')).toEqual({
      ok: false,
      statusCode: 409,
      statusMessage: 'Imported pages cannot be deleted',
    })
    expect(canStaffDeletePlatPage('uploaded').ok).toBe(true)
    expect(canStaffDeletePlatPage('in_review').ok).toBe(true)
    expect(canStaffDeletePlatPage('approved').ok).toBe(true)
  })

  it('keeps staff delete behind requirePlatStaff', () => {
    expect(isPlatStaffRole('pilot')).toBe(false)
    const source = readFileSync(
      resolve(root, 'server/api/plat/work/pages/[id].delete.ts'),
      'utf8'
    )
    expect(source).toContain('requirePlatStaff')
    expect(source).toContain('deletePlatStoredPage')
  })

  it('removes the storage file and database row', async () => {
    const remove = vi.fn().mockResolvedValue({ error: null })
    const eq = vi.fn().mockResolvedValue({ error: null })
    const service = {
      storage: {
        from: vi.fn(() => ({ remove })),
      },
      from: vi.fn(() => ({
        delete: vi.fn(() => ({ eq })),
      })),
    }

    await expect(
      deletePlatStoredPage(service as never, {
        id: 'page-1',
        user_id: 'pilot',
        status: 'approved',
        storage_bucket: 'logbooks',
        storage_path: 'pilot/plat/session/page-1.jpg',
      })
    ).resolves.toEqual({ ok: true })

    expect(service.storage.from).toHaveBeenCalledWith('logbooks')
    expect(remove).toHaveBeenCalledWith(['pilot/plat/session/page-1.jpg'])
    expect(service.from).toHaveBeenCalledWith('plat_pages')
    expect(eq).toHaveBeenCalledWith('id', 'page-1')
  })

  it("refuses to remove another user's private bucket path", async () => {
    const remove = vi.fn()
    const service = {
      storage: { from: vi.fn(() => ({ remove })) },
      from: vi.fn(),
    }
    await expect(
      deletePlatStoredPage(service as never, {
        id: 'page-1',
        user_id: 'attacker',
        status: 'uploaded',
        storage_bucket: 'flight-signatures',
        storage_path: 'victim/entry.png',
      })
    ).rejects.toMatchObject({ statusCode: 400, message: 'Invalid storage path' })
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('token phone upload deletion', () => {
  it('allows delete only while status is uploaded', () => {
    expect(canPilotDeletePlatPage('uploaded')).toBe(true)
    expect(canPilotDeletePlatPage('in_review')).toBe(false)
    expect(canPilotDeletePlatPage('approved')).toBe(false)
    expect(canPilotDeletePlatPage('imported')).toBe(false)
  })

  it('validates the upload token and uploaded status on the phone delete endpoint', () => {
    const source = readFileSync(
      resolve(root, 'server/api/plat/upload/pages/[id].delete.ts'),
      'utf8'
    )
    expect(source).toContain('loadPlatSessionByToken')
    expect(source).toContain('canPilotDeletePlatPage')
    expect(source).toContain('deletePlatStoredPage')
  })
})
