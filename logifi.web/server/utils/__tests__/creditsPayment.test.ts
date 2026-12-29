import { afterEach, describe, expect, it, vi } from 'vitest'
import { isMockCreditsEnabled } from '../creditsMockEnabled'
import { clawbackCreditsIdempotent, grantCreditsIdempotent, hasPurchaseForReference } from '../creditsPayment'

vi.mock('../creditsBalance', () => ({
  addCredits: vi.fn(async () => 35),
  getCreditsBalance: vi.fn(async () => 35),
  applyCreditDelta: vi.fn(async () => 10),
}))

import { addCredits, applyCreditDelta, getCreditsBalance } from '../creditsBalance'
import { CreditReferenceDuplicateError } from '../creditsReference'

describe('isMockCreditsEnabled', () => {
  const original = { ...process.env }

  afterEach(() => {
    process.env = { ...original }
  })

  it('returns true when NUXT_CREDITS_MOCK_ENABLED=true', () => {
    process.env.NUXT_CREDITS_MOCK_ENABLED = 'true'
    process.env.CREDITS_MOCK_ENABLED = 'false'
    expect(isMockCreditsEnabled()).toBe(true)
  })

  it('returns false when NUXT_CREDITS_MOCK_ENABLED=false', () => {
    process.env.NUXT_CREDITS_MOCK_ENABLED = 'false'
    expect(isMockCreditsEnabled()).toBe(false)
  })
})

function mockServiceWithReference(existing: { id: string } | null) {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: existing, error: null })),
          })),
        })),
      })),
    })),
  }
}

describe('grantCreditsIdempotent', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('skips addCredits when reference already exists', async () => {
    const service = mockServiceWithReference({ id: 'tx-1' })

    const result = await grantCreditsIdempotent(
      service as never,
      'user-1',
      25,
      { referenceId: 'stripe:cs_test_123', paymentMethod: 'stripe' }
    )

    expect(result.granted).toBe(false)
    expect(result.credits).toBe(35)
    expect(getCreditsBalance).toHaveBeenCalled()
    expect(addCredits).not.toHaveBeenCalled()
  })

  it('grants credits when reference is new', async () => {
    const service = mockServiceWithReference(null)

    const result = await grantCreditsIdempotent(
      service as never,
      'user-1',
      10,
      { referenceId: 'stripe:cs_new', paymentMethod: 'stripe' }
    )

    expect(result.granted).toBe(true)
    expect(result.credits).toBe(35)
    expect(addCredits).toHaveBeenCalledWith(
      service,
      'user-1',
      10,
      expect.objectContaining({ referenceId: 'stripe:cs_new', paymentMethod: 'stripe' })
    )
  })

  it('treats duplicate reference insert as already granted', async () => {
    const service = mockServiceWithReference(null)
    vi.mocked(addCredits).mockRejectedValueOnce(new CreditReferenceDuplicateError())

    const result = await grantCreditsIdempotent(
      service as never,
      'user-1',
      10,
      { referenceId: 'stripe:cs_race', paymentMethod: 'stripe' }
    )

    expect(result.granted).toBe(false)
    expect(result.credits).toBe(35)
    expect(getCreditsBalance).toHaveBeenCalled()
  })

  it('retries of the same Apple transaction id never add credits twice', async () => {
    let existing: { id: string } | null = null
    const service = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: existing, error: null })),
            })),
          })),
        })),
      })),
    }
    const options = {
      referenceId: 'apple:1000000123456789',
      paymentMethod: 'apple_iap',
      description: 'Purchased 25 credits (Apple IAP)',
    }

    const first = await grantCreditsIdempotent(service as never, 'user-1', 25, options)
    existing = { id: 'tx-apple-1' }
    const retry = await grantCreditsIdempotent(service as never, 'user-1', 25, options)

    expect(first.granted).toBe(true)
    expect(retry.granted).toBe(false)
    expect(addCredits).toHaveBeenCalledTimes(1)
    expect(addCredits).toHaveBeenCalledWith(
      service,
      'user-1',
      25,
      expect.objectContaining({ referenceId: 'apple:1000000123456789' })
    )
  })
})

describe('clawbackCreditsIdempotent', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('debits min(balance, granted) so already-spent credits do not fail', async () => {
    vi.mocked(getCreditsBalance).mockResolvedValueOnce(3)
    vi.mocked(applyCreditDelta).mockResolvedValueOnce(0)

    const result = await clawbackCreditsIdempotent(
      { from: vi.fn() } as never,
      'user-1',
      25,
      { referenceId: 'stripe:refund:ch_1', paymentMethod: 'stripe' }
    )

    expect(result).toEqual({ credits: 0, debit: 3, clawed: true })
    expect(applyCreditDelta).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      -3,
      expect.objectContaining({
        type: 'refund',
        referenceId: 'stripe:refund:ch_1',
      })
    )
  })

  it('skips debit when the balance is already zero', async () => {
    vi.mocked(getCreditsBalance).mockResolvedValueOnce(0)

    const result = await clawbackCreditsIdempotent(
      { from: vi.fn() } as never,
      'user-1',
      25,
      { referenceId: 'stripe:refund:ch_spent' }
    )

    expect(result).toEqual({ credits: 0, debit: 0, clawed: false })
    expect(applyCreditDelta).not.toHaveBeenCalled()
  })

  it('treats duplicate refund reference as already clawed', async () => {
    vi.mocked(getCreditsBalance).mockResolvedValue(10)
    vi.mocked(applyCreditDelta).mockRejectedValueOnce(new CreditReferenceDuplicateError())

    const result = await clawbackCreditsIdempotent(
      { from: vi.fn() } as never,
      'user-1',
      25,
      { referenceId: 'stripe:refund:ch_dup' }
    )

    expect(result.clawed).toBe(false)
    expect(result.debit).toBe(0)
  })
})

describe('hasPurchaseForReference', () => {
  it('returns false when no matching transaction', async () => {
    const service = mockServiceWithReference(null)
    await expect(hasPurchaseForReference(service as never, 'stripe:abc')).resolves.toBe(false)
  })

  it('returns true when purchase exists', async () => {
    const service = mockServiceWithReference({ id: 'tx-1' })
    await expect(hasPurchaseForReference(service as never, 'stripe:abc')).resolves.toBe(true)
  })
})
