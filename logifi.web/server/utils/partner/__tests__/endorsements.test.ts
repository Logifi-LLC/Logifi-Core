import { describe, expect, it } from 'vitest'
import { readPartnerPrincipal } from '../bearer'
import { applyPartnerEndorsement, endorsementDraftIsSignable } from '../endorsementApply'
import { createMemoryEndorsementStore } from '../endorsementMemory'
import { parsePartnerEndorsements } from '../endorsementSchema'
import { createMemoryPartnerStore } from '../memoryStore'
import { sha256Hex } from '../secrets'

const USER = '11111111-1111-4111-8111-111111111111'
const APP = '22222222-2222-4222-8222-222222222222'
const CFI = '66666666-6666-4666-8666-666666666666'
const OTHER = '55555555-5555-4555-8555-555555555555'
const NOW = new Date('2026-03-15T18:05:00.000Z')

function body(overrides: Record<string, unknown> = {}) {
  return {
    externalId: 'nw-endorsement-204',
    templateCode: 'A.6',
    title: 'A.6 Solo flight (first 90-calendar-day period)',
    renderedBody: 'I certify that Alex Kim has received the required training to solo in N123AB.',
    regulationRefs: '61.87(n)',
    ...overrides,
  }
}

function input(overrides: Record<string, unknown> = {}) {
  const parsed = parsePartnerEndorsements(body(overrides))
  if (!parsed.ok) throw new Error('fixture')
  return parsed.endorsements[0]!
}

describe('partner endorsement drafts', () => {
  it('creates an unsigned draft that sign_endorsement can still accept', async () => {
    const memory = createMemoryEndorsementStore()
    const result = await applyPartnerEndorsement(memory.store, { userId: USER, slug: 'northwind' }, input(), [])
    expect(result).toMatchObject({ status: 'created', externalId: 'nw-endorsement-204', httpStatus: 201 })
    const row = memory.rows[0]
    expect(row?.studentId).toBe(USER)
    expect(row?.status).toBe('draft')
    expect(row?.instructorId).toBeNull()
    expect(row?.isImported).toBe(false)
    expect(row?.signatureHash).toBeNull()
    expect(row?.importSource).toBe('partner:northwind')
    expect(row?.snapshot.renderedBody).toContain('Alex Kim')
    expect(row && endorsementDraftIsSignable(row)).toBe(true)
  })

  it('assigns one matching instructor and leaves zero or many unmatched', async () => {
    const one = createMemoryEndorsementStore()
    const roster = [{ instructorId: CFI, email: 'jordan.hale@example.com', cfiNumber: '1234567CFI' }]
    await applyPartnerEndorsement(
      one.store,
      { userId: USER, slug: 'northwind' },
      input({ instructorEmail: 'jordan.hale@example.com' }),
      roster
    )
    expect(one.rows[0]?.status).toBe('pending')
    expect(one.rows[0]?.instructorId).toBe(CFI)
    expect(one.rows[0]?.isImported).toBe(false)

    const many = createMemoryEndorsementStore()
    await applyPartnerEndorsement(
      many.store,
      { userId: USER, slug: 'northwind' },
      input({ instructorEmail: 'jordan.hale@example.com' }),
      [...roster, { instructorId: OTHER, email: 'jordan.hale@example.com', cfiNumber: '9999999CFI' }]
    )
    expect(many.rows[0]?.status).toBe('draft')
    expect(many.rows[0]?.instructorId).toBeNull()
  })

  it('updates a draft and refuses a signed or cancelled row', async () => {
    const memory = createMemoryEndorsementStore()
    await applyPartnerEndorsement(memory.store, { userId: USER, slug: 'northwind' }, input(), [])
    const updated = await applyPartnerEndorsement(
      memory.store,
      { userId: USER, slug: 'northwind' },
      input({ renderedBody: 'I certify that Alex Kim has received the required training to solo in N123AB. Updated.' }),
      []
    )
    expect(updated.status).toBe('updated')
    expect(memory.rows).toHaveLength(1)
    expect(memory.rows[0]?.snapshot.renderedBody).toContain('Updated')
    expect(memory.rows[0]?.signatureHash).toBeNull()
    expect(memory.rows[0]?.isImported).toBe(false)

    memory.rows[0]!.status = 'signed'
    const locked = await applyPartnerEndorsement(
      memory.store,
      { userId: USER, slug: 'northwind' },
      input({ renderedBody: 'Should not replace a signed endorsement.' }),
      []
    )
    expect(locked).toMatchObject({ status: 'locked', reason: 'signed', httpStatus: 409 })
    expect(memory.rows[0]?.snapshot.renderedBody).toContain('Updated')
    expect(endorsementDraftIsSignable(memory.rows[0]!)).toBe(false)

    memory.rows[0]!.status = 'cancelled'
    const cancelled = await applyPartnerEndorsement(memory.store, { userId: USER, slug: 'northwind' }, input(), [])
    expect(cancelled).toMatchObject({ status: 'locked', reason: 'cancelled' })
  })

  it('retries a unique-index race as an update', async () => {
    const memory = createMemoryEndorsementStore()
    await applyPartnerEndorsement(memory.store, { userId: USER, slug: 'northwind' }, input(), [])
    memory.flags.missExactOnce = true
    const result = await applyPartnerEndorsement(
      memory.store,
      { userId: USER, slug: 'northwind' },
      input({ title: 'A.6 Solo flight (first 90-calendar-day period) retry' }),
      []
    )
    expect(result.status).toBe('updated')
    expect(memory.rows).toHaveLength(1)
  })

  it('rejects an unknown template, a signature claim, and a batch over 20', () => {
    expect(parsePartnerEndorsements(body({ templateCode: 'A.999' })).ok).toBe(false)
    expect(parsePartnerEndorsements(body({ student_id: USER })).ok).toBe(false)
    expect(parsePartnerEndorsements(body({ status: 'signed' })).ok).toBe(false)
    expect(parsePartnerEndorsements(body({ signatureHash: 'abc' })).ok).toBe(false)
    expect(parsePartnerEndorsements(body({ is_imported: true })).ok).toBe(false)
    expect(parsePartnerEndorsements({ endorsements: Array.from({ length: 21 }, () => body()) }).ok).toBe(false)
  })
})

describe('partner endorsement bearer', () => {
  it('rejects a flights-only token', async () => {
    const store = createMemoryPartnerStore([
      {
        id: APP,
        name: 'Northwind Training',
        slug: 'northwind',
        clientId: 'partner_test_app1',
        clientSecretHash: 'scrypt$not-used',
        redirectUris: ['https://example.com/cb'],
        status: 'active',
      },
    ])
    const connection = await store.insertConnection({
      userId: USER,
      partnerAppId: APP,
      scope: 'flights:write',
      grantedAt: NOW.toISOString(),
    })
    const raw = 'logifi_at_example_not_real'
    await store.insertToken({
      connectionId: connection.id,
      tokenType: 'access',
      tokenHash: sha256Hex(raw),
      expiresAt: '2026-03-15T19:05:00.000Z',
    })
    const result = await readPartnerPrincipal(store, `Bearer ${raw}`, 'endorsements:write', NOW)
    expect(result).toMatchObject({ ok: false, status: 403, error: 'insufficient_scope' })
  })
})
