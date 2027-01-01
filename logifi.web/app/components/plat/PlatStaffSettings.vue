<template>
  <SettingsStackShell
    :open="open"
    :stack="stack"
    :is-dark-mode="isDarkMode"
    @close="onClose"
    @pop="pop"
  >
    <SettingsRootView
      v-if="currentFrame === 'root' || currentFrame === 'logifi-logbook'"
      :is-dark-mode="isDarkMode"
      :surface="currentFrame === 'logifi-logbook' ? 'logifi' : 'auto'"
      :profile-preview="profilePreview"
      @navigate="onNavigate"
      @close="onClose"
      @logout="logout"
    />
    <SettingsPlatAdminView
      v-else-if="currentFrame === 'plat-admin'"
      :is-dark-mode="isDarkMode"
      @close="onClose"
    />
    <SettingsPlatNotificationsView
      v-else-if="currentFrame === 'plat-notifications'"
      :is-dark-mode="isDarkMode"
      :user-email="user?.email"
      @push-change-email="push('account-email')"
    />
    <SettingsProfileTab
      v-else-if="currentFrame === 'plat-profile'"
      :profile="profile"
      v-model:sub-tab="profileSubTab"
      v-model:show8710="show8710"
      :is-dark-mode="isDarkMode"
      :initials="initials"
      :stat-cards="emptyStatCards"
      :stats="emptyStats"
      :currency-summary="emptyCurrency"
      :recent-flights="emptyFlights"
      :format-date="formatPlatProfileDate"
      plat-surface
    />
    <SettingsChangeEmailView
      v-else-if="currentFrame === 'account-email'"
      v-model:account-email="accountEmail"
      v-model:current-password="currentPassword"
      v-model:reauth-nonce="reauthNonce"
      :is-dark-mode="isDarkMode"
      :is-updating="isUpdatingEmail"
      :require-current-password="requireCurrentPassword"
      :is-apple-relay-email="isAppleRelayEmail"
      :needs-nonce="needsNonce"
      :success="emailSuccessMessage"
      :error="emailErrorMessage"
      @submit="handleUpdateEmail"
    />
  </SettingsStackShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import SettingsChangeEmailView from '~/components/settings/SettingsChangeEmailView.vue'
import SettingsPlatAdminView from '~/components/settings/SettingsPlatAdminView.vue'
import SettingsPlatNotificationsView from '~/components/settings/SettingsPlatNotificationsView.vue'
import SettingsProfileTab from '~/components/settings/tabs/SettingsProfileTab.vue'
import SettingsRootView from '~/components/settings/SettingsRootView.vue'
import SettingsStackShell from '~/components/settings/SettingsStackShell.vue'
import type { SettingsRootNavigateTarget, SettingsStackFrame } from '~/components/settings/settingsNav'
import { useAccountCredentials } from '~/composables/useAccountCredentials'
import { useAuth } from '~/composables/useAuth'
import { useSettingsPilotProfileForm } from '~/composables/useSettingsPilotProfileForm'
import { getPilotInitialsFromName } from '~/utils/pilotProfile'

const props = defineProps<{
  open: boolean
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const { user, signOut } = useAuth()
const { profile, profileSubTab, show8710, initials } = useSettingsPilotProfileForm()
const {
  accountEmail,
  currentPassword,
  reauthNonce,
  needsNonce,
  isUpdatingEmail,
  emailErrorMessage,
  emailSuccessMessage,
  requireCurrentPassword,
  isAppleRelayEmail,
  handleUpdateEmail,
} = useAccountCredentials()

const stack = ref<SettingsStackFrame[]>(['root'])
const currentFrame = computed(() => stack.value[stack.value.length - 1] ?? 'root')

const emptyStatCards: { key: string; label: string; value: string; helper?: string }[] = []
const emptyStats = { favoriteAircraft: '', favoriteRoute: '' }
const emptyCurrency: { label: string; current: boolean; detail: string }[] = []
const emptyFlights: { id: string; date: string; route: string; aircraft: string; hours: string }[] = []

const profilePreview = computed(() => {
  const name = profile.name.trim()
  if (!name) return null
  return {
    name,
    callsign: profile.callsign,
    initials: getPilotInitialsFromName(name),
  }
})

function formatPlatProfileDate(date: string): string {
  return date
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) stack.value = ['root']
  }
)

function push(frame: SettingsStackFrame) {
  stack.value = [...stack.value, frame]
}

function pop() {
  if (stack.value.length > 1) {
    stack.value = stack.value.slice(0, -1)
  }
}

const IN_SHELL_TARGETS = new Set<SettingsRootNavigateTarget>([
  'plat-admin',
  'logifi-logbook',
  'plat-notifications',
  'plat-profile',
])

function onNavigate(target: SettingsRootNavigateTarget) {
  if (IN_SHELL_TARGETS.has(target)) {
    push(target)
    return
  }
  void goToDashboard()
}

function onClose() {
  stack.value = ['root']
  emit('close')
}

async function goToDashboard() {
  onClose()
  await navigateTo('/dashboard')
}

async function logout() {
  onClose()
  await signOut()
  await navigateTo('/dashboard')
}
</script>