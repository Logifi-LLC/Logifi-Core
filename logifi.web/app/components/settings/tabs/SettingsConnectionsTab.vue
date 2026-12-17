<template>
  <PartnerAccountSection
    v-slot="account"
    :is-dark-mode="isDarkMode"
    @logbook-entry-applied="emit('logbook-entry-applied', $event)"
  >
    <div class="space-y-6">
      <SettingsListGroup title="Connections" :is-dark-mode="isDarkMode">
        <div class="border-b last:border-b-0" :class="ruleClass">
          <button
            type="button"
            class="min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            :class="listRow"
            data-testid="connection-row-skywest"
            :aria-expanded="skywestConnected && expandedKey === 'skywest'"
            @click="onSkywestRow"
          >
            <span
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white p-1"
              :class="isDarkMode ? 'border-gray-600' : 'border-gray-200'"
            >
              <Icon
                name="ri:calendar-line"
                size="18"
                class="text-gray-800"
                data-testid="connection-logo-skywest"
              />
            </span>
            <span class="min-w-0 flex-1 text-left">
              <span class="block text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">Sked+ (Autofi)</span>
              <span v-if="skywestSubtitle" class="mt-1 block truncate text-xs" :class="mutedClass">{{ skywestSubtitle }}</span>
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span class="rounded-full px-2 py-1 text-xs font-medium" :class="badgeClass(skywestConnected)" data-testid="connection-badge-skywest">
                {{ skywestConnected ? 'Connected' : 'Not connected' }}
              </span>
              <Icon :name="skywestChevron" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
            </span>
          </button>
          <div
            v-show="expandedKey === 'skywest'"
            class="space-y-4 border-t px-4 py-4"
            :class="ruleClass"
            data-testid="skywest-expanded"
          >
            <FcvSync
              mode="connect"
              bare
              schedule-source="skywest"
              :known-connected="skywestConnected"
              :is-dark-mode="isDarkMode"
              @status="onSkywestStatus"
              @connection-changed="onSkywestConnection"
            />
            <button
              type="button"
              class="min-h-11 w-full rounded-lg border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              :class="isDarkMode ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
              @click="emit('import-fcv')"
            >
              Import airline schedule
            </button>
          </div>
        </div>

        <div class="border-b last:border-b-0" :class="ruleClass">
          <button
            type="button"
            class="min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 disabled:opacity-50"
            :class="listRow"
            data-testid="connection-row-flica"
            :disabled="!flicaKnown"
            :aria-expanded="flicaConnected && expandedKey === 'flica'"
            @click="onFlicaRow"
          >
            <span
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white p-1"
              :class="isDarkMode ? 'border-gray-600' : 'border-gray-200'"
            >
              <img
                :src="FLICA_LOGO.src"
                :alt="FLICA_LOGO.alt"
                class="h-full w-full object-contain"
                data-testid="connection-logo-flica"
              />
            </span>
            <span class="min-w-0 flex-1 text-left">
              <span class="block text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">FLICA (Autofi)</span>
              <span v-if="flicaSubtitle" class="mt-1 block truncate text-xs" :class="mutedClass">{{ flicaSubtitle }}</span>
            </span>
            <span v-if="flicaKnown" class="flex shrink-0 items-center gap-2">
              <span class="rounded-full px-2 py-1 text-xs font-medium" :class="badgeClass(flicaConnected)" data-testid="connection-badge-flica">
                {{ flicaConnected ? 'Connected' : 'Not connected' }}
              </span>
              <Icon :name="flicaChevron" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
            </span>
          </button>
          <div
            v-show="flicaConnected && expandedKey === 'flica'"
            class="space-y-4 border-t px-4 py-4"
            :class="ruleClass"
            data-testid="flica-expanded"
          >
            <FcvSync
              mode="connect"
              bare
              known-connected
              :is-dark-mode="isDarkMode"
              @status="onFlicaStatus"
              @connection-changed="onFlicaConnection"
            />
            <button
              type="button"
              class="min-h-11 w-full rounded-lg border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              :class="isDarkMode ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
              @click="emit('import-fcv')"
            >
              Import airline schedule
            </button>
            <PartnerAccountPanel
              :is-dark-mode="isDarkMode"
              :apps="[]"
              :reviews="account.reviews"
              :message="account.message"
              :message-review-id="account.messageReviewId"
              :message-error="account.messageError"
              :pending-id="account.pendingId"
              :pending-action="account.pendingAction"
              :show-apps="false"
              embedded
              @resolve="account.resolve"
            />
          </div>
          <div
            v-if="account.reviews.length > 0 && !(flicaConnected && expandedKey === 'flica')"
            class="border-t px-4 py-4"
            :class="ruleClass"
            data-testid="flica-reviews-pending"
          >
            <PartnerAccountPanel
              :is-dark-mode="isDarkMode"
              :apps="[]"
              :reviews="account.reviews"
              :message="account.message"
              :message-review-id="account.messageReviewId"
              :message-error="account.messageError"
              :pending-id="account.pendingId"
              :pending-action="account.pendingAction"
              :show-apps="false"
              embedded
              @resolve="account.resolve"
            />
          </div>
        </div>

        <div
          v-for="row in buildAiConnectionRows(account.apps)"
          :key="row.key"
          class="border-b last:border-b-0"
          :class="ruleClass"
        >
          <button
            type="button"
            class="min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            :class="listRow"
            :data-testid="`connection-row-${row.key}`"
            :aria-expanded="row.connected && expandedKey === row.key"
            @click="onAiRow(row)"
          >
            <span
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              :class="markChipClass(Boolean(connectionLogo(row.key)))"
            >
              <img
                v-if="connectionLogo(row.key)"
                :src="connectionLogo(row.key)?.src"
                :alt="connectionLogo(row.key)?.alt"
                class="h-full w-full object-contain"
                :data-testid="`connection-logo-${row.key}`"
              />
              <Icon v-else name="ri:links-line" size="18" />
            </span>
            <span class="min-w-0 flex-1 truncate text-left text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">
              {{ row.label }}
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span class="rounded-full px-2 py-1 text-xs font-medium" :class="badgeClass(row.connected)" :data-testid="`connection-badge-${row.key}`">
                {{ row.connected ? 'Connected' : 'Not connected' }}
              </span>
              <Icon :name="row.connected && expandedKey === row.key ? 'ri:arrow-up-s-line' : row.connected ? 'ri:arrow-down-s-line' : 'ri:arrow-right-s-line'" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
            </span>
          </button>
          <div
            v-if="row.connected && expandedKey === row.key"
            class="space-y-3 border-t px-4 py-4"
            :class="ruleClass"
            :data-testid="`connection-panel-${row.key}`"
          >
            <div v-for="grant in row.grants" :key="grant.id" class="space-y-2">
              <p v-if="row.grants.length > 1" class="break-words text-sm font-medium">{{ grant.name }}</p>
              <p class="text-xs" :class="mutedClass">Granted {{ grantDay(grant.grantedAt) }}</p>
              <p class="text-xs" :class="mutedClass">Last used {{ grantDay(grant.lastUsedAt) }}</p>
              <button
                type="button"
                class="min-h-11 rounded-lg border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                :class="isDarkMode ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
                :disabled="revokingId === grant.id"
                @click="onRevoke(account.revoke, grant.id)"
              >
                {{ revokingId === grant.id ? 'Revoking…' : 'Revoke' }}
              </button>
            </div>
            <p v-if="revokeError" class="text-xs font-medium" :class="isDarkMode ? 'text-red-400' : 'text-red-700'">{{ revokeError }}</p>
          </div>
        </div>
      </SettingsListGroup>

      <SettingsListGroup :is-dark-mode="isDarkMode">
        <SettingsListRow
          label="Data sources"
          icon="ri:links-line"
          :is-dark-mode="isDarkMode"
          to="/data-sources?from=dashboard"
          @click="emit('close')"
        />
      </SettingsListGroup>

      <FcvSync
        headless
        mode="connect"
        :is-dark-mode="isDarkMode"
        :external-connected="flicaConnected"
        class="hidden"
        aria-hidden="true"
        @status="onFlicaStatus"
      />
      <FcvSync
        headless
        mode="connect"
        schedule-source="skywest"
        :is-dark-mode="isDarkMode"
        class="hidden"
        aria-hidden="true"
        @status="onSkywestStatus"
      />

      <Teleport to="body">
        <div
          v-show="sheet !== null"
          class="fixed inset-0 z-[120] flex items-end justify-center overflow-y-auto bg-black/50 p-4 sm:items-center"
          @click.self="sheet = null"
        >
          <div
            class="my-auto w-full max-w-md overflow-x-hidden rounded-2xl border p-4 font-quicksand"
            :class="isDarkMode ? 'border-gray-700 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="sheetTitleId"
            tabindex="-1"
            data-testid="connection-sheet"
            @keydown.esc="sheet = null"
          >
            <h2 :id="sheetTitleId" class="text-base font-semibold">{{ sheetTitle }}</h2>
            <FcvSync
              v-if="sheet === 'flica'"
              class="mt-4"
              mode="connect"
              bare
              :is-dark-mode="isDarkMode"
              @status="onFlicaStatus"
              @connection-changed="onFlicaConnection"
            />
            <template v-if="sheet && sheet !== 'flica' && activeSheet">
              <p class="mt-2 break-all text-sm" :class="mutedClass">{{ MCP_SERVER_URL }}</p>
              <ol class="mt-4 list-decimal space-y-2 pl-5 text-sm">
                <li v-for="step in activeSheet.steps" :key="step">{{ step }}</li>
              </ol>
              <p v-if="activeSheet.note" class="mt-4 text-xs" :class="mutedClass">{{ activeSheet.note }}</p>
            </template>
            <button
              type="button"
              class="mt-4 min-h-11 w-full rounded-lg border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              :class="isDarkMode ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
              @click="sheet = null"
            >
              Close
            </button>
          </div>
        </div>
      </Teleport>
    </div>
  </PartnerAccountSection>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import FcvSync from '~/components/fcv/FcvSync.vue'
import PartnerAccountPanel from '../PartnerAccountPanel.vue'
import PartnerAccountSection from '../PartnerAccountSection.vue'
import SettingsListGroup from '../SettingsListGroup.vue'
import SettingsListRow from '../SettingsListRow.vue'
import { useSettingsClasses } from '../useSettingsClasses'
import {
  buildAiConnectionRows,
  flicaStatusLine,
  grantDay,
  type AiConnectionRow,
} from '../connectionGrants'
import type { LogEntry } from '~/utils/logbookTypes'

const MCP_SERVER_URL = 'https://www.logifi.io/api/mcp'

const FLICA_LOGO = { src: '/images/connections/cae.svg', alt: 'CAE logo' }

const CONNECTION_LOGOS = {
  claude: { src: '/images/connections/claude.svg', alt: 'Claude logo' },
  chatgpt: { src: '/images/connections/openai-blossom.svg', alt: 'ChatGPT logo' },
} as const

function connectionLogo(key: string): { src: string; alt: string } | null {
  if (key === 'claude' || key === 'chatgpt') return CONNECTION_LOGOS[key]
  return null
}

function markChipClass(hasMark: boolean): string {
  if (hasMark) return props.isDarkMode ? 'border border-gray-600 bg-white p-1' : 'border border-gray-200 bg-white p-1'
  return props.isDarkMode ? 'bg-gray-700/60 text-gray-300' : 'bg-gray-100 text-gray-600'
}

type SheetId = 'flica' | 'skywest' | 'claude' | 'chatgpt' | 'other-mcp'

const SHEETS: Record<Exclude<SheetId, 'flica'>, { title: string; steps: string[]; note?: string }> = {
  claude: {
    title: 'Connect Claude',
    steps: [
      'Open Customize, then Connectors. On Team or Enterprise, use Organization settings, then Connectors.',
      'Add a custom connector and paste the server URL.',
      'Sign-in method: OAuth. Registration: Automatic registration.',
      'Approve the Logifi screen. It lists each read scope.',
    ],
    note: 'Use the Claude app or claude.ai. Claude Code uses a new localhost port each time, and Logifi does not accept a changing port.',
  },
  chatgpt: {
    title: 'Connect ChatGPT',
    steps: [
      'Open Plugins, then Add custom MCP server.',
      'Paste the server URL.',
      'Choose OAuth. Let ChatGPT register itself. Do not paste a client secret.',
      'Approve the Logifi screen.',
    ],
    note: 'ChatGPT Business, Enterprise, and Edu can add a custom MCP server. An owner or admin adds it. If that screen is not there, this plan does not include custom MCP.',
  },
  'other-mcp': {
    title: 'Connect another AI app',
    steps: [
      'Add the server URL in that app\'s connectors or custom connector settings.',
      'Sign in to Logifi and approve the read scopes.',
      'If the app asks how to register, choose dynamic client registration.',
    ],
  },
}

const props = defineProps<{ isDarkMode: boolean }>()

const emit = defineEmits<{
  'import-fcv': []
  'flica-connection-changed': [{ connected: boolean }]
  'logbook-entry-applied': [entry: LogEntry]
  close: []
}>()

const sheetTitleId = `connection-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

const { listRow } = useSettingsClasses(computed(() => props.isDarkMode))
const ruleClass = computed(() => (props.isDarkMode ? 'border-gray-700/80' : 'border-gray-100'))
const mutedClass = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))

const skywestConnected = ref(false)
const skywestKnown = ref(false)
const flicaKnown = ref(false)
const flicaConnected = ref(false)
const flicaLine = ref('')
const expandedKey = ref<string | null>(null)
const sheet = ref<SheetId | null>(null)
const revokingId = ref<string | null>(null)
const revokeError = ref('')

const skywestSubtitle = computed(() => {
  if (!skywestKnown.value) return 'Checking connection'
  return ''
})

const skywestChevron = computed(() => {
  if (!skywestConnected.value) return 'ri:arrow-right-s-line'
  return expandedKey.value === 'skywest' ? 'ri:arrow-up-s-line' : 'ri:arrow-down-s-line'
})

const flicaSubtitle = computed(() => {
  if (!flicaKnown.value) return 'Checking connection'
  if (flicaConnected.value) return flicaLine.value
  return ''
})

const flicaChevron = computed(() => {
  if (!flicaConnected.value) return 'ri:arrow-right-s-line'
  return expandedKey.value === 'flica' ? 'ri:arrow-up-s-line' : 'ri:arrow-down-s-line'
})

const activeSheet = computed(() => (sheet.value && sheet.value !== 'flica' ? SHEETS[sheet.value] : null))
const sheetTitle = computed(() => (sheet.value === 'flica' ? 'Connect FLICA' : activeSheet.value?.title ?? 'Connect'))

function badgeClass(connected: boolean): string {
  if (connected) {
    return props.isDarkMode ? 'bg-green-500/20 text-green-400' : 'bg-green-100 text-green-700'
  }
  return props.isDarkMode ? 'bg-gray-700 text-gray-300' : 'bg-gray-200 text-gray-600'
}

function onFlicaStatus(payload: { connected: boolean; airlineName?: string | null; username?: string | null }) {
  flicaKnown.value = true
  flicaConnected.value = payload.connected
  flicaLine.value = payload.connected ? flicaStatusLine(payload.airlineName, payload.username) : ''
  if (!payload.connected && expandedKey.value === 'flica') expandedKey.value = null
  if (payload.connected && sheet.value === 'flica') sheet.value = null
}

function onFlicaConnection(payload: { connected: boolean }) {
  flicaKnown.value = true
  flicaConnected.value = payload.connected
  if (!payload.connected) {
    flicaLine.value = ''
    if (expandedKey.value === 'flica') expandedKey.value = null
  }
  if (payload.connected && sheet.value === 'flica') sheet.value = null
  emit('flica-connection-changed', payload)
}

function onSkywestStatus(payload: { connected: boolean }) {
  skywestKnown.value = true
  skywestConnected.value = payload.connected
  if (!payload.connected && expandedKey.value === 'skywest') expandedKey.value = null
}

function onSkywestConnection(payload: { connected: boolean }) {
  skywestKnown.value = true
  skywestConnected.value = payload.connected
  emit('flica-connection-changed', payload)
}

function onSkywestRow() {
  if (!skywestKnown.value) return
  expandedKey.value = expandedKey.value === 'skywest' ? null : 'skywest'
}

function onFlicaRow() {
  if (!flicaKnown.value) return
  if (flicaConnected.value) {
    expandedKey.value = expandedKey.value === 'flica' ? null : 'flica'
    return
  }
  sheet.value = 'flica'
}

function onAiRow(row: AiConnectionRow) {
  revokeError.value = ''
  if (!row.connected) {
    if (row.kind === 'claude' || row.kind === 'chatgpt' || row.kind === 'other-mcp') sheet.value = row.kind
    return
  }
  expandedKey.value = expandedKey.value === row.key ? null : row.key
}

async function onRevoke(revoke: (id: string) => Promise<unknown>, id: string) {
  if (revokingId.value) return
  revokingId.value = id
  revokeError.value = ''
  try {
    await revoke(id)
  } catch {
    revokeError.value = 'Could not revoke that connection.'
  } finally {
    revokingId.value = null
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !sheet.value) return
  event.preventDefault()
  event.stopPropagation()
  sheet.value = null
}

onMounted(() => document.addEventListener('keydown', onKeydown, true))
onUnmounted(() => document.removeEventListener('keydown', onKeydown, true))
</script>
