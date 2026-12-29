import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPlatPagePatch, canAccessPlatPage, parsePlatWorkFilters } from '../platWork'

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

  it('auto-claims an unassigned page when saving a draft or approving', () => {
    const draft = buildPlatPagePatch({
      role: 'plat_worker',
      staffUserId: WORKER,
      page: { assigned_worker_id: null, status: 'uploaded', user_id: PILOT },
      body: { worker_corrections: [{ date: '2024-06-15' }], status: 'in_review' },
    })
    expect(draft).toMatchObject({
      ok: true,
      patch: { assigned_worker_id: WORKER, status: 'in_review' },
    })

    const approved = buildPlatPagePatch({
      role: 'admin',
      staffUserId: WORKER,
      page: { assigned_worker_id: null, status: 'in_review', user_id: PILOT },
      body: { status: 'approved' },
    })
    expect(approved).toMatchObject({
      ok: true,
      patch: { assigned_worker_id: WORKER, status: 'approved' },
    })
  })

  it('accepts object worker_corrections with page notes', () => {
    const result = buildPlatPagePatch({
      role: 'plat_worker',
      staffUserId: WORKER,
      page: { assigned_worker_id: WORKER, status: 'in_review', user_id: PILOT },
      body: {
        worker_corrections: {
          pageNote: 'Blurry date column',
          rows: [{ date: '2024-06-15', note: 'Check tail number' }],
        },
        status: 'in_review',
      },
    })
    expect(result).toMatchObject({
      ok: true,
      patch: {
        worker_corrections: {
          pageNote: 'Blurry date column',
          rows: [{ date: '2024-06-15', note: 'Check tail number' }],
        },
      },
    })
  })

  it('accepts optional pilot and session queue filters', () => {
    expect(parsePlatWorkFilters({ userId: PILOT, sessionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' })).toEqual({
      status: null,
      userId: PILOT,
      sessionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      error: null,
    })
    expect(parsePlatWorkFilters({ userId: 'not-a-uuid' }).error).toBe('Invalid userId filter')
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

  it('excludes imported pages from the default worker queue', () => {
    const source = readFileSync(resolve(__dirname, '../../api/plat/work/pages.get.ts'), 'utf8')
    expect(source).toContain(".neq('status', 'imported')")
    expect(source).toContain(".order('created_at', { ascending: true })")
    expect(source).toContain(".order('id', { ascending: true })")
  })

  it('orders session pages with a created_at, id tiebreaker', () => {
    const source = readFileSync(resolve(__dirname, '../../api/plat/work/sessions/[id].get.ts'), 'utf8')
    expect(source).toContain(".order('created_at', { ascending: true })")
    expect(source).toContain(".order('id', { ascending: true })")
  })

  it('lets staff assign spread_number and page_side, and derives page_number', () => {
    const result = buildPlatPagePatch({
      role: 'plat_worker',
      staffUserId: WORKER,
      page: { assigned_worker_id: WORKER, status: 'uploaded', user_id: PILOT },
      body: { spread_number: 3, page_side: 'left' },
    })
    expect(result).toEqual({
      ok: true,
      patch: { spread_number: 3, page_side: 'left', page_number: 5 },
    })
  })

  it('rejects invalid pairing fields', () => {
    expect(
      buildPlatPagePatch({
        role: 'plat_worker',
        staffUserId: WORKER,
        page: { assigned_worker_id: WORKER, status: 'uploaded', user_id: PILOT },
        body: { spread_number: 0 },
      })
    ).toMatchObject({ ok: false, statusCode: 400 })
    expect(
      buildPlatPagePatch({
        role: 'plat_worker',
        staffUserId: WORKER,
        page: { assigned_worker_id: WORKER, status: 'uploaded', user_id: PILOT },
        body: { page_side: 'middle' },
      })
    ).toMatchObject({ ok: false, statusCode: 400 })
  })
})
