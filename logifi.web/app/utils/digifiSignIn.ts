import type { User } from '@supabase/supabase-js'
import { supabase } from '~/lib/supabase'
import { clearDigifiEntry, readDigifiEntry } from './digifiEntry'
import { resolveDigifiAppRoute } from './digifiMobileReview'
import { isIosApp } from './platform'
import { withTimeout } from './promiseTimeout'

const NEW_ACCOUNT_WINDOW_MS = 2 * 60 * 1000
const RECORD_TIMEOUT_MS = 4000

/** Email signups carry this in auth metadata, so it survives confirming on another device. */
export function signedUpFromDigifi(user: Pick<User, 'user_metadata'> | null | undefined): boolean {
  return user?.user_metadata?.signup_source === 'digifi'
}

/** Google and Apple create the account and sign in together. Both times come from the server. */
function isFirstSignIn(user: Pick<User, 'created_at' | 'last_sign_in_at'>): boolean {
  const created = Date.parse(user.created_at ?? '')
  const signedIn = Date.parse(user.last_sign_in_at ?? '')
  return Math.abs(signedIn - created) <= NEW_ACCOUNT_WINDOW_MS
}

/** Sets `signup_source` once. A failure never blocks sign-in. */
async function recordDigifiSignup(userId: string): Promise<void> {
  try {
    const update = supabase
      .from('user_profiles')
      .update({ signup_source: 'digifi' })
      .eq('id', userId)
      .is('signup_source', null)
    const { error } = await withTimeout(
      Promise.resolve(update),
      RECORD_TIMEOUT_MS,
      'Digifi signup source'
    )
    if (error) throw error
  } catch (error) {
    console.warn('[digifi] could not record signup source:', error)
  }
}

/**
 * Run once a session exists. Returns the Digifi page to open, or null when the
 * sign-in did not start on Digifi and the usual Logifi destination applies.
 */
export async function completeDigifiSignIn(
  user: User,
  options: { confirmedSignup?: boolean } = {}
): Promise<string | null> {
  const returnPath = readDigifiEntry()
  clearDigifiEntry()

  const digifiSignup = signedUpFromDigifi(user)
  if (digifiSignup || (returnPath && isFirstSignIn(user))) {
    await recordDigifiSignup(user.id)
  }

  if (returnPath) return returnPath
  return options.confirmedSignup && digifiSignup ? resolveDigifiAppRoute({ isIos: isIosApp() }) : null
}
