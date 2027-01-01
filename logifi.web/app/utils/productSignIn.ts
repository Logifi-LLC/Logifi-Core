import type { User } from '@supabase/supabase-js'
import { supabase } from '~/lib/supabase'
import { withTimeout } from './promiseTimeout'

export type ProductSignupSource = 'digifi' | 'plat'

const NEW_ACCOUNT_WINDOW_MS = 2 * 60 * 1000
const RECORD_TIMEOUT_MS = 4000

export function signedUpFromProduct(
  user: Pick<User, 'user_metadata'> | null | undefined,
  source: ProductSignupSource
): boolean {
  return user?.user_metadata?.signup_source === source
}

/** Google and Apple create the account and sign in together. Both times come from the server. */
export function isFirstProductSignIn(user: Pick<User, 'created_at' | 'last_sign_in_at'>): boolean {
  const created = Date.parse(user.created_at ?? '')
  const signedIn = Date.parse(user.last_sign_in_at ?? '')
  return Math.abs(signedIn - created) <= NEW_ACCOUNT_WINDOW_MS
}

/** Sets `signup_source` once. A failure never blocks sign-in. */
export async function recordProductSignup(
  userId: string,
  source: ProductSignupSource
): Promise<void> {
  try {
    const update = supabase
      .from('user_profiles')
      .update({ signup_source: source })
      .eq('id', userId)
      .is('signup_source', null)
    const { error } = await withTimeout(
      Promise.resolve(update),
      RECORD_TIMEOUT_MS,
      `${source} signup source`
    )
    if (error) throw error
  } catch (error) {
    console.warn(`[${source}] could not record signup source:`, error)
  }
}