import { describe, expect, it } from 'vitest'
import { parseReviewAction, resolveAccountReview, type AccountDeps, type AccountReview } from '../accountResolve'
import { createMemoryFlightStore } from '../flightMemory'
import { parsePartnerFlights } from '../flightSchema'
import type { StoredFlight } from '../flightStore'

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '55555555-5555-4555-8555-555555555555'
const APP = '22222222-2222-4222-8222-222222222222'
const NOW = new Date('2026-03-15T18:05:00.000Z')
const TODAY = '2026-03-15'

function snapshot(overrides: Record<string, unknown> = {}) {
  const parsed = parsePartnerFlights(
    {
      externalId: 'nw-leg-1001',
      date: TODAY,
      role: 'Dual Received',
      aircraftCategoryClass: 'ASEL',
      aircraftMakeModel: 'Cessna 172S',
      registration: 'N123AB',
      departure: 'KORD',
      destination: 'KORD',
      remarks: 'Partner lesson for Alex Kim.',
      ...overrides,
    },
    TODAY
  )
  if (!parsed.ok) throw new Error('fixture')
  return parsed.flights[0]!.snapshot
}

function stored(partial: Partial<StoredFlight> = {}): StoredFlight {
  const proposed = snapshot()
  return {
    id: '77777777-7777-4777-8777-777777777777',
    userId: USER,
    importSource: null,
    fcvFlightId: null,
    importBatchId: null,
    importMetadata: null,
    dataHash: 'hand',
    version: 1,
    signed: false,
    isVoid: false,
    signaturePending: false,
    pendingInstructorId: null,
    meters: null,
    snapshot: { ...proposed, externalId: 'hand-1', remarks: 'Pilot entry for Alex Kim.' },
    ...partial,
  }
}

function harness(review: AccountReview, entry: StoredFlight | null) {
  const memory = createMemoryFlightStore()
  if (entry) memory.flights.push(entry)
  const state = { review, revoked: false }
  const deps: AccountDeps = {
    async listConnections() {
      return []
    },
    async revokeConnection(userId) {
      if (userId !== USER) return false
      state.revoked = true
      return true
    },
    async listReviews() {
      return []
    },
    async getReview(userId, reviewId) {
      if (userId !== state.review.userId || reviewId !== state.review.id) return null
      return state.review
    },
    async closeReview(userId, reviewId, status) {
      if (userId !== state.review.userId || reviewId !== state.review.id || state.review.status !== 'pending') return false
      state.review = { ...state.review, status }
      return true
    },
    async findEntry(userId, entryId) {
      return memory.store.findById(userId, entryId)
    },
    flightStore: memory.store,
    async appSlug() {
      return 'northwind'
    },
    async roster() {
      return []
    },
  }
  return { memory, state, deps }
}

describe('partner review resolve', () => {
  it('rejects another pilot and a signed use-theirs', async () => {
    const entry = stored({ signed: true })
    const review: AccountReview = {
      id: '99999999-9999-4999-8999-999999999999',
      userId: USER,
      partnerAppId: APP,
      connectionId: null,
      externalId: 'nw-leg-1001',
      existingEntryId: entry.id,
      status: 'pending',
      proposed: snapshot({ remarks: 'Replace the signed lesson.' }),
    }
    const { memory, deps } = harness(review, entry)
    const idor = await resolveAccountReview(deps, OTHER, review.id, 'use_theirs', NOW)
    expect(idor).toMatchObject({ ok: false, status: 404 })
    const signed = await resolveAccountReview(deps, USER, review.id, 'use_theirs', NOW)
    expect(signed).toMatchObject({
      ok: false,
      status: 409,
      message: 'This flight is signed. Keep both or keep yours.',
    })
    expect(memory.flights[0]?.snapshot.remarks).toBe('Pilot entry for Alex Kim.')
    expect(memory.flights).toHaveLength(1)
  })

  it('keeps both, keeps mine, and uses an unsigned entry', async () => {
    const entry = stored()
    const review: AccountReview = {
      id: '99999999-9999-4999-8999-999999999999',
      userId: USER,
      partnerAppId: APP,
      connectionId: null,
      externalId: 'nw-leg-1001',
      existingEntryId: entry.id,
      status: 'pending',
      proposed: snapshot(),
    }
    const both = harness(review, entry)
    const keptBoth = await resolveAccountReview(both.deps, USER, review.id, 'keep_both', NOW)
    expect(keptBoth.ok).toBe(true)
    expect(both.memory.flights).toHaveLength(2)
    expect(both.memory.flights[0]?.fcvFlightId).toBeNull()
    expect(both.memory.flights[1]?.fcvFlightId).toBe('nw-leg-1001')
    expect(both.memory.flights[1]?.userId).toBe(USER)
    expect(both.state.review.status).toBe('keep_both')

    const mine = harness({ ...review, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }, entry)
    const keptMine = await resolveAccountReview(mine.deps, USER, mine.state.review.id, 'keep_mine', NOW)
    expect(keptMine).toMatchObject({ ok: true, status: 'keep_mine' })
    expect(mine.memory.flights).toHaveLength(1)
    expect(mine.memory.flights[0]?.fcvFlightId).toBeNull()

    const theirs = harness({ ...review, id: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff' }, stored())
    const used = await resolveAccountReview(theirs.deps, USER, theirs.state.review.id, 'use_theirs', NOW)
    expect(used.ok).toBe(true)
    expect(theirs.memory.flights).toHaveLength(1)
    expect(theirs.memory.flights[0]?.importSource).toBe('partner:northwind')
    expect(theirs.memory.flights[0]?.fcvFlightId).toBe('nw-leg-1001')
    expect(theirs.memory.flights[0]?.snapshot.remarks).toBe('Partner lesson for Alex Kim.')
    expect(theirs.state.review.status).toBe('use_theirs')
  })

  it('does not save or close a review when the trigger hash cannot be read back', async () => {
    const entry = stored()
    const review: AccountReview = {
      id: '99999999-9999-4999-8999-999999999999',
      userId: USER,
      partnerAppId: APP,
      connectionId: null,
      externalId: 'nw-leg-1001',
      existingEntryId: entry.id,
      status: 'pending',
      proposed: snapshot({ remarks: 'Partner rewrite that must not land.' }),
    }
    const theirs = harness(review, entry)
    theirs.memory.flags.unreadHash = true
    const used = await resolveAccountReview(theirs.deps, USER, review.id, 'use_theirs', NOW)
    expect(used).toMatchObject({ ok: false, status: 500, error: 'unavailable' })
    expect(theirs.memory.flights).toHaveLength(1)
    expect(theirs.memory.flights[0]?.snapshot.remarks).toBe('Pilot entry for Alex Kim.')
    expect(theirs.state.review.status).toBe('pending')

    const both = harness({ ...review, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }, entry)
    both.memory.flags.unreadHash = true
    const keptBoth = await resolveAccountReview(both.deps, USER, both.state.review.id, 'keep_both', NOW)
    expect(keptBoth).toMatchObject({ ok: false, status: 500, error: 'unavailable' })
    expect(both.memory.flights).toHaveLength(1)
    expect(both.state.review.status).toBe('pending')
  })

  it('revokes a connection without deleting flights', async () => {
    const entry = stored()
    const { memory, deps } = harness(
      {
        id: '99999999-9999-4999-8999-999999999999',
        userId: USER,
        partnerAppId: APP,
        connectionId: null,
        externalId: 'nw-leg-1001',
        existingEntryId: entry.id,
        status: 'pending',
        proposed: snapshot(),
      },
      entry
    )
    expect(await deps.revokeConnection(USER, '44444444-4444-4444-8444-444444444444', NOW.toISOString())).toBe(true)
    expect(await deps.revokeConnection(OTHER, '44444444-4444-4444-8444-444444444444', NOW.toISOString())).toBe(false)
    expect(memory.flights).toHaveLength(1)
    expect(parseReviewAction({ action: 'keep_mine' })).toBe('keep_mine')
    expect(parseReviewAction({ action: 'keep_mine', user_id: USER })).toBeNull()
  })
})
