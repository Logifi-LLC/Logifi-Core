import { randomUUID } from 'node:crypto'
import { sameSnapshot, stableStringify } from './flightModel'
import { sha256Hex } from './secrets'
import {
  PartnerHashUnreadError,
  PartnerPilotEditedError,
  PartnerUniqueConflict,
  type PartnerFlightStore,
  type StoredFlight,
} from './flightStore'

type ReviewRow = {
  id: string
  userId: string
  partnerAppId: string
  externalId: string
  kind: string
  status: string
  proposedPayload: StoredFlight['snapshot']
  existingEntryId: string | null
  candidateEntryIds: string[]
}

export type DeletedExternal = {
  userId: string
  importSource: string
  externalId: string
  entryId: string
  deletedAt: string
}

export function createMemoryFlightStore() {
  const flights: StoredFlight[] = []
  const reviews: ReviewRow[] = []
  const deletedExternals: DeletedExternal[] = []
  const flags = { signatureWrites: 0, missExactOnce: false, unreadHash: false }

  const store: PartnerFlightStore = {
    async hashBasis(fields) {
      return sha256Hex(stableStringify(fields))
    },
    async findById(userId, entryId) {
      return flights.find((row) => row.userId === userId && row.id === entryId) ?? null
    },
    async findDeletedExternal(userId, importSource, externalId) {
      const row = deletedExternals.find(
        (item) => item.userId === userId && item.importSource === importSource && item.externalId === externalId
      )
      return row ? { entryId: row.entryId } : null
    },
    async findExact(userId, importSource, externalId) {
      if (flags.missExactOnce) {
        flags.missExactOnce = false
        return null
      }
      return (
        flights.find(
          (row) => row.userId === userId && row.importSource === importSource && row.fcvFlightId === externalId
        ) ?? null
      )
    },
    async listOnDate(userId, date) {
      return flights.filter((row) => row.userId === userId && row.snapshot.date === date)
    },
    async insert(flight) {
      const clash = flights.some(
        (row) => row.userId === flight.userId && row.importSource === flight.importSource && row.fcvFlightId === flight.fcvFlightId
      )
      if (clash) throw new PartnerUniqueConflict()
      if (flags.unreadHash) throw new PartnerHashUnreadError()
      const stamped = stampTriggerHash(flight)
      flights.push(stamped)
      return stamped
    },
    async update(flight) {
      const index = flights.findIndex((row) => row.id === flight.id)
      if (index < 0) throw new Error('missing')
      if (typeof flight.expectedVersion === 'number' && flights[index].version !== flight.expectedVersion) {
        throw new PartnerPilotEditedError()
      }
      if (flags.unreadHash) throw new PartnerHashUnreadError()
      const stamped = stampTriggerHash(flight)
      flights[index] = stamped
      return stamped
    },
    async findLatestReview(userId, partnerAppId, externalId) {
      const matches = reviews.filter(
        (row) => row.userId === userId && row.partnerAppId === partnerAppId && row.externalId === externalId
      )
      const latest = matches[matches.length - 1]
      return latest ? { id: latest.id, status: latest.status } : null
    },
    async keepMineState(userId, partnerAppId, externalId, payload) {
      const rows = reviews.filter(
        (row) =>
          row.userId === userId &&
          row.partnerAppId === partnerAppId &&
          row.externalId === externalId &&
          row.status === 'keep_mine'
      )
      if (rows.length === 0) return 'none'
      return rows.some((row) => sameSnapshot(row.proposedPayload, payload)) ? 'same' : 'different'
    },
    async savePendingReview(input) {
      const existing = reviews.find(
        (row) =>
          row.userId === input.userId &&
          row.partnerAppId === input.partnerAppId &&
          row.externalId === input.externalId &&
          row.kind === input.kind &&
          row.status === 'pending'
      )
      if (existing) {
        existing.proposedPayload = input.proposedPayload
        existing.existingEntryId = input.existingEntryId
        existing.candidateEntryIds = input.candidateEntryIds
        return existing.id
      }
      const id = randomUUID()
      reviews.push({
        id,
        userId: input.userId,
        partnerAppId: input.partnerAppId,
        externalId: input.externalId,
        kind: input.kind,
        status: 'pending',
        proposedPayload: input.proposedPayload,
        existingEntryId: input.existingEntryId,
        candidateEntryIds: input.candidateEntryIds,
      })
      return id
    },
    async ensureBatch() {
      return '33333333-3333-4333-8333-333333333333'
    },
  }

  return { store, flights, reviews, deletedExternals, flags }
}

/** Stand-in for the log-entry trigger: its hash is not the predicted basis. */
function stampTriggerHash(flight: StoredFlight): StoredFlight {
  const version = flight.version > 0 ? flight.version : 1
  const dataHash = sha256Hex(
    stableStringify({
      date: flight.snapshot.date,
      aircraftMakeModel: flight.snapshot.aircraftMakeModel,
      registration: flight.snapshot.registration,
      flightTime: flight.snapshot.flightTime,
      performance: flight.snapshot.performance,
      meters: flight.meters,
      version,
      writtenBy: 'log-entry-trigger',
    })
  )
  const metadata = { ...(flight.importMetadata ?? {}) }
  delete metadata.partner_hash_stamp
  metadata.last_partner_data_hash = dataHash
  return { ...flight, version, dataHash, importMetadata: metadata }
}
