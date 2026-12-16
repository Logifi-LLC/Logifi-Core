<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { goBackInApp } from '~/utils/inAppBack'
import AppDashboardHeader from '~/components/AppDashboardHeader.vue'
import IosAppPageShell from '~/components/ios/IosAppPageShell.vue'
import SettingsEndorsementsTab from '~/components/settings/tabs/SettingsEndorsementsTab.vue'
import type { PilotAccountRole } from '~/components/settings/tabs/SettingsProfileTab.vue'
import { useAuth } from '~/composables/useAuth'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { useTheme } from '~/composables/useTheme'
import { getDisplayedPilotInitials } from '~/utils/dashboardHydration'
import { supabase } from '~/lib/supabase'
import {
  loadEndorsementsPage,
  parseEndorsementsRole,
} from '~/utils/endorsementsPageLoad'
import { writeCachedAccountRole } from '~/utils/cachedAccountRole'
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  DEVICE_GLOBAL_STORAGE_KEYS,
  getScopedItem,
} from '~/utils/userScopedStorage'

definePageMeta({ layout: 'default' })

const router = useRouter()
const { initAuth, user, isAuthenticated } = useAuth()
const { isDark } = useTheme()
const { isIos } = useCapacitorPlatform()

const role = ref<PilotAccountRole>('STUDENT')
const loading = ref(true)
const loadError = ref<string | null>(null)
const pilotInitials = ref('')
type ClockFormat = '12' | '24'
type ClockZone = 'UTC' | 'Local'
const clockFormat = ref<ClockFormat>('24')
const clockZone = ref<ClockZone>('UTC')
const now = ref(new Date())
let clockTimer: number | null = null

const displayClock = computed(() => {
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hour12: clockFormat.value === '12',
    timeZone: clockZone.value === 'UTC' ? 'UTC' : undefined,
  }
  const time = now.value.toLocaleTimeString(undefined, options)
  return clockZone.value === 'UTC' ? `${time} UTC` : time
})

const pageBg = computed(() =>
  isDark.value ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900'
)
/** Dashboard scrolled header chrome — readable over scrolling page content. */
const headerChrome = computed(() =>
  isDark.value
    ? 'border-b backdrop-blur-lg border-white/10 bg-gray-950/20'
    : 'border-b backdrop-blur-lg border-gray-200/60 bg-gray-50/20'
)
const muted = computed(() => (isDark.value ? 'text-gray-400' : 'text-gray-500'))

function loadClockPrefs() {
  if (typeof window === 'undefined') return
  const savedFmt = window.localStorage.getItem(DEVICE_GLOBAL_STORAGE_KEYS.CLOCK_FORMAT)
  const savedZone = window.localStorage.getItem(DEVICE_GLOBAL_STORAGE_KEYS.CLOCK_ZONE)
  if (savedFmt === '12' || savedFmt === '24') clockFormat.value = savedFmt
  if (savedZone === 'UTC' || savedZone === 'Local') clockZone.value = savedZone
}

function loadPilotInitials() {
  const userId = user.value?.id
  if (!userId) {
    pilotInitials.value = ''
    return
  }
  try {
    const raw = getScopedItem(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId)
    const name = raw ? String((JSON.parse(raw) as { name?: unknown }).name ?? '') : ''
    pilotInitials.value = getDisplayedPilotInitials(name, true)
  } catch {
    pilotInitials.value = ''
  }
}

function loadRoleFromLocal(): PilotAccountRole | null {
  const userId = user.value?.id
  if (!userId) return null
  try {
    const stored = getScopedItem(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId)
    if (!stored) return null
    const parsed = JSON.parse(stored) as { role?: unknown }
    return parseEndorsementsRole(parsed.role)
  } catch {
    return null
  }
}

async function readRemoteRole(userId: string): Promise<PilotAccountRole | null> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return parseEndorsementsRole(data?.role)
}

async function loadRole(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const result = await loadEndorsementsPage({
      initAuth,
      getUserId: () => user.value?.id ?? null,
      readLocalRole: loadRoleFromLocal,
      readRemoteRole,
      onRoleRefreshed: (nextRole) => {
        role.value = nextRole
        const uid = user.value?.id
        if (uid) writeCachedAccountRole(uid, nextRole)
      },
    })
    role.value = result.role
    loadError.value = result.error
    const userId = user.value?.id
    if (userId && result.authenticated && !result.error) {
      writeCachedAccountRole(userId, result.role)
    }
  } finally {
    loading.value = false
  }
}

function goBack() {
  goBackInApp(router, '/dashboard')
}

function goToDashboard() {
  void router.push('/dashboard')
}

onMounted(() => {
  loadClockPrefs()
  clockTimer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
  void loadRole().then(() => loadPilotInitials())
})

onUnmounted(() => {
  if (clockTimer != null) window.clearInterval(clockTimer)
})
</script>

<template>
  <IosAppPageShell v-if="isIos" title="Endorsements">
    <p v-if="loading" class="pt-4 text-sm" :class="muted">Loading…</p>
    <p v-else-if="!isAuthenticated" class="pt-4 text-sm" :class="muted">
      Sign in from the logbook to manage endorsements.
    </p>
    <div v-else class="space-y-2 pt-4">
      <p v-if="loadError" class="text-sm" :class="isDark ? 'text-red-400' : 'text-red-700'">
        {{ loadError }}
      </p>
      <button
        v-if="loadError"
        type="button"
        class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold"
        :class="isDark ? 'text-gray-100' : 'text-gray-900'"
        @click="loadRole"
      >
        Retry
      </button>
      <SettingsEndorsementsTab
        :is-dark-mode="isDark"
        :role="role"
        :is-active="true"
      />
    </div>
  </IosAppPageShell>

  <div v-else class="min-h-[100dvh] font-quicksand" :class="pageBg">
    <header class="sticky top-0 z-50 pt-[env(safe-area-inset-top)]" :class="headerChrome">
      <AppDashboardHeader
        :is-dark-mode="isDark"
        :is-ios="isIos"
        :display-clock="displayClock"
        :pilot-initials="pilotInitials"
        active-nav="endorsements"
        feedback-from="endorsements"
        @open-catalog="goToDashboard"
        @open-pending-signatures="goToDashboard"
        @open-settings="goToDashboard"
      />
      <div class="relative flex items-center px-6 sm:px-8">
        <button
          type="button"
          class="relative z-10 inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold"
          :class="isDark ? 'text-gray-200 hover:bg-gray-800' : 'text-gray-800 hover:bg-gray-200'"
          @click="goBack"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          Back
        </button>
        <h1
          data-testid="endorsements-title"
          class="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-base font-semibold"
        >
          Endorsements
        </h1>
      </div>
    </header>

    <main
      data-testid="endorsements-content"
      class="mx-auto w-full max-w-3xl px-4 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <p v-if="loading" class="text-sm" :class="muted">Loading…</p>
      <p v-else-if="!isAuthenticated" class="text-sm" :class="muted">
        Sign in from the logbook to manage endorsements.
      </p>
      <div v-else class="space-y-2">
        <p v-if="loadError" class="text-sm" :class="isDark ? 'text-red-400' : 'text-red-700'">
          {{ loadError }}
        </p>
        <button
          v-if="loadError"
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold"
          :class="isDark ? 'text-gray-100' : 'text-gray-900'"
          @click="loadRole"
        >
          Retry
        </button>
        <SettingsEndorsementsTab
          :is-dark-mode="isDark"
          :role="role"
          :is-active="true"
        />
      </div>
    </main>
  </div>
</template>
