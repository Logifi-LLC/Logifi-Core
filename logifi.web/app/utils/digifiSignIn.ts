import type { User } from '@supabase/supabase-js'
import { clearDigifiEntry, readDigifiEntry } from './digifiEntry'
import { resolveDigifiAppRoute } from './digifiMobileReview'
import { isIosApp } from './platform'
import {
  isFirstProductSignIn,
  recordProductSignup,
  signedUpFromProduct,
} from './productSignIn'

/** Email signups carry this in auth metadata, so it survives confirming on another device. */
export function signedUpFromDigifi(user: Pick<User, 'user_metadata'> | null | undefined): boolean {
  return signedUpFromProduct(user, 'digifi')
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
  if (digifiSignup || (returnPath && isFirstProductSignIn(user))) {
    await recordProductSignup(user.id, 'digifi')
  }

  if (returnPath) return returnPath
  return options.confirmedSignup && digifiSignup ? resolveDigifiAppRoute({ isIos: isIosApp() }) : null
}
