import { watch } from 'vue'
import * as Sentry from '@sentry/nuxt'
import { useAuth } from '~/composables/useAuth'
import { sentryUserFromId } from '../../shared/sentryScrub'

/** Supabase user id only. Email and other profile fields are never attached. */
export default defineNuxtPlugin({
  name: 'sentry-user',
  dependsOn: ['sentry-client-config'],
  setup() {
    const dsn = useRuntimeConfig().public.sentryDsn
    if (typeof dsn !== 'string' || !dsn.trim()) return

    const { user } = useAuth()
    watch(
      user,
      (next) => {
        Sentry.setUser(sentryUserFromId(next?.id) ?? { ip_address: null })
      },
      { immediate: true },
    )
  },
})
