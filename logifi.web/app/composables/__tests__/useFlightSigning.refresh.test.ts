import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFlightSigningSessionCache, useFlightSigning } from '../useFlightSigning'
import { FLIGHT_SIGNATURE_OWNER_SELECT } from '~/utils/flightSignatureRefresh'

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENTRY_A = '11111111-1111-4111-8111-111111111111'
const ENTRY_B = '22222222-2222-4222-8222-222222222222'

const user = ref<{ id: string } | null>({ id: USER_ID })
const signatureSelects: string[] = []
let releaseQuery: () => void = () => {}
let queryGate = Promise.resolve()
let holdQueries = false

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    user,
    getAccessToken: () => 'test-token',
  }),
}))

vi.mock('~/lib/supabase', () => ({
  supabase: {
    from: () => {
      const state = { select: '' }
      const finish = () => {
        signatureSelects.push(state.select)
        const result = { data: [] as unknown[], error: null }
        if (!holdQueries) return Promise.resolve(result)
        return queryGate.then(() => result)
      }
      const api: Record<string, unknown> = {}
      api.select = (cols: string) => {
        state.select = cols
        return api
      }
      api.eq = () => api
      api.in = () => api
      api.order = () => api
      api.limit = () => api
      api.gte = () => api
      api.maybeSingle = () => finish()
      api.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        finish().then(resolve, reject)
      return api
    },
    rpc: async () => ({ data: [], error: null }),
  },
  isSupabaseAvailable: () => true,
}))

describe('useFlightSigning signature refresh', () => {
  beforeEach(() => {
    clearFlightSigningSessionCache()
    signatureSelects.length = 0
    holdQueries = false
    queryGate = Promise.resolve()
    user.value = { id: USER_ID }
  })

  it('loads the owner signature list once, then skips ids that have not changed', async () => {
    const { fetchSignaturesForEntries, isEntrySigned } = useFlightSigning()
    const updatedAtById = {
      [ENTRY_A]: '2026-01-01T00:00:00.000Z',
      [ENTRY_B]: '2026-01-02T00:00:00.000Z',
    }

    const first = await fetchSignaturesForEntries([ENTRY_A, ENTRY_B], { updatedAtById })
    const second = await fetchSignaturesForEntries([ENTRY_A, ENTRY_B], { updatedAtById })

    expect(first.success).toBe(true)
    expect(second.success).toBe(true)
    expect(signatureSelects).toEqual([FLIGHT_SIGNATURE_OWNER_SELECT])
    expect(signatureSelects[0]).not.toContain('*')
    expect(isEntrySigned(ENTRY_A)).toBe(false)
  })

  it('dedupes concurrent incremental refreshes onto one query', async () => {
    holdQueries = true
    queryGate = new Promise<void>((resolve) => {
      releaseQuery = resolve
    })
    const { fetchSignaturesForEntries } = useFlightSigning()
    const updatedAtById = {
      [ENTRY_A]: '2026-01-01T00:00:00.000Z',
      [ENTRY_B]: '2026-01-02T00:00:00.000Z',
    }

    const first = fetchSignaturesForEntries([ENTRY_A, ENTRY_B], { updatedAtById })
    const second = fetchSignaturesForEntries([ENTRY_A, ENTRY_B], { updatedAtById })
    await Promise.resolve()
    expect(signatureSelects).toHaveLength(1)
    releaseQuery()
    const [a, b] = await Promise.all([first, second])
    expect(a.success).toBe(true)
    expect(b.success).toBe(true)
    expect(signatureSelects).toHaveLength(1)
  })

  it('throttles the instructor pending list and still fetches when forced', async () => {
    const { fetchPendingSignaturesForInstructor } = useFlightSigning()
    const rpcCounts = { n: 0 }
    const supabase = await import('~/lib/supabase')
    const original = supabase.supabase.rpc
    supabase.supabase.rpc = (async () => {
      rpcCounts.n += 1
      return { data: [], error: null }
    }) as typeof original

    try {
      await fetchPendingSignaturesForInstructor()
      await fetchPendingSignaturesForInstructor()
      await fetchPendingSignaturesForInstructor({ force: true })
      expect(rpcCounts.n).toBe(2)
    } finally {
      supabase.supabase.rpc = original
    }
  })
})
