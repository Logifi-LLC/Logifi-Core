import { afterEach, describe, expect, it, vi } from 'vitest'
import { isMockCreditsEnabled } from '../creditsMockEnabled'
import { grantCreditsIdempotent, hasPurchaseForReference } from '../creditsPayment'

vi.mock('../creditsBalance', () => ({
  addCredits: vi.fn(async () => 35),
  getCreditsBalance: vi.fn(async () => 35),
}))

import { addCredits, getCreditsBalance } from '../creditsBalance'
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
