import { describe, expect, it } from 'vitest'
import {
  beginCoalescedFetch,
  entryIdsNeedingSignatureFetch,
  mergeFetchedSignatures,
  rememberSignatureChecks,
  shouldThrottleRefresh,
  type CachedFlightSignature,
} from '../flightSignatureRefresh'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'

function row(id: string): CachedFlightSignature {
  return {
    log_entry_id: id,
    signer_id: null,
    signed_at: '2026-06-01T00:00:00.000Z',
    drawn_signature_url: null,
    guest_name: null,
    guest_certificate_number: null,
    sign_method: 'roster_pin',
    signer_name: 'Ada Pilot',
    signer_certificate_number: 'CFI-1',
    signer_certificate_expiration: '2027-01-01',
  }
}

describe('entryIdsNeedingSignatureFetch', () => {
  it('fetches unchecked ids and ids whose updatedAt changed, and skips a confirmed revision', () => {
    const checked = new Map<string, string | null>([
      [A, '2026-01-01T00:00:00.000Z'],
      [B, '2026-02-01T00:00:00.000Z'],
    ])
    const need = entryIdsNeedingSignatureFetch(
      [A, B, C, A, 'not-a-uuid'],
      checked,
      {
        [A]: '2026-01-01T00:00:00.000Z',
        [B]: '2026-03-01T00:00:00.000Z',
        [C]: '2026-04-01T00:00:00.000Z',
      }
    )
    expect(need).toEqual([B, C])
  })

  it('rechecks every id when the caller does not pass revisions (sign, guest sign, open entry)', () => {
    const checked = new Map<string, string | null>([[A, '2026-01-01T00:00:00.000Z']])
    expect(entryIdsNeedingSignatureFetch([A], checked, null)).toEqual([A])
  })

  it('remembers the revision after a successful check and then skips it', () => {
    const checked = new Map<string, string | null>()
    const updatedAtById = { [A]: '2026-01-01T00:00:00.000Z' }
    const first = entryIdsNeedingSignatureFetch([A], checked, updatedAtById)
    rememberSignatureChecks(checked, first, updatedAtById)
    expect(entryIdsNeedingSignatureFetch([A], checked, updatedAtById)).toEqual([])
  })
})

describe('mergeFetchedSignatures', () => {
  it('clears a rechecked id that came back unsigned and keeps ids that were not rechecked', () => {
    const merged = mergeFetchedSignatures(
      { [A]: row(A), [B]: row(B) },
      [row(A)],
      [A, B]
    )
    expect(Object.keys(merged)).toEqual([A])
  })
})

describe('beginCoalescedFetch', () => {
  it('shares one in-flight request across concurrent callers', async () => {
    const slot: { current: Promise<number> | null } = { current: null }
    let calls = 0
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const start = () => {
      calls += 1
      return gate.then(() => calls)
    }

    const first = beginCoalescedFetch(slot, start, 'share')
    const second = beginCoalescedFetch(slot, start, 'share')
    expect(calls).toBe(1)
    release()
    await expect(first).resolves.toBe(1)
    await expect(second).resolves.toBe(1)
    expect(calls).toBe(1)
  })

  it('runs a forced fetch after the in-flight one finishes', async () => {
    const slot: { current: Promise<string> | null } = { current: null }
    const calls: string[] = []
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    const shared = beginCoalescedFetch(slot, () => {
      calls.push('share')
      return gate.then(() => 'share')
    }, 'share')
    const forced = beginCoalescedFetch(slot, () => {
      calls.push('force')
      return Promise.resolve('force')
    }, 'after')

    expect(calls).toEqual(['share'])
    release()
    await expect(shared).resolves.toBe('share')
    await expect(forced).resolves.toBe('force')
    expect(calls).toEqual(['share', 'force'])
  })
})

describe('shouldThrottleRefresh', () => {
  it('throttles a repeat pass and lets a forced refresh through', () => {
    const last = 1_000
    expect(shouldThrottleRefresh(last, last + 1_000, 5_000, false)).toBe(true)
    expect(shouldThrottleRefresh(last, last + 5_000, 5_000, false)).toBe(false)
    expect(shouldThrottleRefresh(last, last + 1_000, 5_000, true)).toBe(false)
    expect(shouldThrottleRefresh(null, last, 5_000, false)).toBe(false)
  })
})
