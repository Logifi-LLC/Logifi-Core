<template>
  <div class="space-y-6">
    <SettingsListGroup title="Sync" :is-dark-mode="isDarkMode">
      <div class="flex items-center justify-between gap-3 px-4 py-3">
        <div class="min-w-0">
          <p class="text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">Status</p>
          <div class="mt-1 flex flex-wrap items-center gap-2">
            <span
              class="inline-flex items-center gap-1.5 text-xs font-medium font-quicksand online-status"
              data-testid="online-status"
              :class="syncBadgeClass"
            >
              <Icon :name="syncStatusIcon" :class="{ 'animate-spin': isSyncing }" size="14" />
              {{ syncStatusText }}
            </span>
            <span
              v-if="queueLength > 0"
              data-testid="sync-queue-status"
              class="inline-flex items-center gap-1.5 text-xs font-medium font-quicksand"
              :class="isDarkMode ? 'text-orange-400' : 'text-orange-700'"
            >
              {{ queueLength }} pending
            </span>
          </div>
        </div>
        <button
          v-if="isOnline"
          type="button"
          :disabled="isSyncing"
          class="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium font-quicksand disabled:opacity-50"
          :class="isDarkMode ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-blue-600 text-white hover:bg-blue-700'"
          @click="$emit('sync-now')"
        >
          Sync
        </button>
      </div>
      <div v-if="queueLength > 0 && isOnline" class="border-t px-4 py-3" :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'">
        <button
          type="button"
          :disabled="isSyncing"
          class="min-h-11 text-sm font-medium font-quicksand disabled:opacity-50"
          :class="isDarkMode ? 'text-blue-400' : 'text-blue-600'"
          @click="$emit('retry-sync')"
        >
          Retry failed sync
        </button>
      </div>
    </SettingsListGroup>

    <SettingsListGroup title="Import" :is-dark-mode="isDarkMode">
      <div
        @dragover.prevent="$emit('import-dragover')"
        @dragenter.prevent="$emit('import-dragenter')"
        @dragleave="$emit('import-dragleave')"
        @drop.prevent="onImportDrop"
      >
        <SettingsListRow
          label="Import from provider"
          subtitle="ForeFlight, MyFlightBook, LogTen, or CSV"
          icon="ri:upload-cloud-2-line"
          :is-dark-mode="isDarkMode"
          :show-chevron="true"
          @click="openImportModal()"
        />
      </div>
      <SettingsListRow
        label="Logbook transfer"
        :subtitle="transferRowSubtitle"
        icon="ri:mail-send-line"
        :is-dark-mode="isDarkMode"
        :show-chevron="!hasPendingTransfer"
        @click="openTransferSheet()"
      />
      <LogbookImportModal
        :is-open="showImportModal"
        :is-dark-mode="isDarkMode"
        :pending-file="pendingImportFile"
        @close="closeImportModal"
        @import-provider-file="onProviderFile"
        @request-transfer="openTransferSheet()"
      />
      <LogbookTransferRequestSheet
        :is-open="showTransferSheet"
        :is-dark-mode="isDarkMode"
        @close="closeTransferSheet"
        @success="onTransferSuccess"
      />
      <div class="border-t px-4 py-3" :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'">
        <button
          type="button"
          class="flex min-h-11 w-full items-center justify-between text-left text-sm font-semibold font-quicksand transition-colors"
          :class="isDarkMode ? 'text-gray-100 hover:text-white' : 'text-gray-900 hover:text-gray-700'"
          @click="showImportGuide = !showImportGuide"
        >
          <span>Supported columns</span>
          <Icon :name="showImportGuide ? 'ri:arrow-up-s-line' : 'ri:arrow-down-s-line'" size="18" />
        </button>
        <div
          v-show="showImportGuide"
          class="mt-3 rounded-lg border p-4 text-sm font-quicksand space-y-3"
          :class="isDarkMode ? 'border-gray-700 bg-gray-900/40 text-gray-300' : 'border-gray-200 bg-white text-gray-700'"
        >
          <p>
            Logifi accepts flexible column headers. Export from Logifi for the canonical round-trip format.
          </p>
          <div>
            <p class="font-semibold mb-1">Required for Part 61 validation</p>
            <ul class="list-disc pl-5 space-y-0.5">
              <li>Date</li>
              <li>Role (or PIC/SIC/Dual Received time to infer role)</li>
              <li>Category/Class (e.g. HELI, ASEL)</li>
              <li>Registration / Ident</li>
              <li>Aircraft Make/Model or Aircraft Type</li>
              <li>Total Flight Time or Total (Turbine accepted as alias)</li>
            </ul>
          </div>
          <div>
            <p class="font-semibold mb-1">Common time column aliases</p>
            <ul class="list-disc pl-5 space-y-0.5">
              <li>Night → Night</li>
              <li>Actual → Actual Instrument</li>
              <li>Hood → Simulated Instrument</li>
              <li>NVG → NVG time (enable military fields in Profile)</li>
              <li>Dual Received → Dual Received</li>
            </ul>
          </div>
          <p :class="helper" class="text-xs">
            Enable <strong>Military logbook fields</strong> under Profile to log NVG hours and use the NVG flight condition.
          </p>
        </div>
      </div>
    </SettingsListGroup>

    <SettingsListGroup title="Backup & export" :is-dark-mode="isDarkMode">
      <SettingsListRow
        label="Export logbook CSV"
        :subtitle="`${entryCount} ${entryCount === 1 ? 'entry' : 'entries'}`"
        icon="ri:download-cloud-2-line"
        :is-dark-mode="isDarkMode"
        @click="entryCount > 0 && $emit('export-logbook')"
      />
      <div class="border-t" :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'">
        <p
          class="px-4 pt-3 text-xs font-semibold uppercase tracking-wide"
          :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'"
        >
          Other logbook apps
        </p>
        <LogbookExportButtons
          :is-dark-mode="isDarkMode"
          :entries="exportEntries"
          :entry-count="entryCount"
          @navigate="$emit('close')"
        />
      </div>
      <div :class="backupBusy ? 'pointer-events-none opacity-50' : ''" data-testid="download-backup">
        <SettingsListRow
          label="Download backup"
          subtitle="JSON, or a ZIP with images and files"
          icon="ri:file-code-line"
          :is-dark-mode="isDarkMode"
          :show-chevron="false"
          @click="openBackupChoice"
        />
      </div>
      <div
        v-if="backupStatusVisible"
        class="space-y-2 border-t px-4 py-3"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'"
        role="status"
        aria-live="polite"
      >
        <p
          v-if="fullBackupBusy && fullBackupProgress"
          class="text-xs font-medium font-quicksand"
          :class="isDarkMode ? 'text-blue-300' : 'text-blue-700'"
        >
          {{ fullBackupProgress }}
        </p>
        <p
          v-else-if="fullBackupBusy"
          class="text-xs font-medium font-quicksand"
          :class="isDarkMode ? 'text-blue-300' : 'text-blue-700'"
        >
          Preparing full backup…
        </p>
        <p
          v-else-if="jsonBackupBusy"
          class="text-xs font-medium font-quicksand"
          :class="isDarkMode ? 'text-blue-300' : 'text-blue-700'"
        >
          Preparing JSON backup…
        </p>
        <p
          v-if="fullBackupError"
          class="text-xs font-medium font-quicksand"
          :class="isDarkMode ? 'text-red-400' : 'text-red-700'"
        >
          {{ fullBackupError }}
        </p>
      </div>
      <div :class="importBusy ? 'pointer-events-none opacity-50' : ''">
        <SettingsListRow
          label="Restore from backup"
          subtitle="Logifi .json or .zip"
          icon="ri:history-line"
          :is-dark-mode="isDarkMode"
          :show-chevron="false"
          data-testid="restore-from-backup"
          @click="!importBusy && $emit('restore-backup')"
        />
      </div>
    </SettingsListGroup>

    <SettingsListGroup title="Reports" :is-dark-mode="isDarkMode">
      <SettingsListRow
        label="Generate FAA Form 8710"
        subtitle="PDF from logbook data"
        icon="ri:file-pdf-line"
        :is-dark-mode="isDarkMode"
        @click="entryCount > 0 && $emit('generate-8710')"
      />
      <SettingsListRow
        label="Download paper logbook"
        subtitle="PDF with page totals and signature line"
        icon="ri:book-2-line"
        :is-dark-mode="isDarkMode"
        @click="entryCount > 0 && $emit('download-logbook-pdf')"
      />
      <SettingsListRow
        label="Totals report"
        subtitle="Airline application flight-time totals"
        icon="ri:table-line"
        :is-dark-mode="isDarkMode"
        to="/totals-report"
        @click="$emit('close')"
      />
      <SettingsListRow
        label="Flight map"
        subtitle="Routes and airports from your logbook"
        icon="ri:earth-line"
        :is-dark-mode="isDarkMode"
        to="/flight-map"
        @click="$emit('close')"
      />
      <SettingsListRow
        label="Logbook check"
        subtitle="Finds entries worth a second look"
        icon="ri:search-eye-line"
        :is-dark-mode="isDarkMode"
        to="/logbook-check"
        @click="$emit('close')"
      />
    </SettingsListGroup>

    <Teleport to="body">
      <div
        v-if="askBackup"
        class="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-4 sm:items-center"
        @click.self="askBackup = false"
      >
        <div
          class="w-full max-w-md rounded-2xl border p-4 font-quicksand"
          :class="isDarkMode ? 'border-gray-700 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-choice-title"
        >
          <h2 id="backup-choice-title" class="text-base font-semibold">Include images and files?</h2>
          <p class="mt-2 text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">
            No downloads logbook data as JSON. Yes downloads a ZIP with your cloud images and files.
          </p>
          <div class="mt-4 flex gap-2">
            <button
              type="button"
              class="min-h-11 flex-1 rounded-lg border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
              :class="isDarkMode ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
              data-testid="backup-choice-no"
              :disabled="backupBusy"
              @click="chooseBackup(false)"
            >
              No
            </button>
            <button
              type="button"
              class="min-h-11 flex-1 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
              data-testid="backup-choice-yes"
              :disabled="backupBusy"
              @click="chooseBackup(true)"
            >
              Yes
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import SettingsListGroup from '../SettingsListGroup.vue'
import SettingsListRow from '../SettingsListRow.vue'
import { useSettingsClasses } from '../useSettingsClasses'
import LogbookImportModal from '~/components/import/LogbookImportModal.vue'
import LogbookTransferRequestSheet from '~/components/import/LogbookTransferRequestSheet.vue'
import LogbookExportButtons from '~/components/logbook/LogbookExportButtons.vue'
import type { LogEntry } from '~/utils/logbookTypes'
import type { ImportProviderKey } from '../../../../shared/import'
import { useLogbookTransferRequest } from '~/composables/useLogbookTransferRequest'

const props = defineProps<{
  isDarkMode: boolean
  isOnline: boolean
  isSyncing: boolean
  syncError: boolean
  syncStatusIcon: string
  syncStatusText: string
  queueLength: number
  isDragOver: boolean
  entryCount: number
  jsonBackupBusy?: boolean
  fullBackupBusy?: boolean
  fullBackupProgress?: string | null
  fullBackupError?: string | null
  importBusy?: boolean
  exportEntries?: LogEntry[]
}>()

const emit = defineEmits<{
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
  close: []
}>()

const showImportGuide = ref(false)
const askBackup = ref(false)
const showImportModal = ref(false)
const showTransferSheet = ref(false)
const pendingImportFile = ref<File | null>(null)

const { helper } = useSettingsClasses(computed(() => props.isDarkMode))
const { hasPendingRequest: hasPendingTransfer, refreshStatus: refreshTransferStatus } =
  useLogbookTransferRequest()

const transferRowSubtitle = computed(() =>
  hasPendingTransfer.value
    ? "Requested — we'll email you to schedule"
    : 'LogTen, ForeFlight, or CSV — request a reviewed transfer',
)

function onBackupKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !askBackup.value) return
  event.preventDefault()
  event.stopPropagation()
  askBackup.value = false
}

onMounted(() => {
  void refreshTransferStatus()
  document.addEventListener('keydown', onBackupKeydown, true)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onBackupKeydown, true)
})

const backupBusy = computed(() => Boolean(props.jsonBackupBusy || props.fullBackupBusy))
const backupStatusVisible = computed(
  () => Boolean(props.jsonBackupBusy || props.fullBackupBusy || props.fullBackupError || props.fullBackupProgress),
)

function openBackupChoice() {
  if (props.entryCount <= 0 || backupBusy.value) return
  askBackup.value = true
}

function chooseBackup(includeFiles: boolean) {
  if (backupBusy.value) return
  askBackup.value = false
  if (includeFiles) emit('download-full-backup')
  else emit('download-json-backup')
}

const syncBadgeClass = computed(() => {
  if (props.syncStatusText === 'Checking…') {
    return props.isDarkMode ? 'text-gray-400' : 'text-gray-500'
  }
  if (!props.isOnline || props.syncStatusText === 'Offline') {
    return props.isDarkMode ? 'text-red-400' : 'text-red-700'
  }
  if (props.isSyncing || props.syncStatusText === 'Syncing') {
    return props.isDarkMode ? 'text-yellow-400' : 'text-yellow-700'
  }
  return props.isDarkMode ? 'text-green-400' : 'text-green-700'
})

function openImportModal(file?: File | null) {
  pendingImportFile.value = file ?? null
  showImportModal.value = true
}

function closeImportModal() {
  showImportModal.value = false
  pendingImportFile.value = null
}

function openTransferSheet() {
  showTransferSheet.value = true
}

function closeTransferSheet() {
  showTransferSheet.value = false
}

function onTransferSuccess() {
  void refreshTransferStatus()
}

function onProviderFile(payload: { file: File; provider: ImportProviderKey }) {
  emit('import-provider-file', payload)
  closeImportModal()
}

function onImportDrop(event: DragEvent) {
  // Handle locally so dashboard does not auto-parse without a provider.
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  const name = file.name.toLowerCase()
  if (name.endsWith('.json') || name.endsWith('.zip')) {
    emit('import-file', file)
    return
  }
  openImportModal(file)
}
</script>
