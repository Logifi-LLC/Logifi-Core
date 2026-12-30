import { digifiLoginPath, isDigifiAppPath } from '~/utils/digifiEntry'

/** Signed-out visitors to a Digifi page get the Digifi sign-in, then come back to the page. */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  if (!isDigifiAppPath(to.path, to.query)) return

  const { initAuth, isAuthenticated } = useAuth()
  await initAuth()
  if (isAuthenticated.value) return
  return navigateTo(digifiLoginPath(to.fullPath), { replace: true })
})
