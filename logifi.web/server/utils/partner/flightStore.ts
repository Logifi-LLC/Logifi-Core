import type { PartnerFlightSnapshot } from './flightModel'

export class PartnerUniqueConflict extends Error {
  constructor() {
    super('unique')
    this.name = 'PartnerUniqueConflict'
  }
}

/** The trigger hash was not returned, so the write must not stay half-tracked. */
export class PartnerHashUnreadError extends Error {
  constructor() {
    super('partner_hash_unread')
    this.name = 'PartnerHashUnreadError'
  }
}

export type StoredFlight = {
  id: string
  userId: string
  importSource: string | null
  fcvFlightId: string | null
  importBatchId: string | null
  importMetadata: Record<string, unknown> | null
  dataHash: string
  version: number
  signed: boolean
  isVoid: boolean
  signaturePending: boolean
  pendingInstructorId: string | null
  meters: Record<string, unknown> | null
  snapshot: PartnerFlightSnapshot
}

export type PendingReviewInput = {
  userId: string
  partnerAppId: string
  connectionId: string
  kind: 'heuristic_duplicate' | 'partner_update'
  externalId: string
  existingEntryId: string | null
  candidateEntryIds: string[]
  proposedPayload: PartnerFlightSnapshot
}

export type HashBasis = {
  date: string
  aircraftMakeModel: string
  registration: string
  flightTime: Record<string, number>
  performance: Record<string, unknown>
  meters: Record<string, unknown> | null
  version: number
}

export interface PartnerFlightStore {
  hashBasis(fields: HashBasis): Promise<string>
  findExact(userId: string, importSource: string, externalId: string): Promise<StoredFlight | null>
  findById(userId: string, entryId: string): Promise<StoredFlight | null>
  listOnDate(userId: string, date: string): Promise<StoredFlight[]>
  insert(flight: StoredFlight): Promise<StoredFlight>
  update(flight: StoredFlight): Promise<StoredFlight>
  keepMineState(
    userId: string,
    partnerAppId: string,
    externalId: string,
    payload: PartnerFlightSnapshot
  ): Promise<'same' | 'different' | 'none'>
  findLatestReview(
    userId: string,
    partnerAppId: string,
    externalId: string
  ): Promise<{ id: string; status: string } | null>
  savePendingReview(input: PendingReviewInput): Promise<string>
  ensureBatch(userId: string, partnerAppId: string, source: string, utcDate: string, externalId: string): Promise<string | null>
}
