<template>
  <div class="space-y-6">
    <template v-if="usePlatRoot">
      <SettingsListGroup
        v-if="profilePreview"
        :is-dark-mode="isDarkMode"
      >
        <SettingsListRow
          :label="profilePreview.name || 'Pilot Profile'"
          :subtitle="profilePreviewSubtitle"
          :is-dark-mode="isDarkMode"
          @click="$emit('navigate', 'plat-profile')"
        >
          <template #leading>
            <div
              class="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-semibold"
              :class="isDarkMode ? 'bg-blue-600 text-white' : 'bg-blue-100 text-blue-700'"
            >
              {{ profilePreview.initials }}
            </div>
          </template>
        </SettingsListRow>
      </SettingsListGroup>

      <SettingsListGroup :is-dark-mode="isDarkMode">
        <SettingsListRow
          label="Plat request"
          :subtitle="platRequestSubtitle"
          :badge="platRequestStatusLabel"
          icon="ri:image-add-line"
          :is-dark-mode="isDarkMode"
          to="/plat-portal"
          @click="$emit('close')"
        />
        <SettingsListRow
          label="Email notifications"
          subtitle="Change your email address"
          icon="ri:mail-line"
          :is-dark-mode="isDarkMode"
          @click="$emit('navigate', 'plat-notifications')"
        />
        <SettingsListRow
          label="Help and contact"
          subtitle="Reach the Logifi team"
          icon="ri:question-line"
          :is-dark-mode="isDarkMode"
          @click="openSupport"
        />
      </SettingsListGroup>

      <SettingsListGroup :is-dark-mode="isDarkMode">
        <SettingsListRow
          label="Logifi logbook settings"
          subtitle="Digifi, endorsements, data, and more"
          icon="ri:book-open-line"
          :is-dark-mode="isDarkMode"
          @click="$emit('navigate', 'logifi-logbook')"
        />
      </SettingsListGroup>

      <SettingsListGroup
        v-if="staffRootEntry"
        :is-dark-mode="isDarkMode"
      >
        <SettingsListRow
          v-if="staffRootEntry.kind === 'admin'"
          label="Admin"
          subtitle="Plat jobs, queue, roles, analytics"
          :icon="staffRootEntry.icon"
          :is-dark-mode="isDarkMode"
          @click="$emit('navigate', 'plat-admin')"
        />
        <SettingsListRow
          v-else
          :label="staffRootEntry.label"
          :icon="staffRootEntry.icon"
          :is-dark-mode="isDarkMode"
          tag="NuxtLink"
          :to="staffRootEntry.to"
          @click="$emit('close')"
        />
      </SettingsListGroup>

      <SettingsListGroup :is-dark-mode="isDarkMode">
        <SettingsListRow
          label="Sign out"
          icon="ri:logout-box-line"
          :is-dark-mode="isDarkMode"
          :show-chevron="false"
          destructive
          @click="$emit('logout')"
        />
      </SettingsListGroup>

      <p
        class="pt-2 text-center text-xs font-quicksand select-text"
        :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'"
      >
        {{ versionLabel }}
      </p>
    </template>

    <template v-else>
    <SettingsListGroup
      v-if="profilePreview"
      :is-dark-mode="isDarkMode"
    >
      <SettingsListRow
        :label="profilePreview.name || 'Pilot Profile'"
        :subtitle="profilePreviewSubtitle"
        :is-dark-mode="isDarkMode"
        @click="$emit('navigate', 'profile')"
      >
        <template #leading>
          <div
            class="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-semibold"
            :class="isDarkMode ? 'bg-blue-600 text-white' : 'bg-blue-100 text-blue-700'"
          >
            {{ profilePreview.initials }}
          </div>
        </template>
      </SettingsListRow>
    </SettingsListGroup>

    <SettingsListGroup
      v-for="group in navGroups"
      :key="group"
      :title="group"
      :is-dark-mode="isDarkMode"
    >
      <SettingsListRow
        v-for="item in itemsForGroup(group)"
        :key="item.id"
        :label="item.id === 'digifi' ? 'Open Digifi' : item.label"
        :subtitle="rowSubtitle(item)"
        :icon="item.id === 'profile' && profilePreview ? undefined : item.icon"
        :badge="rowBadge(item)"
        :is-dark-mode="isDarkMode"
        :tag="item.id === 'digifi' || item.id === 'endorsements' ? 'NuxtLink' : undefined"
        :to="item.id === 'digifi' ? digifiRoute : item.id === 'endorsements' ? '/endorsements?from=dashboard' : undefined"
        @click="item.id === 'digifi' || item.id === 'endorsements' ? $emit('close') : $emit('navigate', item.id)"
      />
    </SettingsListGroup>

    <SettingsListGroup
      v-if="hasPlatPortal"
      :is-dark-mode="isDarkMode"
    >
      <SettingsListRow
        label="Plat Portal"
        subtitle="Upload logbook photos and notes"
        icon="ri:image-add-line"
        :is-dark-mode="isDarkMode"
        tag="NuxtLink"
        to="/plat-portal"
        @click="$emit('close')"
      />
    </SettingsListGroup>

    <SettingsListGroup
      v-if="staffRootEntry"
      :is-dark-mode="isDarkMode"
    >
      <SettingsListRow
        v-if="staffRootEntry.kind === 'admin'"
        label="Admin"
        subtitle="Plat jobs, queue, roles, analytics"
        :icon="staffRootEntry.icon"
        :is-dark-mode="isDarkMode"
        @click="$emit('navigate', 'plat-admin')"
      />
      <SettingsListRow
        v-else
        :label="staffRootEntry.label"
        :icon="staffRootEntry.icon"
        :is-dark-mode="isDarkMode"
        tag="NuxtLink"
        :to="staffRootEntry.to"
        @click="$emit('close')"
      />
    </SettingsListGroup>

    <SettingsListGroup :is-dark-mode="isDarkMode">
      <SettingsListRow
        label="Developer docs"
        icon="ri:code-s-slash-line"
        :is-dark-mode="isDarkMode"
        tag="NuxtLink"
        to="/developers?from=dashboard"
        @click="$emit('close')"
      />
      <SettingsListRow
        label="Sign out"
        icon="ri:logout-box-line"
        :is-dark-mode="isDarkMode"
        :show-chevron="false"
        destructive
        @click="$emit('logout')"
      />
    </SettingsListGroup>

    <p
      class="pt-2 text-center text-xs font-quicksand select-text"
      :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'"
    >
      {{ versionLabel }}
    </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import SettingsListGroup from './SettingsListGroup.vue'
import SettingsListRow from './SettingsListRow.vue'
import { useAppVersion } from '~/composables/useAppVersion'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { useEndorsements } from '~/composables/useEndorsements'
import { usePlatPilotSettings } from '~/composables/usePlatPilotSettings'
import { usePlatStaffMenu } from '~/composables/usePlatStaffMenu'
import { SUPPORT_EMAIL } from '../../../shared/publicSeo'
import { resolveDigifiAppRoute } from '~/utils/digifiMobileReview'
import {
  SETTINGS_NAV_GROUPS,
  navItemsByGroup,
  type SettingsNavItem,
  type SettingsRootNavigateTarget,
} from './settingsNav'

const props = defineProps<{
  isDarkMode: boolean
  profilePreview?: { name: string; callsign: string; initials: string } | null
  syncStatusText?: string
  updatesBadge?: string | number
  /** `logifi` shows the full Logifi list (used from Plat-first drill-in). */
  surface?: 'auto' | 'plat' | 'logifi'
}>()

const emit = defineEmits<{
  navigate: [tab: SettingsRootNavigateTarget]
  close: []
  logout: []
}>()

const { isIos } = useCapacitorPlatform()
const { versionLabel } = useAppVersion()
const {
  pendingSignatureCount,
  fetchMyEndorsements,
  fetchInstructorEndorsements,
} = useEndorsements()
const navGroups = SETTINGS_NAV_GROUPS
const { staffRootEntry, hasPlatPortal } = usePlatStaffMenu()
const { showPlatFirstSettingsRoot, platRequestStatusLabel, platRequestSubtitle } =
  usePlatPilotSettings()

const supportMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Plat help')}`

const usePlatRoot = computed(() => {
  if (props.surface === 'logifi') return false
  if (props.surface === 'plat') return true
  return showPlatFirstSettingsRoot.value
})

onMounted(() => {
  void Promise.all([fetchMyEndorsements(), fetchInstructorEndorsements()])
})

const profilePreviewSubtitle = computed(() => {
  if (!props.profilePreview) return ''
  const { callsign } = props.profilePreview
  return callsign ? `Callsign ${callsign}` : 'Tap to edit profile'
})

const digifiRoute = computed(() => {
  return resolveDigifiAppRoute({ isIos: isIos.value })
})

function itemsForGroup(group: string): SettingsNavItem[] {
  const items = navItemsByGroup(group)
  if (props.profilePreview) {
    return items.filter((i) => i.id !== 'profile')
  }
  return items
}

function rowSubtitle(item: SettingsNavItem): string | undefined {
  if (item.id === 'data' && props.syncStatusText) return props.syncStatusText
  return item.subtitle
}

function openSupport() {
  if (typeof window !== 'undefined') {
    window.location.href = supportMailto
  }
  emit('close')
}

function rowBadge(item: SettingsNavItem): string | number | undefined {
  if (item.id === 'updates' && props.updatesBadge) return props.updatesBadge
  if (item.id === 'endorsements' && pendingSignatureCount.value > 0) {
    return pendingSignatureCount.value > 9 ? '9+' : pendingSignatureCount.value
  }
  return undefined
}
</script>
