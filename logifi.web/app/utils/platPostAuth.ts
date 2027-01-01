import { apiFetch } from './apiFetch'

/** Prefer Plat Portal when the account has an active Plat job, even without local entry markers. */
export async function platPortalPathIfJob(
  accessToken: string | undefined
): Promise<string | null> {
  if (!accessToken) return null
  try {
    const me = await apiFetch<{ hasPlatPortal?: boolean }>('/api/plat/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (me.hasPlatPortal) return '/plat-portal'
  } catch {
    // ignore
  }
  return null
}