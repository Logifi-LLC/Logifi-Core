import { describe, expect, it } from 'vitest'
import { buildPlatPagePatch, canAccessPlatPage } from '../platWork'

const WORKER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const PILOT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

describe('plat worker update guardrails', () => {
  it('lets workers open unassigned pages and their own claims', () => {
    expect(canAccessPlatPage('plat_worker', WORKER, null)).toBe(true)
    expect(canAccessPlatPage('plat_worker', WORKER, WORKER)).toBe(true)
    expect(canAccessPlatPage('plat_worker', WORKER, OTHER)).toBe(false)
    expect(canAccessPlatPage('admin', WORKER, OTHER)).toBe(true)
    expect(canAccessPlatPage('pilot', WORKER, null)).toBe(false)
  })

  it('claims an unassigned page into in_review', () => {
    const result = buildPlatPagePatch({
      role: 'plat_worker',
      staffUserId: WORKER,
      page: { assigned_worker_id: null, status: 'uploaded', user_id: PILOT },
      body: { claim: true },
    })
    expect(result).toEqual({
      ok: true,
      patch: { assigned_worker_id: WORKER, status: 'in_review' },
    })
  })

  it('blocks imported status, user_id changes, and foreign claims', () => {
    expect(
      buildPlatPagePatch({
        role: 'plat_worker',
        staffUserId: WORKER,
        page: { assigned_worker_id: WORKER, status: 'in_review', user_id: PILOT },
        body: { status: 'imported' },
      })
    ).toMatchObject({ ok: false, statusCode: 400 })

    expect(
      buildPlatPagePatch({
        role: 'plat_worker',
        staffUserId: WORKER,
        page: { assigned_worker_id: WORKER, status: 'in_review', user_id: PILOT },
        body: { user_id: OTHER },
      })
    ).toMatchObject({ ok: false, statusCode: 400 })

    expect(
      buildPlatPagePatch({
        role: 'plat_worker',
        staffUserId: WORKER,
        page: { assigned_worker_id: OTHER, status: 'in_review', user_id: PILOT },
        body: { status: 'approved' },
      })
    ).toMatchObject({ ok: false, statusCode: 403 })
  })
})
