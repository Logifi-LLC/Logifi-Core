<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { prefillBuilderTemplateName, saveLogbookBuilderTemplate } from '~/composables/useLogbookBuilderLastTemplate'
import { useLogbookBuilderTemplateMatch } from '~/composables/useLogbookBuilderTemplateMatch'
import { formatBuilderValidationErrors } from '~/utils/builderValidationMessages'
import type { Ref } from 'vue'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import type { ColumnTotalRow, ValidateOnlyResult } from '~/composables/useLogbookBuilderImport'
import { formatColumnTotal } from '~/composables/useLogbookBuilderImport'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { useToast } from '~/composables/useToast'
import { useDigifiSend } from '~/composables/useDigifiSend'
import { DIGIFI_DESTINATIONS, digifiDestinationOption, type DigifiDestination } from '~/utils/digifiDestinations'
import { digifiImportSucceeded } from '~/utils/digifiNextPage'

const grid = inject<ReturnType<typeof useLogbookBuilderGrid>>('logbookBuilderGrid')
if (!grid) throw new Error('DigifiMobileValidateBar requires logbookBuilderGrid')

const { isDark: isDarkMode } = useTheme()

const preferredSink = inject<Ref<DigifiDestination | null>>('digifiPreferredSink', ref(null))
const startDigifiNextPage = inject<(() => void | Promise<void>) | null>('startDigifiNextPage', null)
const { showToast } = useToast()
const { isAuthenticated, user } = useAuth()

const { showSaveTemplate } = useLogbookBuilderTemplateMatch()
const namingTemplate = ref(false)
const templateName = ref('')
const savingTemplate = ref(false)

const validating = ref(false)
const importing = ref(false)
const {
  sending,
  sent,
  logTenBatches,
  logTenBatchIndex,
  resetSend,
  sendTo,
  sendLogTenBatch,
  dismissLogTenBatches,
} = useDigifiSend(grid)
const busy = computed(() => importing.value || sending.value)
const primaryDestination = computed(() => digifiDestinationOption(preferredSink.value ?? 'logifi')!)
const otherDestinations = computed(() =>
  DIGIFI_DESTINATIONS.filter((option) => option.id !== primaryDestination.value.id)
)
const errorLines = ref<string[]>([])
const showSummary = ref(false)
const summaryResult = ref<{ validRowCount: number; columnTotals: ColumnTotalRow[] } | null>(null)

function clearSummary() {
  showSummary.value = false
  summaryResult.value = null
  resetSend()
}

async function beginNamingTemplate() {
  if (!isAuthenticated.value || !user.value) {
    showToast('Please sign in to save a template.', { type: 'info' })
    return
  }
  templateName.value = await prefillBuilderTemplateName(grid!, user.value.id)
  namingTemplate.value = true
}

async function saveNamedTemplate() {
  const name = templateName.value.trim()
  if (!user.value) {
    showToast('Please sign in to save a template.', { type: 'info' })
    return
  }
  if (!name) return
  savingTemplate.value = true
  const result = await saveLogbookBuilderTemplate(grid!, user.value.id, name)
  savingTemplate.value = false
  if ('error' in result) {
    errorLines.value = [result.error]
    return
  }
  templateName.value = ''
  namingTemplate.value = false
  showToast(result.updated ? 'Template updated' : 'Template saved', { type: 'success' })
}

async function handleValidate() {
  validating.value = true
  errorLines.value = []
  clearSummary()
  try {
    const { validateOnly } = await import('~/composables/useLogbookBuilderImport')
    const result: ValidateOnlyResult = await validateOnly(grid!)
    if (!result.valid && result.errors.length > 0) {
      errorLines.value = formatBuilderValidationErrors(result.errors)
      return
    }
    if (result.valid && result.validRowCount != null && result.columnTotals != null) {
      summaryResult.value = {
        validRowCount: result.validRowCount,
        columnTotals: result.columnTotals,
      }
      showSummary.value = true
    }
  } catch (error: unknown) {
    errorLines.value = [error instanceof Error ? error.message : 'Validation failed']
  } finally {
    validating.value = false
  }
}

async function handleImport() {
  if (!summaryResult.value) return
  importing.value = true
  errorLines.value = []
  try {
    const { runValidateAndImport } = await import('~/composables/useLogbookBuilderImport')
    const result = await runValidateAndImport(grid!)
    if (result.errors.length > 0) {
      errorLines.value = formatBuilderValidationErrors(result.errors)
      clearSummary()
      return
    }
    if (result.imported > 0) {
      showToast('Imported.', { type: 'success' })
      await navigateTo('/dashboard')
    }
  } catch (error: unknown) {
    errorLines.value = [error instanceof Error ? error.message : 'Import failed']
  } finally {
    importing.value = false
  }
}

async function handleImportAndScanNext() {
  if (!summaryResult.value || importing.value) return
  importing.value = true
  errorLines.value = []
  try {
    const { runValidateAndImport } = await import('~/composables/useLogbookBuilderImport')
    const result = await runValidateAndImport(grid!)
    if (!digifiImportSucceeded(result)) {
      if (result.errors.length > 0) {
        errorLines.value = formatBuilderValidationErrors(result.errors)
        clearSummary()
      }
      return
    }
    clearSummary()
    showToast('Imported. Scan the next page.', { type: 'success' })
    try {
      await startDigifiNextPage?.()
    } catch (nextError: unknown) {
      errorLines.value = [nextError instanceof Error ? nextError.message : 'Could not open the next scan.']
    }
  } catch (error: unknown) {
    errorLines.value = [error instanceof Error ? error.message : 'Import failed']
  } finally {
    importing.value = false
  }
}

async function handleSend(destination: Exclude<DigifiDestination, 'logifi'>) {
  if (!summaryResult.value) return
  errorLines.value = []
  try {
    await sendTo(destination)
  } catch (error: unknown) {
    errorLines.value = [error instanceof Error ? error.message : 'Could not send these flights.']
  }
}

function handleDestination(destination: DigifiDestination) {
  return destination === 'logifi' ? handleImport() : handleSend(destination)
}

async function handleScanNext() {
  clearSummary()
  try {
    await startDigifiNextPage?.()
  } catch (error: unknown) {
    errorLines.value = [error instanceof Error ? error.message : 'Could not open the next scan.']
  }
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-if="showSummary && summaryResult"
      class="rounded-2xl border px-4 py-3 space-y-3"
      :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
      role="region"
      aria-label="Validation summary"
    >
      <p :class="['text-sm font-semibold', isDarkMode ? 'text-gray-100' : 'text-gray-900']">
        {{ summaryResult.validRowCount }} row(s) ready.
      </p>
      <div v-if="summaryResult.columnTotals.length">
        <p :class="['text-[11px] font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-500' : 'text-gray-400']">
          Column totals
        </p>
        <ul class="mt-1 space-y-1">
          <li
            v-for="row in summaryResult.columnTotals"
            :key="`${row.fieldKey}-${row.label}`"
            class="flex justify-between gap-3 text-sm"
            :class="isDarkMode ? 'text-gray-200' : 'text-gray-800'"
          >
            <span class="min-w-0 truncate">{{ row.label }}</span>
            <span class="shrink-0 font-mono tabular-nums">{{ formatColumnTotal(row) }}</span>
          </li>
        </ul>
      </div>
    </div>

    <div v-if="errorLines.length" class="space-y-1" role="alert">
      <p
        v-for="(line, index) in errorLines"
        :key="index"
        :class="['text-xs', isDarkMode ? 'text-rose-300' : 'text-rose-600']"
      >
        {{ line }}
      </p>
    </div>

    <div v-if="!showSummary" class="flex gap-2">
      <button
        type="button"
        class="flex-1 min-h-[52px] rounded-2xl border-2 px-3 py-3 text-sm font-semibold disabled:opacity-50"
        :class="
          isDarkMode
            ? 'border-green-400/50 bg-green-500/15 text-green-100'
            : 'border-green-600 bg-green-50 text-green-900'
        "
        :disabled="validating"
        @click="handleValidate"
      >
        {{ validating ? 'Checking…' : 'Validate' }}
      </button>
    </div>

    <div v-if="showSaveTemplate && !showSummary" class="space-y-2">
      <button
        v-if="!namingTemplate"
        type="button"
        class="w-full min-h-[52px] rounded-2xl bg-blue-600 px-3 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
        @click="beginNamingTemplate"
      >
        Save Template
      </button>
      <div v-else class="flex gap-2">
        <input
          v-model="templateName"
          type="text"
          maxlength="40"
          placeholder="Template name"
          class="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm"
          :class="isDarkMode ? 'border-white/15 bg-white/5 text-gray-100' : 'border-gray-300 bg-white text-gray-900'"
          @keydown.enter.prevent="saveNamedTemplate"
        >
        <button
          type="button"
          class="rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          :disabled="savingTemplate || !templateName.trim()"
          @click="saveNamedTemplate"
        >
          {{ savingTemplate ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </div>

    <div v-else class="flex gap-2">
      <button
        type="button"
        class="flex-1 min-h-[52px] rounded-2xl border-2 px-3 py-3 text-sm font-semibold"
        :class="
          isDarkMode
            ? 'border-white/15 bg-white/5 text-gray-100'
            : 'border-gray-300 bg-white text-gray-900 shadow-sm'
        "
        @click="clearSummary"
      >
        Back to edit
      </button>
      <button
        type="button"
        class="flex-1 min-h-[52px] rounded-2xl bg-green-600 px-3 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-40"
        :disabled="busy"
        data-testid="digifi-send-primary"
        @click="handleDestination(primaryDestination.id)"
      >
        {{ importing ? 'Importing…' : sending ? 'Sending…' : primaryDestination.action }}
      </button>
    </div>
    <button
      v-if="showSummary && primaryDestination.id === 'logifi'"
      type="button"
      data-testid="import-and-scan-next"
      class="w-full min-h-[52px] rounded-2xl border-2 px-3 py-3 text-sm font-semibold disabled:opacity-40"
      :class="
        isDarkMode
          ? 'border-green-400/50 bg-green-500/10 text-green-100'
          : 'border-green-700 bg-white text-green-900'
      "
      :disabled="busy"
      @click="handleImportAndScanNext"
    >
      {{ importing ? 'Importing…' : 'Import and Scan Next Page' }}
    </button>
    <button
      v-if="showSummary && sent"
      type="button"
      data-testid="scan-next-page"
      class="w-full min-h-[52px] rounded-2xl border-2 px-3 py-3 text-sm font-semibold"
      :class="
        isDarkMode
          ? 'border-green-400/50 bg-green-500/10 text-green-100'
          : 'border-green-700 bg-white text-green-900'
      "
      @click="handleScanNext"
    >
      Scan Next Page
    </button>
    <div
      v-if="logTenBatches && logTenBatches.length > 1 && showSummary"
      class="rounded-2xl border px-4 py-3 space-y-2"
      :class="isDarkMode ? 'border-orange-400/40 bg-orange-500/10' : 'border-orange-200 bg-orange-50'"
    >
      <p class="text-xs" :class="isDarkMode ? 'text-orange-100' : 'text-orange-900'">
        Split into {{ logTenBatches.length }} batches. Tap each to open LogTen Pro.
      </p>
      <button
        type="button"
        class="w-full min-h-[52px] rounded-2xl bg-orange-600 px-3 py-3 text-sm font-semibold text-white"
        @click="sendLogTenBatch"
      >
        Send batch {{ logTenBatchIndex + 1 }} of {{ logTenBatches.length }}
      </button>
      <button
        type="button"
        class="w-full min-h-[44px] rounded-xl border text-xs font-semibold"
        :class="isDarkMode ? 'border-white/15 text-gray-200' : 'border-gray-300 text-gray-700'"
        @click="dismissLogTenBatches"
      >
        Dismiss
      </button>
    </div>
    <template v-if="showSummary && !(logTenBatches && logTenBatches.length > 1)">
      <button
        v-for="option in otherDestinations"
        :key="option.id"
        type="button"
        :data-testid="`digifi-send-${option.id}`"
        class="w-full min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50"
        :class="
          isDarkMode
            ? 'border-orange-400/40 text-orange-200'
            : 'border-orange-400/60 text-orange-700 hover:bg-orange-50'
        "
        :disabled="busy"
        @click="handleDestination(option.id)"
      >
        {{ option.action }}
      </button>
    </template>
  </div>
</template>
