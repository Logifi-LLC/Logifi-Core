import { describe, expect, it, vi } from 'vitest'
import { addCredits } from '../creditsBalance'
import { CreditReferenceDuplicateError } from '../creditsReference'

describe('addCredits', () => {
  it('uses atomic apply-delta RPC for balance and ledger', async () => {
    const rpc = vi.fn(async () => ({ data: 42, error: null }))
    const service = {
      rpc,
      from: vi.fn((table: string) => {
        if (table === 'user_profiles') {
          return {
            upsert: vi.fn(async () => ({ error: null })),
          }
        }
        throw new Error(`unexpected table ${table}`)
      }),
    }

    const balance = await addCredits(service as never, 'user-1', 5, {
      referenceId: 'stripe:cs_1',
      paymentMethod: 'stripe',
    })

    expect(balance).toBe(42)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('service_apply_credit_delta', {
      p_user_id: 'user-1',
      p_delta: 5,
      p_type: 'purchase',
      p_description: 'Added 5 credits',
      p_spread_id: null,
      p_payment_method: 'stripe',
      p_reference_id: 'stripe:cs_1',
    })
  })

  it('throws CreditReferenceDuplicateError on unique_violation without a compensating debit', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: '23505', message: 'Credit reference already granted' },
    }))
    const service = {
      rpc,
      from: vi.fn((table: string) => {
        if (table === 'user_profiles') {
          return {
            upsert: vi.fn(async () => ({ error: null })),
          }
        }
        throw new Error(`unexpected table ${table}`)
      }),
    }

    await expect(
      addCredits(service as never, 'user-1', 5, { referenceId: 'apple:txn-1' })
    ).rejects.toBeInstanceOf(CreditReferenceDuplicateError)

    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
