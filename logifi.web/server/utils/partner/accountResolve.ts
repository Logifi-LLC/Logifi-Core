import { savePartnerFlight, type FlightWriteContext } from './flightApply'
import type { ReviewFieldChange } from './flightDiff'
import type { PartnerFlightSnapshot } from './flightModel'
import type { InstructorRosterRow } from './instructorHint'
import { PartnerHashUnreadError, PartnerUniqueConflict, type PartnerFlightStore, type StoredFlight } from './flightStore'

export type AccountConnection = {
  id: string
  name: string
  grantedAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export type FlightSummary = {
  date: string
  registration: string
  departure: string
  destination: string
  route: string
  role: string
  remarks: string | null
}

export type AccountReview = {
  id: string
  userId: string
  partnerAppId: string
  connectionId: string | null
  externalId: string
  existingEntryId: string | null
  status: string
  proposed: PartnerFlightSnapshot
}

export type AccountReviewView = {
  id: string
  externalId: string
  kind: string
  appName: string
  signed: boolean
  current: FlightSummary | null
  proposed: FlightSummary
  changes: ReviewFieldChange[] | null
}

export type AccountDeps = {
  listConnections(userId: string): Promise<AccountConnection[]>
  revokeConnection(userId: string, connectionId: string, revokedAt: string): Promise<boolean>
  listReviews(userId: string): Promise<AccountReviewView[]>
  getReview(userId: string, reviewId: string): Promise<AccountReview | null>
  closeReview(userId: string, reviewId: string, status: 'keep_both' | 'keep_mine' | 'use_theirs', resolvedAt: string): Promise<boolean>
  findEntry(userId: string, entryId: string): Promise<StoredFlight | null>
  flightStore: PartnerFlightStore
  appSlug(partnerAppId: string): Promise<string | null>
  roster(userId: string): Promise<InstructorRosterRow[]>
}

export type ResolveResult =
  | { ok: true; status: 'keep_both' | 'keep_mine' | 'use_theirs'; entryId?: string }
  | { ok: false; status: 404 | 409; error: string; message: string }

const ACTIONS = new Set(['keep_both', 'keep_mine', 'use_theirs'])

export function parseReviewAction(body: unknown): 'keep_both' | 'keep_mine' | 'use_theirs' | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const action = (body as { action?: unknown }).action
  if (typeof action !== 'string' || !ACTIONS.has(action)) return null
  if (Object.keys(body as object).some((key) => key !== 'action')) return null
  return action as 'keep_both' | 'keep_mine' | 'use_theirs'
}

export function summarizeFlight(snapshot: PartnerFlightSnapshot | null | undefined): FlightSummary | null {
  if (!snapshot) return null
  return {
    date: snapshot.date,
    registration: snapshot.registration,
    departure: snapshot.departure,
    destination: snapshot.destination,
    route: snapshot.route ?? '',
    role: snapshot.role,
    remarks: snapshot.remarks,
  }
}

export async function resolveAccountReview(
  deps: AccountDeps,
  userId: string,
  reviewId: string,
  action: 'keep_both' | 'keep_mine' | 'use_theirs',
  now: Date
): Promise<ResolveResult> {
  const review = await deps.getReview(userId, reviewId)
  if (!review || review.userId !== userId) return { ok: false, status: 404, error: 'not_found', message: 'Review not found.' }
  if (review.status !== 'pending') {
    return { ok: true, status: review.status as 'keep_both' | 'keep_mine' | 'use_theirs' }
  }
  const slug = await deps.appSlug(review.partnerAppId)
  if (!slug) return { ok: false, status: 404, error: 'not_found', message: 'Review not found.' }

  if (action === 'keep_mine') {
    const closed = await deps.closeReview(userId, review.id, 'keep_mine', now.toISOString())
    if (!closed) return { ok: false, status: 404, error: 'not_found', message: 'Review not found.' }
    return { ok: true, status: 'keep_mine' }
  }

  const target = review.existingEntryId ? await deps.findEntry(userId, review.existingEntryId) : null
  if (action === 'use_theirs') {
    if (!target || target.userId !== userId) {
      return { ok: false, status: 404, error: 'not_found', message: 'Review not found.' }
    }
    if (target.signed || target.isVoid) {
      return {
        ok: false,
        status: 409,
        error: 'signed',
        message: 'This flight is signed. Keep both or keep yours.',
      }
    }
  }

  const context: FlightWriteContext = {
    userId,
    partnerAppId: review.partnerAppId,
    connectionId: review.connectionId ?? '',
    slug,
    now,
  }
  const roster = await deps.roster(userId)
  let saved
  try {
    saved = await savePartnerFlight(
      deps.flightStore,
      context,
      review.proposed,
      roster,
      action === 'use_theirs' ? target : null
    )
  } catch (error) {
    if (error instanceof PartnerUniqueConflict) {
      return { ok: false, status: 409, error: 'conflict', message: 'That flight is already in your logbook.' }
    }
    if (error instanceof PartnerHashUnreadError) {
      return { ok: false, status: 500, error: 'unavailable', message: 'Could not save this flight.' }
    }
    throw error
  }
  const closed = await deps.closeReview(userId, review.id, action, now.toISOString())
  if (!closed) return { ok: false, status: 404, error: 'not_found', message: 'Review not found.' }
  return { ok: true, status: action, entryId: saved.id }
}
