import type { PlatformRole } from './platAuth'
import { isLogifiAdminRole } from './platAuth'
import { parseOptionalPageNumber } from './platUpload'

export const PLAT_PAGE_STATUSES = [
  'uploaded',
  'extracted',
  'in_review',
  'approved',
  'imported',
  'rejected',
] as const

export type PlatPageStatus = (typeof PLAT_PAGE_STATUSES)[number]

export const PLAT_WORKER_SETTABLE_STATUSES = ['in_review', 'approved', 'rejected'] as const

export type PlatWorkerSettableStatus = (typeof PLAT_WORKER_SETTABLE_STATUSES)[number]

export function parsePlatPageStatus(value: unknown): PlatPageStatus | null {
  return typeof value === 'string' && (PLAT_PAGE_STATUSES as readonly string[]).includes(value)
    ? (value as PlatPageStatus)
    : null
}

export function canAccessPlatPage(
  role: PlatformRole,
  staffUserId: string,
  assignedWorkerId: string | null
): boolean {
  if (isLogifiAdminRole(role)) return true
  if (role !== 'plat_worker') return false
  return assignedWorkerId == null || assignedWorkerId === staffUserId
}

export function isPlainJsonValue(value: unknown): boolean {
  if (value === null) return true
  const t = typeof value
  if (t === 'string' || t === 'number' || t === 'boolean') return true
  if (Array.isArray(value)) return value.every(isPlainJsonValue)
  if (t === 'object') {
    return Object.values(value as Record<string, unknown>).every(isPlainJsonValue)
  }
  return false
}

export function parseWorkerCorrections(value: unknown): unknown | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!isPlainJsonValue(value)) return undefined
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return value
  return undefined
}

export type PlatPagePatchInput = {
  claim?: unknown
  worker_corrections?: unknown
  page_number?: unknown
  status?: unknown
  user_id?: unknown
}

export type PlatPagePatchResult =
  | { ok: true; patch: Record<string, unknown> }
  | { ok: false; statusCode: number; statusMessage: string }

export function buildPlatPagePatch(input: {
  role: PlatformRole
  staffUserId: string
  page: {
    assigned_worker_id: string | null
    status: string
    user_id: string
  }
  body: PlatPagePatchInput
}): PlatPagePatchResult {
  if (input.body.user_id !== undefined && input.body.user_id !== input.page.user_id) {
    return { ok: false, statusCode: 400, statusMessage: 'user_id cannot be changed' }
  }
  if (input.page.status === 'imported') {
    return { ok: false, statusCode: 409, statusMessage: 'Imported pages cannot be edited' }
  }
  if (!canAccessPlatPage(input.role, input.staffUserId, input.page.assigned_worker_id)) {
    return { ok: false, statusCode: 403, statusMessage: 'Page is assigned to another worker' }
  }

  const patch: Record<string, unknown> = {}

  if (input.body.claim === true) {
    if (input.page.assigned_worker_id && input.page.assigned_worker_id !== input.staffUserId) {
      return { ok: false, statusCode: 409, statusMessage: 'Page is already claimed' }
    }
    patch.assigned_worker_id = input.staffUserId
    if (input.page.status === 'uploaded' || input.page.status === 'extracted') {
      patch.status = 'in_review'
    }
  }

  if (input.body.worker_corrections !== undefined) {
    const corrections = parseWorkerCorrections(input.body.worker_corrections)
    if (corrections === undefined && input.body.worker_corrections !== undefined) {
      return { ok: false, statusCode: 400, statusMessage: 'worker_corrections must be a JSON object or array' }
    }
    patch.worker_corrections = corrections ?? null
  }

  if (input.body.page_number !== undefined) {
    const pageNumber = parseOptionalPageNumber(input.body.page_number)
    if (pageNumber === undefined) {
      return { ok: false, statusCode: 400, statusMessage: 'page_number must be a positive integer' }
    }
    patch.page_number = pageNumber
  }

  if (input.body.status !== undefined) {
    if (input.body.status === 'imported') {
      return { ok: false, statusCode: 400, statusMessage: 'Workers cannot set status to imported' }
    }
    if (
      typeof input.body.status !== 'string' ||
      !(PLAT_WORKER_SETTABLE_STATUSES as readonly string[]).includes(input.body.status)
    ) {
      return { ok: false, statusCode: 400, statusMessage: 'Invalid status' }
    }
    patch.status = input.body.status
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, statusCode: 400, statusMessage: 'No valid fields to update' }
  }

  return { ok: true, patch }
}
