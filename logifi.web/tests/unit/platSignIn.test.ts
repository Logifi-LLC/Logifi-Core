import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'
import { supabase } from '~/lib/supabase'
import { readPlatEntry, rememberPlatEntry } from '~/utils/platEntry'
import { completePlatSignIn } from '~/utils/platSignIn'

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

describe('completePlatSignIn', () => {
  it('records plat for a new account and returns to Plat Portal', async () => {
    rememberPlatEntry('/plat-portal')

    expect(await completePlatSignIn(newPilot())).toBe('/plat-portal')
    expect(update).toHaveBeenCalledWith({ signup_source: 'plat' })
    expect(readPlatEntry()).toBeNull()
  })

  it('returns null for a routine Logifi sign-in', async () => {
    expect(await completePlatSignIn(pilot())).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('lands on Plat Portal after email confirm when metadata is plat', async () => {
    const user = pilot({ user_metadata: { signup_source: 'plat' } })
    expect(await completePlatSignIn(user, { confirmedSignup: true })).toBe('/plat-portal')
  })
})