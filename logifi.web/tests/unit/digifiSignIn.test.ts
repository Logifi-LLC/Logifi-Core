import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'
import { supabase } from '~/lib/supabase'
import { readDigifiEntry, rememberDigifiEntry } from '~/utils/digifiEntry'
import { completeDigifiSignIn } from '~/utils/digifiSignIn'

const update = vi.fn()
const filters = vi.fn()
let writeResult: { error: { message: string } | null } = { error: null }

function pilot(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-06-01T00:00:00Z',
    user_metadata: {},
    app_metadata: {},
    aud: 'authenticated',
    ...overrides,
  }
}

const newPilot = () => pilot({ last_sign_in_at: '2026-01-01T00:00:03Z' })

beforeEach(() => {
  localStorage.clear()
  update.mockReset()
  filters.mockReset()
  writeResult = { error: null }
  vi.mocked(supabase.from).mockImplementation((() => {
    const query = {
      update: (values: unknown) => (update(values), query),
      eq: (...args: unknown[]) => (filters('eq', ...args), query),
      is: async (...args: unknown[]) => (filters('is', ...args), writeResult),
    }
    return query
  }) as never)
})

describe('completeDigifiSignIn', () => {
  it('records digifi for a new Google or Apple account and returns to Digifi', async () => {
    rememberDigifiEntry('/logbook-builder?digifi=open')

    expect(await completeDigifiSignIn(newPilot())).toBe('/logbook-builder?digifi=open')
    expect(update).toHaveBeenCalledWith({ signup_source: 'digifi' })
    expect(filters.mock.calls).toEqual([
      ['eq', 'id', 'user-1'],
      ['is', 'signup_source', null],
    ])
    expect(readDigifiEntry()).toBeNull()
  })

  it('leaves an existing Logifi pilot null and still returns to Digifi', async () => {
    rememberDigifiEntry('/digifi-scan')
    expect(await completeDigifiSignIn(pilot())).toBe('/digifi-scan')
    expect(update).not.toHaveBeenCalled()
  })

  it('does nothing for a new account that started on Logifi', async () => {
    expect(await completeDigifiSignIn(newPilot(), { confirmedSignup: true })).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('returns to Digifi when the email is confirmed on another device', async () => {
    const user = pilot({ user_metadata: { signup_source: 'digifi' } })
    expect(await completeDigifiSignIn(user, { confirmedSignup: true })).toBe(
      '/logbook-builder?digifi=open'
    )
    expect(update).toHaveBeenCalledWith({ signup_source: 'digifi' })
  })

  it('sends a Digifi-source pilot who signs in from Logifi to Logifi', async () => {
    const user = pilot({ user_metadata: { signup_source: 'digifi' } })
    expect(await completeDigifiSignIn(user)).toBeNull()
  })

  it('still signs in when the column is missing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeResult = { error: { message: 'column does not exist' } }
    rememberDigifiEntry('/digifi-scan')
    expect(await completeDigifiSignIn(newPilot())).toBe('/digifi-scan')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
