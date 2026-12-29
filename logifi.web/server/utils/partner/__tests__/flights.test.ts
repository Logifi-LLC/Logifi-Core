import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readPartnerPrincipal } from '../bearer'
import { applyPartnerFlight, partnerFlightLookup, type FlightWriteContext } from '../flightApply'
import { createMemoryFlightStore } from '../flightMemory'
import { hashBasis, type PartnerFlightInput, type PartnerFlightSnapshot } from '../flightModel'
import { parsePartnerFlights } from '../flightSchema'
import { createMemoryPartnerStore } from '../memoryStore'
import { sha256Hex } from '../secrets'
import { PartnerHashUnreadError, type StoredFlight } from '../flightStore'

const TODAY = '2026-03-15'
const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '55555555-5555-4555-8555-555555555555'
const APP = '22222222-2222-4222-8222-222222222222'
const CONN = '44444444-4444-4444-8444-444444444444'
const CFI = '66666666-6666-4666-8666-666666666666'
const NOW = new Date('2026-03-15T18:05:00.000Z')

const context: FlightWriteContext = {
  userId: USER,
  partnerAppId: APP,
  connectionId: CONN,
  slug: 'northwind',
  now: NOW,
}

function body(overrides: Record<string, unknown> = {}) {
  return {
    externalId: 'nw-leg-1001',
    date: TODAY,
    role: 'Dual Received',
    aircraftCategoryClass: 'ASEL',
    aircraftMakeModel: 'Cessna 172S',
    registration: 'N123AB',
    departure: 'KORD',
    destination: 'KORD',
    flightTime: { total: 1.3, dual: 1.3 },
    oooi: { out: '1445', in: '1610', isZulu: true },
    trainingInstructor: 'Jordan Hale',
    remarks: 'Dual pattern work for Alex Kim.',
    ...overrides,
  }
}

function input(overrides: Record<string, unknown> = {}): PartnerFlightInput {
  const parsed = parsePartnerFlights(body(overrides), TODAY)
  if (!parsed.ok) throw new Error('fixture')
  return parsed.flights[0]!
}

async function seed(
  memory: ReturnType<typeof createMemoryFlightStore>,
  snapshot: PartnerFlightSnapshot,
  extra: Partial<StoredFlight> = {}
) {
  const version = extra.version ?? 1
  const hash = await memory.store.hashBasis(hashBasis(snapshot, extra.meters ?? null, version))
  const flight: StoredFlight = {
    id: extra.id ?? '77777777-7777-4777-8777-777777777777',
    userId: extra.userId ?? USER,
    importSource: extra.importSource ?? 'partner:northwind',
    fcvFlightId: extra.fcvFlightId === undefined ? snapshot.externalId : extra.fcvFlightId,
    importBatchId: null,
    importMetadata: extra.importMetadata ?? { last_partner_data_hash: hash, source: 'partner:northwind' },
    dataHash: extra.dataHash ?? hash,
    version,
    signed: extra.signed ?? false,
    isVoid: extra.isVoid ?? false,
    signaturePending: false,
    pendingInstructorId: null,
    meters: extra.meters ?? null,
    snapshot,
  }
  memory.flights.push(flight)
  return flight
}

describe('partner flights', () => {
  it('creates a flight for the connection user and never writes a signature', async () => {
    const memory = createMemoryFlightStore()
    const result = await applyPartnerFlight(memory.store, context, input(), [], 0)
    expect(result).toMatchObject({ status: 'created', externalId: 'nw-leg-1001', httpStatus: 201 })
    expect(memory.flights).toHaveLength(1)
    expect(memory.flights[0]?.userId).toBe(USER)
    expect(memory.flights[0]?.importSource).toBe('partner:northwind')
    expect(memory.flights[0]?.fcvFlightId).toBe('nw-leg-1001')
    expect(memory.flights[0]?.signed).toBe(false)
    expect(memory.flights[0]?.importMetadata?.last_partner_data_hash).toBe(memory.flights[0]?.dataHash)
    expect(memory.flags.signatureWrites).toBe(0)
    expect(memory.reviews).toHaveLength(0)
  })

  it('updates an unsigned unedited partner row and leaves an identical retry unchanged', async () => {
    const memory = createMemoryFlightStore()
    await applyPartnerFlight(memory.store, context, input(), [], 0)
    const changed = input({ remarks: 'Updated dual remarks for Alex Kim.' })
    const updated = await applyPartnerFlight(memory.store, context, changed, [], 0)
    expect(updated.status).toBe('updated')
    expect(memory.flights).toHaveLength(1)
    expect(memory.flights[0]?.snapshot.remarks).toBe('Updated dual remarks for Alex Kim.')
    expect(memory.flights[0]?.importMetadata?.last_partner_data_hash).toBe(memory.flights[0]?.dataHash)
    const again = await applyPartnerFlight(memory.store, context, changed, [], 0)
    expect(again.status).toBe('unchanged')
  })

  it('stores the trigger hash, updates an unedited re-POST in place, and reviews a later pilot edit', async () => {
    const memory = createMemoryFlightStore()
    const created = await applyPartnerFlight(memory.store, context, input(), [], 0)
    expect(created.status).toBe('created')
    const inserted = memory.flights[0]
    expect(inserted).toBeTruthy()
    const predicted = await memory.store.hashBasis(hashBasis(inserted!.snapshot, inserted!.meters, inserted!.version))
    expect(inserted!.dataHash).not.toBe(predicted)
    expect(inserted!.importMetadata?.last_partner_data_hash).toBe(inserted!.dataHash)
    expect(inserted!.importMetadata?.partner_hash_stamp).toBeUndefined()

    const revised = input({ remarks: 'Updated dual remarks for Alex Kim.' })
    const updated = await applyPartnerFlight(memory.store, context, revised, [], 0)
    expect(updated).toMatchObject({ status: 'updated', httpStatus: 200 })
    expect(memory.flights).toHaveLength(1)
    expect(memory.reviews).toHaveLength(0)
    expect(memory.flights[0]?.snapshot.remarks).toBe('Updated dual remarks for Alex Kim.')
    expect(memory.flights[0]?.importMetadata?.last_partner_data_hash).toBe(memory.flights[0]?.dataHash)

    memory.flights[0]!.dataHash = 'pilot-edited-hash'
    const review = await applyPartnerFlight(
      memory.store,
      context,
      input({ remarks: 'Partner rewrite after the pilot edit.' }),
      [],
      0
    )
    expect(review).toMatchObject({ status: 'needs_review', reason: 'pilot_edited', httpStatus: 202 })
    expect(memory.reviews).toHaveLength(1)
    expect(memory.flights[0]?.snapshot.remarks).toBe('Updated dual remarks for Alex Kim.')
    expect(memory.flights[0]?.dataHash).toBe('pilot-edited-hash')
  })

  it('does not keep a half-tracked row when the trigger hash cannot be read back', async () => {
    const memory = createMemoryFlightStore()
    memory.flags.unreadHash = true
    await expect(applyPartnerFlight(memory.store, context, input(), [], 0)).rejects.toBeInstanceOf(PartnerHashUnreadError)
    expect(memory.flights).toHaveLength(0)
    expect(memory.reviews).toHaveLength(0)

    memory.flags.unreadHash = false
    await applyPartnerFlight(memory.store, context, input(), [], 0)
    const remarks = memory.flights[0]?.snapshot.remarks
    const baseline = memory.flights[0]?.importMetadata?.last_partner_data_hash
    memory.flags.unreadHash = true
    await expect(
      applyPartnerFlight(memory.store, context, input({ remarks: 'This rewrite must not land.' }), [], 0)
    ).rejects.toBeInstanceOf(PartnerHashUnreadError)
    expect(memory.flights).toHaveLength(1)
    expect(memory.flights[0]?.snapshot.remarks).toBe(remarks)
    expect(memory.flights[0]?.importMetadata?.last_partner_data_hash).toBe(baseline)
    expect(memory.flights[0]?.dataHash).toBe(baseline)
    expect(memory.reviews).toHaveLength(0)
  })

  it('keeps the partner hash stamp inside the trigger and private to the service role', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261202120000_partner_hash_stamp.sql'), 'utf8')
    expect(sql).toContain("current_setting('logifi.partner_hash_stamp', true) = 'pending'")
    expect(sql).toContain("jsonb_build_object('last_partner_data_hash', computed_hash)")
    expect(sql).toContain("RAISE EXCEPTION 'partner_hash_unread'")
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.partner_commit_log_entry(text, jsonb) TO service_role')
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.partner_commit_log_entry(text, jsonb) FROM PUBLIC')
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.partner_commit_log_entry(text, jsonb) FROM anon, authenticated')
    expect(sql).not.toContain('GRANT EXECUTE ON FUNCTION public.partner_commit_log_entry(text, jsonb) TO anon')
    expect(sql).not.toContain('GRANT EXECUTE ON FUNCTION public.partner_commit_log_entry(text, jsonb) TO authenticated')

    const versionSql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261229133100_partner_deleted_externals.sql'),
      'utf8'
    )
    expect(versionSql).toContain('partner_deleted_externals')
    expect(versionSql).toContain("import_source LIKE 'partner:%'")
    expect(versionSql).toContain('expected_version')
    expect(versionSql).toContain('AND log_entries.version = v_expected')
    expect(versionSql).toContain("RAISE EXCEPTION 'partner_deleted'")
  })

  it('returns unchanged for an identical signed row and does not open a review', async () => {
    const memory = createMemoryFlightStore()
    const flight = input()
    await seed(memory, flight.snapshot, { signed: true })
    const result = await applyPartnerFlight(memory.store, context, flight, [], 0)
    expect(result.status).toBe('unchanged')
    expect(memory.reviews).toHaveLength(0)
    expect(memory.flags.signatureWrites).toBe(0)
  })

  it('sends a signed change to review and does not update the row', async () => {
    const memory = createMemoryFlightStore()
    const original = input()
    await seed(memory, original.snapshot, { signed: true })
    const result = await applyPartnerFlight(memory.store, context, input({ remarks: 'Partner tried to rewrite a signed lesson.' }), [], 0)
    expect(result).toMatchObject({ status: 'needs_review', reason: 'signed', httpStatus: 202 })
    expect(memory.flights[0]?.snapshot.remarks).toBe(original.snapshot.remarks)
    expect(memory.reviews[0]?.kind).toBe('partner_update')
    expect(memory.flags.signatureWrites).toBe(0)
  })

  it('sends a pilot edit to review when the stored hash no longer matches', async () => {
    const memory = createMemoryFlightStore()
    const original = input()
    await seed(memory, original.snapshot, { dataHash: 'pilot-edited-hash' })
    const result = await applyPartnerFlight(memory.store, context, input({ remarks: 'Partner rewrite.' }), [], 0)
    expect(result).toMatchObject({ status: 'needs_review', reason: 'pilot_edited' })
    expect(memory.flights[0]?.snapshot.remarks).toBe(original.snapshot.remarks)
  })

  it('opens a review for a close same-tail flight and does not insert', async () => {
    const memory = createMemoryFlightStore()
    const hand = input({ externalId: 'hand-1', oooi: { out: '1445', in: '1610' } })
    await seed(memory, hand.snapshot, { id: '88888888-8888-4888-8888-888888888888', fcvFlightId: null, importSource: null })
    const result = await applyPartnerFlight(
      memory.store,
      context,
      input({ oooi: { out: '1448', in: '1612' } }),
      [],
      0
    )
    expect(result).toMatchObject({ status: 'needs_review', reason: 'heuristic_match' })
    if (result.status === 'needs_review') expect(result.candidateEntryIds).toEqual(['88888888-8888-4888-8888-888888888888'])
    expect(memory.flights).toHaveLength(1)
  })

  it('treats a midnight wrap of five minutes as the same possible flight', async () => {
    const memory = createMemoryFlightStore()
    const hand = input({ externalId: 'hand-1', oooi: { out: '2358', in: '0005' } })
    await seed(memory, hand.snapshot, { fcvFlightId: null, importSource: null })
    const result = await applyPartnerFlight(memory.store, context, input({ oooi: { out: '0002', in: '0010' } }), [], 0)
    expect(result.status).toBe('needs_review')
    expect(memory.flights).toHaveLength(1)
  })

  it('inserts a second flight when out and in are far apart even if the duration matches', async () => {
    const memory = createMemoryFlightStore()
    const hand = input({ externalId: 'hand-1', flightTime: { total: 1.3 }, oooi: { out: '0800', in: '0930' } })
    await seed(memory, hand.snapshot, { fcvFlightId: null, importSource: null })
    const result = await applyPartnerFlight(
      memory.store,
      context,
      input({ externalId: 'nw-leg-1002', flightTime: { total: 1.3, dual: 0 }, oooi: { out: '1445', in: '1610' } }),
      [],
      0
    )
    expect(result.status).toBe('created')
    expect(memory.flights).toHaveLength(2)
  })

  it('opens a review when either side is missing out or in', async () => {
    const memory = createMemoryFlightStore()
    const hand = input({ externalId: 'hand-1' })
    const snapshot = { ...hand.snapshot, oooi: null }
    await seed(memory, snapshot, { fcvFlightId: null, importSource: null })
    const result = await applyPartnerFlight(memory.store, context, input(), [], 0)
    expect(result).toMatchObject({ status: 'needs_review', reason: 'heuristic_match' })
    expect(memory.flights).toHaveLength(1)
  })

  it('sends a re-push of a deleted partner flight to review and does not recreate it', async () => {
    const memory = createMemoryFlightStore()
    memory.deletedExternals.push({
      userId: USER,
      importSource: 'partner:northwind',
      externalId: 'nw-leg-1001',
      entryId: '77777777-7777-4777-8777-777777777777',
      deletedAt: NOW.toISOString(),
    })
    const result = await applyPartnerFlight(memory.store, context, input(), [], 0)
    expect(result).toMatchObject({ status: 'needs_review', reason: 'deleted', httpStatus: 202 })
    expect(memory.flights).toHaveLength(0)
    expect(memory.reviews).toHaveLength(1)
  })

  it('does not overwrite a partner row whose version changed after the pre-write read', async () => {
    const memory = createMemoryFlightStore()
    const original = input()
    await applyPartnerFlight(memory.store, context, original, [], 0)
    const remarks = memory.flights[0]?.snapshot.remarks
    const inner = memory.store.update.bind(memory.store)
    memory.store.update = async (flight) => {
      memory.flights[0]!.version += 1
      memory.flights[0]!.dataHash = 'pilot-mid-push'
      return inner(flight)
    }
    const result = await applyPartnerFlight(
      memory.store,
      context,
      input({ remarks: 'Partner overwrite after the pilot saved.' }),
      [],
      0
    )
    expect(result).toMatchObject({ status: 'needs_review', reason: 'pilot_edited', httpStatus: 202 })
    expect(memory.flights[0]?.snapshot.remarks).toBe(remarks)
    expect(memory.flights[0]?.dataHash).toBe('pilot-mid-push')
  })

  it('retries a unique-index race and updates the existing row', async () => {
    const memory = createMemoryFlightStore()
    const original = input({ registration: 'N999ZZ' })
    await seed(memory, original.snapshot)
    memory.flags.missExactOnce = true
    const result = await applyPartnerFlight(memory.store, context, input({ remarks: 'Retry after the unique index.' }), [], 0)
    expect(result.status).toBe('updated')
    expect(memory.flights).toHaveLength(1)
    expect(memory.flights[0]?.snapshot.remarks).toBe('Retry after the unique index.')
  })

  it('upserts a pending review instead of duplicating it', async () => {
    const memory = createMemoryFlightStore()
    const hand = input({ externalId: 'hand-1' })
    await seed(memory, { ...hand.snapshot, oooi: null }, { fcvFlightId: null, importSource: null })
    const first = await applyPartnerFlight(memory.store, context, input({ remarks: 'First' }), [], 0)
    const second = await applyPartnerFlight(memory.store, context, input({ remarks: 'Second' }), [], 0)
    expect(first.status).toBe('needs_review')
    expect(second.status).toBe('needs_review')
    expect(memory.reviews).toHaveLength(1)
    expect(memory.reviews[0]?.proposedPayload.remarks).toBe('Second')
  })

  it('returns resolved_keep_mine for the same payload and opens a new review when it changes', async () => {
    const memory = createMemoryFlightStore()
    const flight = input()
    memory.reviews.push({
      id: '99999999-9999-4999-8999-999999999999',
      userId: USER,
      partnerAppId: APP,
      externalId: flight.snapshot.externalId,
      kind: 'heuristic_duplicate',
      status: 'keep_mine',
      proposedPayload: flight.snapshot,
      existingEntryId: null,
      candidateEntryIds: [],
    })
    const same = await applyPartnerFlight(memory.store, context, flight, [], 0)
    expect(same.status).toBe('resolved_keep_mine')
    expect(memory.flights).toHaveLength(0)
    const changed = await applyPartnerFlight(memory.store, context, input({ remarks: 'Changed after keep mine.' }), [], 0)
    expect(changed).toMatchObject({ status: 'needs_review', reason: 'heuristic_match' })
    expect(memory.flights).toHaveLength(0)
  })

  it('sets signature pending for dual and assigns one matching instructor', async () => {
    const memory = createMemoryFlightStore()
    const roster = [{ instructorId: CFI, email: 'jordan.hale@example.com', cfiNumber: '1234567CFI' }]
    const result = await applyPartnerFlight(
      memory.store,
      context,
      input({ instructorEmail: 'Jordan.Hale@example.com', instructorCfiNumber: '1234567cfi' }),
      roster,
      0
    )
    expect(result.status).toBe('created')
    expect(memory.flights[0]?.signaturePending).toBe(true)
    expect(memory.flights[0]?.pendingInstructorId).toBe(CFI)
  })

  it('leaves the instructor unset when dual matches nobody or more than one roster row', async () => {
    const memory = createMemoryFlightStore()
    const roster = [
      { instructorId: CFI, email: 'jordan.hale@example.com', cfiNumber: '1234567CFI' },
      { instructorId: OTHER, email: 'jordan.hale@example.com', cfiNumber: '1234567CFI' },
    ]
    await applyPartnerFlight(memory.store, context, input({ instructorEmail: 'jordan.hale@example.com' }), roster, 0)
    expect(memory.flights[0]?.signaturePending).toBe(true)
    expect(memory.flights[0]?.pendingInstructorId).toBeNull()
    const solo = createMemoryFlightStore()
    await applyPartnerFlight(solo.store, context, input({ flightTime: { total: 1.2, dual: 0 }, role: 'PIC' }), roster, 0)
    expect(solo.flights[0]?.signaturePending).toBe(false)
    expect(solo.flights[0]?.pendingInstructorId).toBeNull()
  })

  it('rejects mass assignment, unknown roles, and a future date', () => {
    expect(parsePartnerFlights(body({ user_id: USER }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights(body({ is_void: true }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights(body({ data_hash: 'abc' }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights(body({ signature_hash: 'abc' }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights(body({ role: 'Captain' }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights(body({ date: '2026-03-16' }), TODAY).ok).toBe(false)
    expect(parsePartnerFlights({ flights: Array.from({ length: 51 }, () => body()) }, TODAY).ok).toBe(false)
  })

  it('returns only ids and status for a lookup', () => {
    const pending = partnerFlightLookup('nw-leg-1001', { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }, {
      id: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
      status: 'pending',
    })
    expect(pending).toEqual({
      externalId: 'nw-leg-1001',
      status: 'pending',
      entryId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      reviewId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
    })
    expect(pending && 'remarks' in pending).toBe(false)
    expect(partnerFlightLookup('nw-leg-1001', null, null)).toBeNull()
  })
})

describe('partner flight bearer', () => {
  const RAW = 'logifi_at_example_not_real'

  async function issued(scope = 'flights:write', status: 'active' | 'disabled' = 'active') {
    const store = createMemoryPartnerStore([
      {
        id: APP,
        name: 'Northwind Training',
        slug: 'northwind',
        clientId: 'partner_test_app1',
        clientSecretHash: 'scrypt$not-used',
        redirectUris: ['https://example.com/cb'],
        status,
      },
    ])
    const connection = await store.insertConnection({
      userId: USER,
      partnerAppId: APP,
      scope,
      grantedAt: NOW.toISOString(),
    })
    const token = await store.insertToken({
      connectionId: connection.id,
      tokenType: 'access',
      tokenHash: sha256Hex(RAW),
      expiresAt: '2026-03-15T19:05:00.000Z',
    })
    return { store, connection, token }
  }

  it('accepts a hashed access token and returns the connection user', async () => {
    const { store, token } = await issued()
    expect(token.tokenHash).toBe(sha256Hex(RAW))
    expect(token.tokenHash).not.toBe(RAW)
    expect(token.tokenHash).toMatch(/^[a-f0-9]{64}$/)
    const result = await readPartnerPrincipal(store, `Bearer ${RAW}`, 'flights:write', NOW)
    expect(result.ok && result.principal.userId).toBe(USER)
  })

  it('rejects a missing scope, a disabled app, a refresh token, and an expired token', async () => {
    const missing = await issued('endorsements:write')
    const denied = await readPartnerPrincipal(missing.store, `Bearer ${RAW}`, 'flights:write', NOW)
    expect(denied).toMatchObject({ ok: false, status: 403, error: 'insufficient_scope' })

    const disabled = await issued('flights:write', 'disabled')
    const blocked = await readPartnerPrincipal(disabled.store, `Bearer ${RAW}`, 'flights:write', NOW)
    expect(blocked).toMatchObject({ ok: false, status: 403 })

    const refresh = await issued()
    refresh.token.tokenType = 'refresh'
    const wrongType = await readPartnerPrincipal(refresh.store, `Bearer ${RAW}`, 'flights:write', NOW)
    expect(wrongType).toMatchObject({ ok: false, status: 401 })

    const expired = await issued()
    expired.token.expiresAt = '2026-03-15T17:00:00.000Z'
    const stale = await readPartnerPrincipal(expired.store, `Bearer ${RAW}`, 'flights:write', NOW)
    expect(stale).toMatchObject({ ok: false, status: 401, error: 'invalid_token' })
  })
})
