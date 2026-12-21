<script setup lang="ts">
import { inject, ref, computed, unref } from 'vue'
import { useRoute } from 'vue-router'
import { formatBuilderValidationErrors } from '~/utils/builderValidationMessages'
import { useLogbookBuilderTemplateMatch } from '~/composables/useLogbookBuilderTemplateMatch'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import type { ValidateOnlyResult, ColumnTotalRow } from '~/composables/useLogbookBuilderImport'
import { formatColumnTotal } from '~/composables/useLogbookBuilderImport'
import {
  addBuilderColumnTotals,
  liveBuilderColumnTotals,
} from '~/utils/platBuilderTotals'
import { useTheme } from '~/composables/useTheme'
import { useToast } from '~/composables/useToast'
import { useAuth } from '~/composables/useAuth'
import { supabase } from '~/lib/supabase'
import { gridToEntries } from '~/composables/useLogbookBuilderImport'
import { triggerLogTenHandoff, copyToClipboard, buildLogTenPackage } from '~/utils/logtenHandoff'
import { digifiImportSucceeded } from '~/utils/digifiNextPage'

const props = withDefaults(defineProps<{
  platMode?: boolean
  platConfirmLabel?: string
  priorTotals?: ColumnTotalRow[] | null
}>(), {
  platMode: false,
  platConfirmLabel: 'Confirm Spread & Next',
  priorTotals: null,
})
const emit = defineEmits<{
  'plat-confirm': []
}>()

const grid = inject<ReturnType<typeof useLogbookBuilderGrid>>('logbookBuilderGrid')
if (!grid) throw new Error('LogbookBuilderValidateBar must be used inside a page that provides logbookBuilderGrid')

const preferredSink = inject<Ref<'logten' | 'logifi' | null>>('digifiPreferredSink', ref(null))
const startDigifiNextPage = inject<(() => void | Promise<void>) | null>('startDigifiNextPage', null)

const route = useRoute()
const isDigifiMode = computed(() => route.query.digifi === 'open')

const { isDark } = useTheme()
const { showToast } = useToast()
const { isAuthenticated, user } = useAuth()

const { showSaveTemplate } = useLogbookBuilderTemplateMatch()

const validating = ref(false)
const errorLines = ref<string[]>([])
const showConfirm = ref(false)
const confirmResult = ref<{ validRowCount: number; columnTotals: ColumnTotalRow[] } | null>(null)
const importing = ref(false)
const sendingToLogTen = ref(false)
const showLogTenFallback = ref(false)
const logTenFallbackUrl = ref<string>('')
const liveTotals = computed(() =>
  liveBuilderColumnTotals(grid!.visibleColumns.value, grid!.rows.value)
)
const sessionTotals = computed(() =>
  props.priorTotals ? addBuilderColumnTotals(props.priorTotals, liveTotals.value) : []
)
const showSessionTotals = computed(() => props.platMode && props.priorTotals != null)
const sessionTotalRows = computed(() => {
  const liveByKey = new Map(liveTotals.value.map((row) => [row.fieldKey, row]))
  return sessionTotals.value.map((row) => ({
    fieldKey: row.fieldKey,
    label: liveByKey.get(row.fieldKey)?.label || row.label,
    current: liveByKey.get(row.fieldKey) ?? { ...row, total: 0 },
    session: row,
  }))
})

async function handleValidate() {
  validating.value = true
  errorLines.value = []
  showConfirm.value = false
  confirmResult.value = null
  try {
    const { validateOnly } = await import('~/composables/useLogbookBuilderImport')
    const result: ValidateOnlyResult = await validateOnly(grid!)
    if (!result.valid && result.errors.length > 0) {
      errorLines.value = formatBuilderValidationErrors(result.errors)
    } else if (result.valid && result.validRowCount != null && result.columnTotals != null) {
      confirmResult.value = { validRowCount: result.validRowCount, columnTotals: result.columnTotals }
      showConfirm.value = true
    }
  } catch (e: any) {
    errorLines.value = [e?.message ?? 'Validation failed']
  } finally {
    validating.value = false
  }
}

function handleBack() {
  showConfirm.value = false
  confirmResult.value = null
}

async function handlePlatConfirm() {
  if (!confirmResult.value || importing.value) return
  importing.value = true
  errorLines.value = []
  try {
    emit('plat-confirm')
    showConfirm.value = false
    confirmResult.value = null
  } finally {
    importing.value = false
  }
}

async function handleImport() {
  if (props.platMode) return
  if (!confirmResult.value) return
  importing.value = true
  errorLines.value = []
  try {
    const { runValidateAndImport } = await import('~/composables/useLogbookBuilderImport')
    const result = await runValidateAndImport(grid!)
    if (result.errors.length > 0) {
      errorLines.value = formatBuilderValidationErrors(result.errors)
      showConfirm.value = false
      confirmResult.value = null
    } else if (result.imported > 0) {
      showToast('Imported. Your catalog is growing — future Digifi scans will recognize more of your aircraft.', {
        type: 'success',
      })
      await navigateTo('/dashboard')
    }
  } catch (e: any) {
    errorLines.value = [e?.message ?? 'Import failed']
  } finally {
    importing.value = false
  }
}

async function handleImportAndScanNext() {
  if (props.platMode) return
  if (!confirmResult.value || importing.value) return
  importing.value = true
  errorLines.value = []
  try {
    const { runValidateAndImport } = await import('~/composables/useLogbookBuilderImport')
    const result = await runValidateAndImport(grid!)
    if (!digifiImportSucceeded(result)) {
      if (result.errors.length > 0) {
        errorLines.value = formatBuilderValidationErrors(result.errors)
        showConfirm.value = false
        confirmResult.value = null
      }
      return
    }
    showConfirm.value = false
    confirmResult.value = null
    showToast('Imported. Scan the next page.', { type: 'success' })
    try {
      await startDigifiNextPage?.()
    } catch (nextError: any) {
      errorLines.value = [nextError?.message ?? 'Could not open the next scan.']
    }
  } catch (e: any) {
    errorLines.value = [e?.message ?? 'Import failed']
  } finally {
    importing.value = false
  }
}

async function handleSendToLogTen() {
  if (props.platMode) return
  if (!confirmResult.value) return
  sendingToLogTen.value = true
  errorLines.value = []

  try {
    const entries = gridToEntries({
      columns: grid!.columns.value,
      rows: grid!.rows.value,
      defaultRole: grid!.defaultImportRole?.value ?? 'PIC',
      defaultYear: unref((grid as any).defaultYear) ?? null,
      tailIndex: undefined,
    })

    if (entries.length === 0) {
      throw new Error('No entries to send')
    }

    if (isAuthenticated.value && user.value) {
      const { data: profile } = await (supabase as any)
        .from('user_profiles')
        .select('digifi_learning_opt_in')
        .eq('id', user.value.id)
        .single()

      // Treat null/undefined as opted in (default TRUE, opt-out model)
      const isOptedIn = profile?.digifi_learning_opt_in ?? true
      if (isOptedIn) {
        const { persistDigifiCorrectionFeedback } = await import('~/composables/useLogbookBuilderImport')
        const { persistDigifiVocabulary } = await import('~/composables/useDigifiVocabulary')
        try {
          await persistDigifiCorrectionFeedback(grid!, user.value.id)
          await persistDigifiVocabulary(grid!, user.value.id)
        } catch (error) {
          console.warn('[digifi] failed to persist learning data before LogTen handoff', error)
        }
      }
    }

    const result = triggerLogTenHandoff(entries)
    if (!result.success) {
      if (result.tooLarge && result.url) {
        logTenFallbackUrl.value = result.url
        showLogTenFallback.value = true
        return
      }
      throw new Error(result.error || 'Failed to send to LogTen')
    }

    showToast('Opened LogTen Pro with your entries', { type: 'success' })
  } catch (e: any) {
    errorLines.value = [e?.message ?? 'Failed to send to LogTen']
  } finally {
    sendingToLogTen.value = false
  }
}

async function copyLogTenUrl() {
  const copied = await copyToClipboard(logTenFallbackUrl.value)
  if (copied) {
    showToast('LogTen URL copied to clipboard', { type: 'success' })
    showLogTenFallback.value = false
  } else {
    showToast('Failed to copy URL', { type: 'error' })
  }
}

function downloadLogTenPackage() {
  try {
    const entries = gridToEntries({
      columns: grid!.columns.value,
      rows: grid!.rows.value,
      defaultRole: grid!.defaultImportRole?.value ?? 'PIC',
      defaultYear: unref((grid as any).defaultYear) ?? null,
      tailIndex: undefined,
    })
    
    const pkg = buildLogTenPackage(entries)
    const jsonString = JSON.stringify(pkg, null, 2)
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'logten-package.json'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    
    showToast('LogTen package downloaded', { type: 'success' })
    showLogTenFallback.value = false
  } catch (error) {
    showToast('Failed to download package', { type: 'error' })
  }
}
</script>

<template>
  <div
    class="rounded-lg border p-3"
    :class="isDark ? 'border-white/10 bg-gray-900 shadow-md shadow-black/40' : 'border-gray-200 bg-white shadow-sm'"
  >
    <div
      v-if="liveTotals.length"
      class="mb-3 space-y-2 rounded-lg border p-3"
      :class="isDark ? 'border-white/10 bg-gray-950' : 'border-gray-200 bg-gray-50'"
    >
      <p class="text-xs font-semibold uppercase tracking-wider" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
        Running totals
      </p>
      <div v-if="showSessionTotals" class="overflow-x-auto">
        <table data-testid="plat-session-totals" class="w-full text-sm">
          <thead>
            <tr :class="isDark ? 'text-gray-400' : 'text-gray-500'">
              <th class="py-1 pr-3 text-left font-medium"> </th>
              <th class="py-1 px-3 text-right font-medium">This spread</th>
              <th class="py-1 pl-3 text-right font-medium">Running session total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in sessionTotalRows" :key="row.fieldKey">
              <td class="py-1 pr-3">{{ row.label }}</td>
              <td class="py-1 px-3 text-right font-mono tabular-nums">{{ formatColumnTotal(row.current) }}</td>
              <td class="py-1 pl-3 text-right font-mono tabular-nums">{{ formatColumnTotal(row.session) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul v-else class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li v-for="row in liveTotals" :key="row.fieldKey" class="flex gap-2">
          <span :class="isDark ? 'text-gray-400' : 'text-gray-500'">{{ row.label }}</span>
          <span class="font-mono tabular-nums">{{ formatColumnTotal(row) }}</span>
        </li>
      </ul>
    </div>
    <template v-if="!showConfirm">
      <div class="flex flex-wrap items-center gap-4">
        <button
          type="button"
          class="min-h-[44px] rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          :disabled="validating"
          @click="handleValidate"
        >
          {{ validating ? 'Validating…' : 'Validate' }}
        </button>
        <button
          v-if="showSaveTemplate && !platMode"
          type="button"
          class="min-h-[44px] rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
          @click="grid.openSaveTemplate.value?.()"
        >
          Save Template
        </button>
        <div v-if="errorLines.length" class="min-w-0 flex-1 space-y-1" role="alert">
          <p
            v-for="(line, index) in errorLines"
            :key="index"
            class="text-sm text-red-600 dark:text-red-400"
          >
            {{ line }}
          </p>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="space-y-4">
        <p class="text-sm font-medium text-gray-900 dark:text-white">
          {{ platMode
            ? `${confirmResult?.validRowCount ?? 0} row(s) will be saved to this spread.`
            : `${confirmResult?.validRowCount ?? 0} row(s) will be imported.` }}
        </p>
        <div v-if="confirmResult?.columnTotals?.length" class="rounded border border-gray-200 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/5 dark:shadow-sm dark:shadow-black/20">
          <p class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Column totals</p>
          <ul class="space-y-1 text-sm text-gray-800 dark:text-gray-200">
            <li v-for="row in confirmResult.columnTotals" :key="row.fieldKey" class="flex justify-between gap-4">
              <span>{{ row.label }}</span>
              <span class="font-mono tabular-nums">{{ formatColumnTotal(row) }}</span>
            </li>
          </ul>
        </div>
        <div v-if="platMode" class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            class="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10 dark:shadow-sm dark:shadow-black/20"
            @click="handleBack"
          >
            Back
          </button>
          <button
            type="button"
            data-testid="plat-confirm-spread"
            class="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            :disabled="importing"
            @click="handlePlatConfirm"
          >
            {{ importing ? 'Saving…' : platConfirmLabel }}
          </button>
        </div>

        <!-- Digifi mode: sink choices (emphasize preferred) -->
        <div v-else-if="isDigifiMode" class="space-y-3">
          <p class="text-sm font-medium" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
            {{ preferredSink === 'logten' ? 'Send to LogTen Pro' : preferredSink === 'logifi' ? 'Import to Logifi' : 'Where do you want to send these entries?' }}
          </p>
          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              class="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10 dark:shadow-sm dark:shadow-black/20"
              @click="handleBack"
            >
              Back
            </button>

            <!-- LogTen button (primary if preferred) -->
            <button
              v-if="preferredSink === 'logten' || !preferredSink"
              type="button"
              class="rounded px-4 py-2 text-sm font-medium disabled:opacity-50 shadow-sm font-semibold"
              :class="[
                preferredSink === 'logten'
                  ? isDark
                    ? 'bg-orange-600 text-white hover:bg-orange-700 border border-orange-600'
                    : 'bg-orange-600 text-white hover:bg-orange-700 border border-orange-600'
                  : isDark
                    ? 'border border-orange-500/40 bg-orange-600/20 text-orange-300 hover:bg-orange-600/30'
                    : 'border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100'
              ]"
              :disabled="sendingToLogTen"
              @click="handleSendToLogTen"
            >
              {{ sendingToLogTen ? 'Sending…' : 'Send to LogTen Pro' }}
            </button>

            <!-- Logifi button (primary if preferred) -->
            <button
              v-if="preferredSink === 'logifi' || !preferredSink"
              type="button"
              class="rounded px-4 py-2 text-sm font-medium disabled:opacity-50 shadow-sm font-semibold"
              :class="[
                preferredSink === 'logifi'
                  ? isDark
                    ? 'bg-blue-600 text-white hover:bg-blue-700 border border-blue-600'
                    : 'bg-blue-600 text-white hover:bg-blue-700 border border-blue-600'
                  : isDark
                    ? 'border border-blue-500/40 bg-blue-600/20 text-blue-300 hover:bg-blue-600/30'
                    : 'border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
              ]"
              :disabled="importing"
              @click="handleImport"
            >
              {{ importing ? 'Importing…' : 'Import to Logifi' }}
            </button>

            <!-- Alternative option (smaller, if preference is set) -->
            <button
              v-if="preferredSink === 'logten'"
              type="button"
              class="min-h-[44px] rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
              :class="[
                isDark
                  ? 'border-blue-500/30 bg-blue-600/10 text-blue-300 hover:bg-blue-600/20'
                  : 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
              ]"
              :disabled="importing"
              @click="handleImport"
            >
              Or import to Logifi
            </button>

            <button
              v-if="preferredSink === 'logifi'"
              type="button"
              class="min-h-[44px] rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
              :class="[
                isDark
                  ? 'border-orange-500/30 bg-orange-600/10 text-orange-300 hover:bg-orange-600/20'
                  : 'border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100'
              ]"
              :disabled="sendingToLogTen"
              @click="handleSendToLogTen"
            >
              Or send to LogTen Pro
            </button>
            <button
              type="button"
              data-testid="import-and-scan-next"
              class="rounded px-4 py-2 text-sm font-medium disabled:opacity-50 shadow-sm border"
              :class="isDark
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-300 hover:bg-blue-600/30'
                : 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'"
              :disabled="importing"
              @click="handleImportAndScanNext"
            >
              {{ importing ? 'Importing…' : 'Import and Scan Next Page' }}
            </button>
          </div>
        </div>

        <!-- Non-Digifi mode: original layout -->
        <div v-else class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            class="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10 dark:shadow-sm dark:shadow-black/20"
            @click="handleBack"
          >
            Back
          </button>
          <button
            type="button"
            class="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            :disabled="importing"
            @click="handleImport"
          >
            {{ importing ? 'Importing…' : 'Import' }}
          </button>
          <button
            type="button"
            data-testid="import-and-scan-next"
            class="rounded border border-green-700 bg-white px-4 py-2 text-sm font-medium text-green-800 hover:bg-green-50 disabled:opacity-50 dark:border-green-500/40 dark:bg-green-500/10 dark:text-green-200 dark:hover:bg-green-500/20"
            :disabled="importing"
            @click="handleImportAndScanNext"
          >
            {{ importing ? 'Importing…' : 'Import and Scan Next Page' }}
          </button>
          <button
            type="button"
            class="rounded border border-blue-300 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
            :disabled="sendingToLogTen"
            @click="handleSendToLogTen"
          >
            {{ sendingToLogTen ? 'Sending…' : 'Send to LogTen Pro' }}
          </button>
        </div>
        <div v-if="errorLines.length" class="space-y-1" role="alert">
          <p
            v-for="(line, index) in errorLines"
            :key="index"
            class="text-sm text-red-600 dark:text-red-400"
          >
            {{ line }}
          </p>
        </div>
      </div>
    </template>

    <Teleport to="body">
      <Transition
        enter-active-class="transition-opacity duration-200 ease-out"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="transition-opacity duration-150 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="showLogTenFallback"
          class="fixed inset-0 z-[9999] flex items-center justify-center p-4 font-quicksand"
          :class="isDark ? 'bg-black/70' : 'bg-black/50'"
          @click.self="showLogTenFallback = false"
        >
          <div
            class="relative w-full max-w-md rounded-2xl border shadow-2xl p-6"
            :class="isDark ? 'bg-gray-900 border-white/10' : 'bg-white border-gray-200'"
          >
            <h2 class="text-lg font-bold mb-2" :class="isDark ? 'text-white' : 'text-gray-900'">
              Payload Too Large
            </h2>
            <p class="text-sm mb-4" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
              The LogTen URL is too long to open directly. Copy the URL or download the JSON package and use LogTen's import feature.
            </p>
            <div class="flex gap-3">
              <button
                type="button"
                class="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors"
                :class="
                  isDark
                    ? 'bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300'
                    : 'bg-gray-100 hover:bg-gray-200 border border-gray-200 text-gray-700'
                "
                @click="showLogTenFallback = false"
              >
                Cancel
              </button>
              <button
                type="button"
                class="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors text-white"
                :class="
                  isDark
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                "
                @click="copyLogTenUrl"
              >
                Copy URL
              </button>
              <button
                type="button"
                class="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors text-white"
                :class="
                  isDark
                    ? 'bg-green-600 hover:bg-green-700'
                    : 'bg-green-600 hover:bg-green-700'
                "
                @click="downloadLogTenPackage"
              >
                Download JSON
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
button {
  min-height: 44px;
}
button:focus-visible {
  outline: 2px solid #3b82f6;
  outline-offset: 2px;
}
</style>
