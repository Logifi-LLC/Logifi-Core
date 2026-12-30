import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  creditsBalanceFromLedgerAmounts,
  grantWelcomeCredits,
  hasWelcomeCreditsGrant,
  reconcileCreditsBalanceFromLedger,
} from '../creditsBalance'
import { WELCOME_CREDITS, welcomeCreditsReferenceId } from '../../../shared/creditsWelcome'

type MockService = {
  from: ReturnType<typeof vi.fn>
  rpc: ReturnType<typeof vi.fn>
  credits: number
  welcomeGrantExists: boolean
  insertedTransactions: Array<Record<string, unknown>>
}

function createMockService(initial: { credits?: number; welcomeGrantExists?: boolean } = {}): MockService {
  const state = {
    credits: initial.credits ?? 0,
    welcomeGrantExists: initial.welcomeGrantExists ?? false,
    insertedTransactions: [] as Array<Record<string, unknown>>,
  }

  const service = {
    rpc: vi.fn(async (name: string, args: {
      p_delta: number
      p_type?: string
      p_reference_id?: string | null
      p_description?: string | null
    }) => {
      if (name !== 'service_apply_credit_delta') throw new Error(`Unexpected rpc ${name}`)
      state.credits += args.p_delta
      state.insertedTransactions.push({
        type: args.p_type,
        amount: args.p_delta,
        reference_id: args.p_reference_id,
        description: args.p_description,
      })
      if (args.p_reference_id && String(args.p_reference_id).startsWith('welcome:')) {
        state.welcomeGrantExists = true
      }
      return { data: state.credits, error: null }
    }),
    get credits() {
      return state.credits
    },
    get welcomeGrantExists() {
      return state.welcomeGrantExists
    },
    get insertedTransactions() {
      return state.insertedTransactions
    },
    from: vi.fn((table: string) => {
      if (table === 'credit_transactions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((_column: string, value: string) => ({
              maybeSingle: vi.fn(async () => ({
                data: state.welcomeGrantExists && value.startsWith('welcome:') ? { id: 'tx-welcome' } : null,
                error: null,
              })),
            })),
          })),
        }
      }

      if (table === 'user_profiles') {
        return {
          upsert: vi.fn(async () => ({ error: null })),
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: { credits: state.credits }, error: null })),
            })),
          })),
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    }),
  }

  return service as MockService
}

describe('hasWelcomeCreditsGrant', () => {
  it('returns true when welcome reference exists', async () => {
    const service = createMockService({ welcomeGrantExists: true })
    await expect(hasWelcomeCreditsGrant(service as never, 'user-1')).resolves.toBe(true)
  })

  it('returns false when welcome reference is missing', async () => {
    const service = createMockService({ welcomeGrantExists: false })
    await expect(hasWelcomeCreditsGrant(service as never, 'user-1')).resolves.toBe(false)
  })
})

describe('grantWelcomeCredits', () => {
  it('grants welcome credits once', async () => {
    const service = createMockService({ credits: 0, welcomeGrantExists: false })

    const result = await grantWelcomeCredits(service as never, 'user-1')

    expect(result.granted).toBe(true)
    expect(result.credits).toBe(WELCOME_CREDITS)
    expect(service.insertedTransactions).toHaveLength(1)
    expect(service.insertedTransactions[0]).toMatchObject({
      type: 'admin',
      amount: WELCOME_CREDITS,
      reference_id: welcomeCreditsReferenceId('user-1'),
    })
  })

  it('does not grant welcome credits twice', async () => {
    const service = createMockService({ credits: WELCOME_CREDITS, welcomeGrantExists: true })

    const result = await grantWelcomeCredits(service as never, 'user-1')

    expect(result.granted).toBe(false)
    expect(result.credits).toBe(WELCOME_CREDITS)
    expect(service.insertedTransactions).toHaveLength(0)
  })
})

describe('creditsBalanceFromLedgerAmounts', () => {
  it('sums amounts instead of trusting the newest balance_after', () => {
    const rows = [
      { amount: 10, balance_after: 10, created_at: '2026-01-01T09:00:00Z' },
      { amount: 25, balance_after: 34, created_at: '2026-01-01T10:00:00Z' },
      { amount: -1, balance_after: 9, created_at: '2026-01-01T10:00:01Z' },
    ]
    const latestByCreatedAt = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    expect(latestByCreatedAt?.balance_after).toBe(9)
    expect(creditsBalanceFromLedgerAmounts(rows.map((row) => row.amount))).toBe(34)
  })
})

describe('reconcileCreditsBalanceFromLedger', () => {
  it('repairs via the locked SUM RPC, not a JS ledger fetch and unlocked profile write', async () => {
    const rpc = vi.fn(async (name: string, args: { p_user_id: string }) => {
      expect(name).toBe('service_reconcile_credits_from_ledger')
      expect(args.p_user_id).toBe('user-1')
      return { data: 34, error: null }
    })
    const from = vi.fn(() => {
      throw new Error('reconcile must not select or update through PostgREST')
    })

    await expect(
      reconcileCreditsBalanceFromLedger({ rpc, from } as never, 'user-1')
    ).resolves.toBe(34)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(from).not.toHaveBeenCalled()
  })
})

describe('service_reconcile_credits_from_ledger.sql', () => {
  it('locks the profile and sums amount in SQL', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261229170000_credit_reconcile_from_ledger.sql'),
      'utf8'
    )
    expect(sql).toContain('FOR UPDATE')
    expect(sql).toContain('SUM(amount)')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION service_reconcile_credits_from_ledger(UUID) TO service_role')
    expect(sql).toContain('REVOKE ALL ON FUNCTION service_reconcile_credits_from_ledger(UUID) FROM PUBLIC')
    expect(sql).not.toContain('GRANT EXECUTE ON FUNCTION service_reconcile_credits_from_ledger(UUID) TO authenticated')
  })
})
