import { isCapacitorNative } from '~/composables/useCapacitorPlatform'

/** Plat shows a price without in-app purchase, so the native app opens Digifi instead. */
export default defineNuxtRouteMiddleware(() => {
  if (isCapacitorNative()) return navigateTo('/digifi', { replace: true })
})
