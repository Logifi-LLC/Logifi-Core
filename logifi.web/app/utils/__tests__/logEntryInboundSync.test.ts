import { describe, expect, it, vi, beforeEach } from 'vitest'

function makeQueryChain() {
  const chain: Record<string, unknown> = {}
  chain.select = vi.fn(() => chain)
  chain.eq = vi.fn(() => chain)
  chain.gt = vi.fn(() => chain)
  chain.order = vi.fn(() => chain)
  chain.range = vi.fn(async () => ({ data: [], error: null }))
  chain.upsert = vi.fn(async () => ({ error: null }))
  chain.limit = vi.fn(() => chain)
  chain.maybeSingle = vi.fn(async () => ({ data: null, error: null }))
  return chain
}

const logEntriesChain = makeQueryChain()
const deletionsChain = makeQueryChain()
const tombstoneChain = makeQueryChain()

const from = vi.fn((table: string) => {
  if (table === 'log_entries') return logEntriesChain
  if (table === 'log_entry_deletions') return tombstoneChain
  return deletionsChain
})

vi.mock('~/lib/supabase', () => ({
  supabase: { from },
}))

describe('fetchDeltaLogEntries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('orders by updated_at then id for stable pagination', async () => {
    const { fetchDeltaLogEntries } = await import('../logEntryInboundSync')
    await fetchDeltaLogEntries('user-1', '2026-01-01T00:00:00.000Z', (row) => row as never)

    expect(from).toHaveBeenCalledWith('log_entries')
    expect(logEntriesChain.order).toHaveBeenCalledWith('updated_at', { ascending: true })
    expect(logEntriesChain.order).toHaveBeenCalledWith('id', { ascending: true })
  })
})

describe('insertLogEntryTombstone', () => {
  it('lets the server stamp deleted_at instead of the device clock', async () => {
    const { insertLogEntryTombstone } = await import('../logEntryInboundSync')

    await insertLogEntryTombstone('user-1', '00000000-0000-4000-8000-000000000001')

    expect(from).toHaveBeenCalledWith('log_entry_deletions')
    expect(tombstoneChain.upsert).toHaveBeenCalledWith(
      { user_id: 'user-1', entry_id: '00000000-0000-4000-8000-000000000001' },
      { onConflict: 'user_id,entry_id' }
    )
  })
})