import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearFlightSigningSessionCache,
  hydratePersistedSignedEntryIds,
  useFlightSigning,
} from '../useFlightSigning'
import { writeSignedEntryIds } from '~/utils/signedEntryIdsStorage'

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENTRY_ID = '11111111-1111-4111-8111-111111111111'

describe('useFlightSigning session cache', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('hydrates persisted signed-entry ids after a cold start', () => {
    writeSignedEntryIds(USER_ID, [ENTRY_ID])
    clearFlightSigningSessionCache()
    const signing = useFlightSigning()
    hydratePersistedSignedEntryIds(USER_ID)
    expect(signing.isEntrySigned(ENTRY_ID)).toBe(true)
  })

  it('clearFlightSigningSessionCache empties module-level signature maps', () => {
    const signing = useFlightSigning()
    signaturesByEntryIdSetFixture(signing)
    clearFlightSigningSessionCache()
    expect(signing.signaturesByEntryId.value).toEqual({})
    expect(signing.pendingSignatures.value).toEqual([])
  })
})

function signaturesByEntryIdSetFixture(
  signing: ReturnType<typeof useFlightSigning>
): void {
  signing.signaturesByEntryId.value = {
    '11111111-1111-1111-1111-111111111111': {
      id: '11111111-1111-1111-1111-111111111111',
      log_entry_id: '22222222-2222-2222-2222-222222222222',
    } as never,
  }
  signing.pendingSignatures.value = [
    { log_entry_id: '22222222-2222-2222-2222-222222222222' } as never,
  ]
}