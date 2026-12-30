import { describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import { createFcvState, verifyFcvState } from '../fcvState'

const SECRET = 'test-secret'
const USER_ID = 'user-123'

describe('createFcvState / verifyFcvState', () => {
  it('round-trips the user id with native=false by default', () => {
    const state = createFcvState(USER_ID, SECRET, { now: 1_700_000_000, nonce: 'b'.repeat(32) })
    expect(verifyFcvState(state, SECRET, { now: 1_700_000_000 })).toEqual({
      userId: USER_ID,
      native: false,
      nonce: 'b'.repeat(32),
      exp: 1_700_000_000 + 15 * 60,
    })
  })

  it('preserves the native flag when set', () => {
    const state = createFcvState(USER_ID, SECRET, { native: true, now: 1_700_000_000, nonce: 'c'.repeat(32) })
    expect(verifyFcvState(state, SECRET, { now: 1_700_000_000 })).toMatchObject({
      userId: USER_ID,
      native: true,
      nonce: 'c'.repeat(32),
    })
  })

  it('rejects states signed with a different secret', () => {
    const state = createFcvState(USER_ID, SECRET)
    expect(verifyFcvState(state, 'other-secret')).toBeNull()
  })

  it('rejects tampered payloads', () => {
    const state = createFcvState(USER_ID, SECRET)
    const [, sig] = state.split('.')
    const forgedPayload = Buffer.from(JSON.stringify({ u: 'attacker', n: 1 })).toString('base64url')
    expect(verifyFcvState(`${forgedPayload}.${sig}`, SECRET)).toBeNull()
  })

  it('rejects expired states', () => {
    const payload = Buffer.from(
      JSON.stringify({ u: USER_ID, n: 0, nonce: 'a'.repeat(32), exp: 1_700_000_000 }),
      'utf8'
    ).toString('base64url')
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url')
    expect(verifyFcvState(`${payload}.${sig}`, SECRET, { now: 1_700_000_000 + 1 })).toBeNull()
  })

  it('rejects states missing a nonce', () => {
    const payload = Buffer.from(
      JSON.stringify({ u: USER_ID, n: 0, exp: 1_800_000_000 }),
      'utf8'
    ).toString('base64url')
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url')
    expect(verifyFcvState(`${payload}.${sig}`, SECRET, { now: 1_700_000_000 })).toBeNull()
  })

  it('rejects legacy raw user-id states without a nonce', () => {
    const payload = Buffer.from(USER_ID, 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url')
    const legacyState = `${payload}.${sig}`
    expect(verifyFcvState(legacyState, SECRET)).toBeNull()
  })

  it('returns null for malformed input', () => {
    expect(verifyFcvState('', SECRET)).toBeNull()
    expect(verifyFcvState('nodot', SECRET)).toBeNull()
    expect(verifyFcvState(createFcvState(USER_ID, SECRET), '')).toBeNull()
  })
})
