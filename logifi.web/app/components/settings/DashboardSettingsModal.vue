<template>
  <SettingsStackShell
    :open="open"
    :stack="stack"
    :is-dark-mode="isDarkMode"
    @close="$emit('close')"
    @pop="$emit('pop')"
  >
    <SettingsRootView
      v-if="currentFrame === 'root' || currentFrame === 'logifi-logbook'"
      :is-dark-mode="isDarkMode"
      :profile-preview="profilePreview"
      :sync-status-text="syncStatusText"
      :updates-badge="updatesBadge"
      :surface="currentFrame === 'logifi-logbook' ? 'logifi' : 'auto'"
      @navigate="$emit('push', $event)"
      @close="$emit('close')"
      @logout="$emit('logout')"
    />

    <SettingsPlatAdminView
      v-else-if="currentFrame === 'plat-admin'"
      :is-dark-mode="isDarkMode"
      @close="$emit('close')"
    />

    <SettingsPlatNotificationsView
      v-else-if="currentFrame === 'plat-notifications'"
      :is-dark-mode="isDarkMode"
      :user-email="userEmail"
      @push-change-email="$emit('push', 'account-email')"
    />

    <SettingsProfileTab
      v-else-if="currentFrame === 'plat-profile'"
      :profile="profile"
      v-model:sub-tab="profileSubTabModel"
      v-model:show8710="show8710Model"
      :is-dark-mode="isDarkMode"
      :initials="initials"
      :stat-cards="statCards"
      :stats="profileStats"
      :currency-summary="currencySummary"
      :recent-flights="recentFlights"
      :format-date="formatDate"
      plat-surface
    />

    <SettingsProfileTab
      v-else-if="currentFrame === 'profile'"
      :profile="profile"
      v-model:sub-tab="profileSubTabModel"
      v-model:show8710="show8710Model"
      :is-dark-mode="isDarkMode"
      :initials="initials"
      :stat-cards="statCards"
      :stats="profileStats"
      :currency-summary="currencySummary"
      :recent-flights="recentFlights"
      :format-date="formatDate"
      @open-currency="$emit('open-currency')"
    />

    <SettingsAccountTab
      v-else-if="currentFrame === 'account'"
      :is-dark-mode="isDarkMode"
      :user-email="userEmail"
      @push-email="$emit('push', 'account-email')"
      @push-password="$emit('push', 'account-password')"
      @account-deleted="$emit('account-deleted')"
    />

    <SettingsInviteTab v-else-if="currentFrame === 'invite'" :is-dark-mode="isDarkMode" />

    <SettingsRosterTab
      v-else-if="currentFrame === 'roster'"
      :is-dark-mode="isDarkMode"
      :role="profile.role"
      :is-active="open && currentFrame === 'roster'"
      :pending-sign-entry-id="pendingSignEntryId"
    />

    <SettingsEndorsementsTab
      v-else-if="currentFrame === 'endorsements'"
      :is-dark-mode="isDarkMode"
      :role="profile.role"
      :is-active="open && currentFrame === 'endorsements'"
    />

    <SettingsChangeEmailView
      v-else-if="currentFrame === 'account-email'"
      v-model:account-email="accountEmailModel"
      v-model:current-password="currentPasswordModel"
      v-model:reauth-nonce="reauthNonceModel"
      :is-dark-mode="isDarkMode"
      :is-updating="isUpdatingEmail"
      :require-current-password="requireCurrentPassword"
      :is-apple-relay-email="isAppleRelayEmail"
      :needs-nonce="needsNonce"
      :success="emailSuccess"
      :error="emailError"
      @submit="$emit('update-email')"
    />

    <SettingsChangePasswordView
      v-else-if="currentFrame === 'account-password'"
      v-model:current-password="currentPasswordModel"
      v-model:new-password="newPasswordModel"
      v-model:confirm-new-password="confirmPasswordModel"
      v-model:reauth-nonce="reauthNonceModel"
      :is-dark-mode="isDarkMode"
      :is-updating="isUpdatingPassword"
      :require-current-password="requireCurrentPassword"
      :needs-nonce="needsNonce"
      :success="passwordSuccess"
      :error="passwordError"
      @submit="$emit('update-password')"
    />

    <SettingsDigifiTab
      v-else-if="currentFrame === 'digifi'"
      :is-dark-mode="isDarkMode"
      @close="$emit('close')"
    />

    <SettingsPreferencesTab
      v-else-if="currentFrame === 'preferences'"
      :is-dark-mode="isDarkMode"
      :is-ios="isIos"
      :theme="theme"
      :clock-format="clockFormat"
      :clock-zone="clockZone"
      :entry-form-mode="entryFormMode"
      :time-display="timeDisplay"
      :available-metrics="availableMetrics"
      :selected-metrics="selectedMetrics"
      :show-currency-chips="showCurrencyChips"
      :show-atp-progress="showAtpProgress"
      :show-flight-map-dashboard="showFlightMapDashboard"
      :show-far117-lookbacks="showFar117Lookbacks"
      :logbook-layout-presets="logbookLayoutPresets"
      :active-logbook-layout-preset-id="activeLogbookLayoutPresetId"
      :logbook-layout-picker-fields="logbookLayoutPickerFields"
      :logbook-layout-detail-crowded="logbookLayoutDetailCrowded"
      @set-theme="$emit('set-theme', $event)"
      @set-clock-format="$emit('set-clock-format', $event)"
      @set-clock-zone="$emit('set-clock-zone', $event)"
      @set-entry-form-mode="$emit('set-entry-form-mode', $event)"
      @set-time-display="$emit('set-time-display', $event)"
      @toggle-metric="$emit('toggle-metric', $event)"
      @toggle-currency-chips="$emit('toggle-currency-chips')"
      @toggle-atp-progress="$emit('toggle-atp-progress')"
      @toggle-flight-map-dashboard="$emit('toggle-flight-map-dashboard')"
      @toggle-far117-lookbacks="$emit('toggle-far117-lookbacks')"
      @apply-logbook-layout-preset="$emit('apply-logbook-layout-preset', $event)"
      @toggle-logbook-layout-field="$emit('toggle-logbook-layout-field', $event)"
      @logbook-layout-drag-start="$emit('logbook-layout-drag-start', $event)"
      @logbook-layout-drop="$emit('logbook-layout-drop', $event)"
      @logbook-layout-move-up="$emit('logbook-layout-move-up', $event)"
      @logbook-layout-move-down="$emit('logbook-layout-move-down', $event)"
      @reset-logbook-layout="$emit('reset-logbook-layout')"
    />

    <SettingsUpdatesTab
      v-else-if="currentFrame === 'updates'"
      :is-dark-mode="isDarkMode"
    />

    <SettingsDataTab
      v-else-if="currentFrame === 'data'"
      :is-dark-mode="isDarkMode"
      :is-online="isOnline"
      :is-syncing="isSyncing"
      :sync-error="!!syncError"
      :sync-status-icon="syncStatusIcon"
      :sync-status-text="syncStatusText"
      :queue-length="queueLength"
      :is-drag-over="isDragOverImport"
      :entry-count="entryCount"
      :export-entries="exportEntries"
      :json-backup-busy="jsonBackupBusy"
      :full-backup-busy="fullBackupBusy"
      :full-backup-progress="fullBackupProgress"
      :full-backup-error="fullBackupError"
      :import-busy="importBusy"
      @retry-sync="$emit('retry-sync')"
      @sync-now="$emit('sync-now')"
      @import-dragover="$emit('import-dragover')"
      @import-dragenter="$emit('import-dragenter')"
      @import-dragleave="$emit('import-dragleave')"
      @import-drop="$emit('import-drop', $event)"
      @import-file="$emit('import-file', $event)"
      @import-provider-file="$emit('import-provider-file', $event)"
      @export-logbook="$emit('export-logbook')"
      @download-json-backup="$emit('download-json-backup')"
      @download-full-backup="$emit('download-full-backup')"
      @restore-backup="$emit('restore-backup')"
      @generate-8710="$emit('generate-8710')"
      @download-logbook-pdf="$emit('download-logbook-pdf')"
      @close="$emit('close')"
    />

    <SettingsConnectionsTab
      v-else-if="currentFrame === 'connections'"
      :is-dark-mode="isDarkMode"
      @import-fcv="$emit('import-fcv')"
      @flica-connection-changed="$emit('flica-connection-changed', $event)"
      @logbook-entry-applied="$emit('logbook-entry-applied', $event)"
      @close="$emit('close')"
    />

    <SettingsComplianceTab v-else-if="currentFrame === 'compliance'" :is-dark-mode="isDarkMode" />
  </SettingsStackShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import SettingsStackShell from './SettingsStackShell.vue'
import SettingsRootView from './SettingsRootView.vue'
import SettingsPlatAdminView from './SettingsPlatAdminView.vue'
import SettingsPlatNotificationsView from './SettingsPlatNotificationsView.vue'
import SettingsChangeEmailView from './SettingsChangeEmailView.vue'
import SettingsChangePasswordView from './SettingsChangePasswordView.vue'
import SettingsProfileTab, { type PilotProfileForm } from './tabs/SettingsProfileTab.vue'
import SettingsAccountTab from './tabs/SettingsAccountTab.vue'
import SettingsInviteTab from './tabs/SettingsInviteTab.vue'
import SettingsRosterTab from './tabs/SettingsRosterTab.vue'
import SettingsEndorsementsTab from './tabs/SettingsEndorsementsTab.vue'
import SettingsDigifiTab from './tabs/SettingsDigifiTab.vue'
import SettingsPreferencesTab from './tabs/SettingsPreferencesTab.vue'
import SettingsUpdatesTab from './tabs/SettingsUpdatesTab.vue'
import SettingsDataTab from './tabs/SettingsDataTab.vue'
import SettingsConnectionsTab from './tabs/SettingsConnectionsTab.vue'
import SettingsComplianceTab from './tabs/SettingsComplianceTab.vue'
import type { SettingsStackFrame } from './settingsNav'
import type { Theme } from '~/composables/useTheme'
import type { LogbookColumnConfig, LogbookColumnKey, LogEntry } from '~/utils/logbookTypes'
import type { ImportProviderKey } from '../../../shared/import'
import type { EntryCardPreset, EntryCardPresetId } from '~/utils/entryCardPresets'
import type { EntryFormMode } from '~/utils/entryFormMode'
import type { TimeDisplayMode } from '~/utils/timeDisplay'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  open: boolean
  stack: SettingsStackFrame[]
  isDarkMode: boolean
  profile: PilotProfileForm
  initials: string
  profilePreview: { name: string; callsign: string; initials: string }
  statCards: { key: string; label: string; value: string; helper?: string }[]
  profileStats: { favoriteAircraft: string; favoriteRoute: string }
  currencySummary: { label: string; current: boolean; detail: string }[]
  recentFlights: { id: string; date: string; route: string; aircraft: string; hours: string }[]
  formatDate: (date: string) => string
  userEmail?: string | null
  isUpdatingEmail: boolean
  isUpdatingPassword: boolean
  emailSuccess?: string | null
  emailError?: string | null
  passwordSuccess?: string | null
  passwordError?: string | null
  requireCurrentPassword?: boolean
  isAppleRelayEmail?: boolean
  needsNonce?: boolean
  theme: Theme
  clockFormat: '12' | '24'
  clockZone: 'UTC' | 'Local'
  entryFormMode: EntryFormMode
  timeDisplay: TimeDisplayMode
  availableMetrics: { key: string; label: string }[]
  selectedMetrics: string[]
  showCurrencyChips: boolean
  showAtpProgress: boolean
  showFlightMapDashboard: boolean
  showFar117Lookbacks: boolean
  isIos: boolean
  logbookLayoutPresets: readonly EntryCardPreset[]
  activeLogbookLayoutPresetId: EntryCardPresetId
  logbookLayoutPickerFields: LogbookColumnConfig[]
  logbookLayoutDetailCrowded: boolean
  isOnline: boolean
  isSyncing: boolean
  syncError: unknown
  syncStatusIcon: string
  syncStatusText: string
  queueLength: number
  isDragOverImport: boolean
  entryCount: number
  exportEntries?: LogEntry[]
  updatesBadge?: string
  jsonBackupBusy?: boolean
  fullBackupBusy?: boolean
  fullBackupProgress?: string | null
  fullBackupError?: string | null
  importBusy?: boolean
  pendingSignEntryId?: string | null
}>()

const profileSubTabModel = defineModel<'profile' | 'stats'>('profileSubTab', { required: true })
const show8710Model = defineModel<boolean>('show8710', { required: true })
const accountEmailModel = defineModel<string>('accountEmail', { required: true })
const currentPasswordModel = defineModel<string>('currentPassword', { required: true })
const newPasswordModel = defineModel<string>('newPassword', { required: true })
const confirmPasswordModel = defineModel<string>('confirmNewPassword', { required: true })
const reauthNonceModel = defineModel<string>('reauthNonce', { default: '' })

defineEmits<{
  close: []
  logout: []
  'account-deleted': []
  pop: []
  push: [frame: SettingsStackFrame]
  'open-currency': []
  'update-email': []
  'update-password': []
  'set-theme': [theme: Theme]
  'set-clock-format': [format: '12' | '24']
  'set-clock-zone': [zone: 'UTC' | 'Local']
  'set-entry-form-mode': [mode: EntryFormMode]
  'set-time-display': [mode: TimeDisplayMode]
  'toggle-metric': [key: string]
  'toggle-currency-chips': []
  'toggle-atp-progress': []
  'toggle-flight-map-dashboard': []
  'toggle-far117-lookbacks': []
  'apply-logbook-layout-preset': [id: EntryCardPresetId]
  'toggle-logbook-layout-field': [key: LogbookColumnKey]
  'logbook-layout-drag-start': [key: LogbookColumnKey]
  'logbook-layout-drop': [key: LogbookColumnKey]
  'logbook-layout-move-up': [key: LogbookColumnKey]
  'logbook-layout-move-down': [key: LogbookColumnKey]
  'reset-logbook-layout': []
  'retry-sync': []
  'sync-now': []
  'import-dragover': []
  'import-dragenter': []
  'import-dragleave': []
  'import-drop': [event: DragEvent]
  'import-file': [file: File]
  'import-provider-file': [payload: { file: File; provider: ImportProviderKey }]
  'export-logbook': []
  'download-json-backup': []
  'download-full-backup': []
  'restore-backup': []
  'generate-8710': []
  'download-logbook-pdf': []
  'import-fcv': []
  'flica-connection-changed': [{ connected: boolean }]
  'logbook-entry-applied': [entry: LogEntry]
}>()

const currentFrame = computed(() => props.stack[props.stack.length - 1] ?? 'root')
</script>
