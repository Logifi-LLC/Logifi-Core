import { rememberPlatEntry, PLAT_PORTAL_PATH } from './platEntry'

/** Persist product entry from email/OAuth callback query (?product=plat). */
export function rememberProductFromAuthCallback(search: string): void {
  if (typeof window === 'undefined') return
  const product = new URLSearchParams(search).get('product')
  if (product === 'plat') rememberPlatEntry(PLAT_PORTAL_PATH)
}