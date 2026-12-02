import { randomUUID } from 'node:crypto'
import { sameSnapshot, stableStringify } from './flightModel'
import { sha256Hex } from './secrets'
import { PartnerUniqueConflict, type PartnerFlightStore, type StoredFlight } from './flightStore'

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

export function createMemoryFlightStore() {
  const flights: StoredFlight[] = []
  const reviews: ReviewRow[] = []
  const flags = { signatureWrites: 0, missExactOnce: false }

  const store: PartnerFlightStore = {
    async hashBasis(fields) {
      return sha256Hex(stableStringify(fields))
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
      flights.push(flight)
      return flight
    },
    async update(flight) {
      const index = flights.findIndex((row) => row.id === flight.id)
      if (index < 0) throw new Error('missing')
      flights[index] = flight
      return flight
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

  return { store, flights, reviews, flags }
}
