import { beforeEach, describe, expect, it } from 'vitest'
import {
  addPersistedSignedEntryId,
  readSignedEntryIds,
  writeSignedEntryIds,
} from '../signedEntryIdsStorage'

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENTRY_A = '11111111-1111-4111-8111-111111111111'
const ENTRY_B = '22222222-2222-4222-8222-222222222222'

describe('signedEntryIdsStorage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('scopes signed-entry ids per user', () => {
    writeSignedEntryIds(USER_A, [ENTRY_A])
    addPersistedSignedEntryId(USER_A, ENTRY_B)
    expect(readSignedEntryIds(USER_A)).toEqual(new Set([ENTRY_A, ENTRY_B]))
    expect(readSignedEntryIds('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb').size).toBe(0)
  })
})