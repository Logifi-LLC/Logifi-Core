import { randomUUID } from 'node:crypto'
import { partnerHeuristicCandidate } from './flightMatch'
import { sameSnapshot, type PartnerFlightInput, type PartnerFlightSnapshot } from './flightModel'
import { resolveInstructorId, type InstructorRosterRow } from './instructorHint'
import {
  PartnerPilotEditedError,
  PartnerUniqueConflict,
  type PartnerFlightStore,
  type StoredFlight,
} from './flightStore'

export type FlightWriteContext = {
  userId: string
  partnerAppId: string
  connectionId: string
  slug: string
  now: Date
}

export type FlightWriteResult =
  | { status: 'created'; entryId: string; externalId: string; httpStatus: 201 }
  | { status: 'updated'; entryId: string; externalId: string; httpStatus: 200 }
  | { status: 'unchanged'; entryId: string; externalId: string; httpStatus: 200 }
  | { status: 'resolved_keep_mine'; externalId: string; httpStatus: 200 }
  | {
      status: 'needs_review'
      reason: 'pilot_edited' | 'signed' | 'heuristic_match' | 'deleted'
      reviewId: string
      externalId: string
      existingEntryId?: string
      candidateEntryIds?: string[]
      httpStatus: 202
    }

export async function applyPartnerFlight(
  store: PartnerFlightStore,
  context: FlightWriteContext,
  input: PartnerFlightInput,
  roster: InstructorRosterRow[],
  attempt = 0
): Promise<FlightWriteResult> {
  const source = `partner:${context.slug}`
  try {
    const exact = await store.findExact(context.userId, source, input.snapshot.externalId)
    if (exact) return applyExact(store, context, input, roster, exact, source)
    const kept = await store.keepMineState(context.userId, context.partnerAppId, input.snapshot.externalId, input.snapshot)
    if (kept === 'same') {
      return { status: 'resolved_keep_mine', externalId: input.snapshot.externalId, httpStatus: 200 }
    }
    const day = await store.listOnDate(context.userId, input.snapshot.date)
    const candidates = day.filter((row) =>
      partnerHeuristicCandidate(clocksOf(input.snapshot), clocksOf(row.snapshot))
    )
    if (candidates.length > 0 || kept === 'different') {
      const reviewId = await store.savePendingReview({
        userId: context.userId,
        partnerAppId: context.partnerAppId,
        connectionId: context.connectionId,
        kind: 'heuristic_duplicate',
        externalId: input.snapshot.externalId,
        existingEntryId: candidates[0]?.id ?? null,
        candidateEntryIds: candidates.map((row) => row.id),
        proposedPayload: input.snapshot,
      })
      return {
        status: 'needs_review',
        reason: 'heuristic_match',
        reviewId,
        externalId: input.snapshot.externalId,
        candidateEntryIds: candidates.map((row) => row.id),
        httpStatus: 202,
      }
    }
    const deleted = await store.findDeletedExternal(context.userId, source, input.snapshot.externalId)
    if (deleted) {
      const reviewId = await store.savePendingReview({
        userId: context.userId,
        partnerAppId: context.partnerAppId,
        connectionId: context.connectionId,
        kind: 'partner_update',
        externalId: input.snapshot.externalId,
        existingEntryId: deleted.entryId,
        candidateEntryIds: [],
        proposedPayload: input.snapshot,
      })
      return {
        status: 'needs_review',
        reason: 'deleted',
        reviewId,
        externalId: input.snapshot.externalId,
        existingEntryId: deleted.entryId,
        httpStatus: 202,
      }
    }
    const created = await writeFlight(store, context, input, roster, null, source)
    return { status: 'created', entryId: created.id, externalId: input.snapshot.externalId, httpStatus: 201 }
  } catch (error) {
    if (error instanceof PartnerUniqueConflict && attempt < 1) {
      return applyPartnerFlight(store, context, input, roster, attempt + 1)
    }
    throw error
  }
}

async function applyExact(
  store: PartnerFlightStore,
  context: FlightWriteContext,
  input: PartnerFlightInput,
  roster: InstructorRosterRow[],
  exact: StoredFlight,
  source: string
): Promise<FlightWriteResult> {
  if (sameSnapshot(exact.snapshot, input.snapshot)) {
    return { status: 'unchanged', entryId: exact.id, externalId: input.snapshot.externalId, httpStatus: 200 }
  }
  const lastHash = typeof exact.importMetadata?.last_partner_data_hash === 'string'
    ? exact.importMetadata.last_partner_data_hash
    : null
  const editable = !exact.signed && !exact.isVoid && lastHash != null && lastHash === exact.dataHash
  if (editable) {
    try {
      const updated = await writeFlight(store, context, input, roster, exact, source)
      return { status: 'updated', entryId: updated.id, externalId: input.snapshot.externalId, httpStatus: 200 }
    } catch (error) {
      if (!(error instanceof PartnerPilotEditedError)) throw error
    }
  }
  if ((await store.keepMineState(context.userId, context.partnerAppId, input.snapshot.externalId, input.snapshot)) === 'same') {
    return { status: 'resolved_keep_mine', externalId: input.snapshot.externalId, httpStatus: 200 }
  }
  const reviewId = await store.savePendingReview({
    userId: context.userId,
    partnerAppId: context.partnerAppId,
    connectionId: context.connectionId,
    kind: 'partner_update',
    externalId: input.snapshot.externalId,
    existingEntryId: exact.id,
    candidateEntryIds: [],
    proposedPayload: input.snapshot,
  })
  return {
    status: 'needs_review',
    reason: exact.signed ? 'signed' : 'pilot_edited',
    reviewId,
    externalId: input.snapshot.externalId,
    existingEntryId: exact.id,
    httpStatus: 202,
  }
}

async function writeFlight(
  store: PartnerFlightStore,
  context: FlightWriteContext,
  input: PartnerFlightInput,
  roster: InstructorRosterRow[],
  existing: StoredFlight | null,
  source: string
): Promise<StoredFlight> {
  const version = existing ? existing.version + 1 : 1
  const meters = existing?.meters ?? null
  const dual = input.snapshot.flightTime.dual ?? 0
  const signaturePending = dual > 0
  const resolvedInstructor = signaturePending
    ? resolveInstructorId(roster, { email: input.instructorEmail, cfiNumber: input.instructorCfiNumber })
    : null
  const pendingInstructorId = signaturePending
    ? (resolvedInstructor ?? existing?.pendingInstructorId ?? null)
    : null
  const batchId = await store.ensureBatch(
    context.userId,
    context.partnerAppId,
    source,
    context.now.toISOString().slice(0, 10),
    input.snapshot.externalId
  )
  const flight: StoredFlight = {
    id: existing?.id ?? randomUUID(),
    userId: context.userId,
    importSource: source,
    fcvFlightId: input.snapshot.externalId,
    importBatchId: batchId,
    importMetadata: {
      ...withoutPartnerBaseline(existing?.importMetadata),
      source,
      partner_app_id: context.partnerAppId,
      last_partner_write_at: context.now.toISOString(),
    },
    dataHash: '',
    version,
    signed: false,
    isVoid: existing?.isVoid === true,
    signaturePending,
    pendingInstructorId,
    meters,
    snapshot: input.snapshot,
    expectedVersion: existing?.version,
  }
  return existing ? store.update(flight) : store.insert(flight)
}

/** Insert or update a snapshot the pilot already accepted in Settings. */
export async function savePartnerFlight(
  store: PartnerFlightStore,
  context: FlightWriteContext,
  snapshot: PartnerFlightSnapshot,
  roster: InstructorRosterRow[],
  existing: StoredFlight | null
): Promise<StoredFlight> {
  return writeFlight(
    store,
    context,
    { snapshot, instructorEmail: null, instructorCfiNumber: null },
    roster,
    existing,
    `partner:${context.slug}`
  )
}

export function partnerFlightLookup(
  externalId: string,
  entry: { id: string } | null,
  review: { id: string; status: string } | null
) {
  if (!entry && !review) return null
  return {
    externalId,
    status: review?.status === 'pending' ? 'pending' : (review?.status ?? 'stored'),
    entryId: entry?.id ?? null,
    reviewId: review?.id ?? null,
  }
}

function withoutPartnerBaseline(metadata: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const next = { ...(metadata ?? {}) }
  delete next.last_partner_data_hash
  delete next.partner_hash_stamp
  return next
}

function clocksOf(snapshot: PartnerFlightSnapshot) {
  return {
    date: snapshot.date,
    registration: snapshot.registration,
    departure: snapshot.departure,
    destination: snapshot.destination,
    out: snapshot.oooi?.out ?? null,
    inTime: snapshot.oooi?.inTime ?? null,
  }
}
