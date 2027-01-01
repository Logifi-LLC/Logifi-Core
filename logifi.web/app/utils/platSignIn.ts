import type { User } from '@supabase/supabase-js'
import { clearPlatEntry, PLAT_PORTAL_PATH, readPlatEntry } from './platEntry'
import {
  isFirstProductSignIn,
  recordProductSignup,
  signedUpFromProduct,
} from './productSignIn'

export function signedUpFromPlat(user: Pick<User, 'user_metadata'> | null | undefined): boolean {
  return signedUpFromProduct(user, 'plat')
}

/**
 * Run once a session exists. Returns the Plat page to open, or null when the
 * sign-in did not start on Plat and the usual Logifi destination applies.
 */
export async function completePlatSignIn(
  user: User,
  options: { confirmedSignup?: boolean } = {}
): Promise<string | null> {
  const returnPath = readPlatEntry()
  clearPlatEntry()

  const platSignup = signedUpFromPlat(user)
  if (platSignup || (returnPath && isFirstProductSignIn(user))) {
    await recordProductSignup(user.id, 'plat')
  }

  if (returnPath) return returnPath
  return options.confirmedSignup && platSignup ? PLAT_PORTAL_PATH : null
}