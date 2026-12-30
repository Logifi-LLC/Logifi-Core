import { ref, unref } from 'vue'
import { supabase } from '~/lib/supabase'
import { useAuth } from '~/composables/useAuth'
import { useToast } from '~/composables/useToast'
import { gridToEntries } from '~/composables/useLogbookBuilderImport'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { saveClientFile } from '~/utils/clientFileSave'
import {
  buildDigifiExportFile,
  digifiDestinationOption,
  isDigifiFileDestination,
  type DigifiDestination,
} from '~/utils/digifiDestinations'
import type { LogEntry } from '~/utils/logbookTypes'
import {
  openLogTenHandoffUrl,
  triggerLogTenHandoff,
  type LogTenHandoffBatch,
} from '~/utils/logtenHandoff'

/** Hands reviewed flights to a logbook other than Logifi. Nothing is written to `log_entries`. */
export function useDigifiSend(grid: ReturnType<typeof useLogbookBuilderGrid>) {
  const { isAuthenticated, user } = useAuth()
  const { showToast } = useToast()

  const sending = ref(false)
  /** The page reached its destination, so it is safe to offer the next scan. */
  const sent = ref(false)
  const logTenBatches = ref<LogTenHandoffBatch[] | null>(null)
  const logTenBatchIndex = ref(0)

  function reviewedEntries(): LogEntry[] {
    return gridToEntries({
      columns: grid.columns.value,
      rows: grid.rows.value,
      defaultRole: grid.defaultImportRole?.value ?? 'PIC',
      defaultYear: unref(grid.defaultYear) ?? null,
      tailIndex: undefined,
      exactImportDurations: true,
    })
  }

  async function persistLearning(): Promise<void> {
    if (!isAuthenticated.value || !user.value) return
    const userId = user.value.id
    try {
      const { data: profile } = await (supabase as any)
        .from('user_profiles')
        .select('digifi_learning_opt_in')
        .eq('id', userId)
        .single()

      // Null means opted in: learning is on until the pilot turns it off.
      if (!(profile?.digifi_learning_opt_in ?? true)) return

      const { persistDigifiCorrectionFeedback } = await import('~/composables/useLogbookBuilderImport')
      const { persistDigifiVocabulary } = await import('~/composables/useDigifiVocabulary')
      await persistDigifiCorrectionFeedback(grid, userId)
      await persistDigifiVocabulary(grid, userId)
    } catch (error) {
      console.warn('[digifi] failed to persist learning data before sending', error)
    }
  }

  function resetSend() {
    sent.value = false
    dismissLogTenBatches()
  }

  /** Throws with a message to show when the flights did not go anywhere. */
  async function sendTo(destination: Exclude<DigifiDestination, 'logifi'>): Promise<void> {
    if (sending.value) return
    sending.value = true
    try {
      const entries = reviewedEntries()
      if (entries.length === 0) throw new Error('No entries to send')

      if (isDigifiFileDestination(destination)) {
        // Save first: iOS only opens the share sheet while the tap still counts.
        const saved = await saveClientFile(buildDigifiExportFile(destination, entries))
        if (!saved) return
        sent.value = true
        showToast(`${digifiDestinationOption(destination)?.label} file ready`, { type: 'success' })
        await persistLearning()
        return
      }

      await persistLearning()
      const result = triggerLogTenHandoff(entries)
      if (!result.success) {
        if (result.batches && result.batches.length > 1) {
          logTenBatches.value = result.batches
          logTenBatchIndex.value = 0
          return
        }
        throw new Error(result.error || 'Failed to send to LogTen')
      }
      sent.value = true
      showToast('Opened LogTen Pro', { type: 'success' })
    } finally {
      sending.value = false
    }
  }

  function sendLogTenBatch() {
    const batch = logTenBatches.value?.[logTenBatchIndex.value]
    if (!batch || !logTenBatches.value) return
    openLogTenHandoffUrl(batch.url)
    showToast('Opened LogTen Pro', { type: 'success' })
    if (logTenBatchIndex.value + 1 >= logTenBatches.value.length) {
      dismissLogTenBatches()
      sent.value = true
    } else {
      logTenBatchIndex.value += 1
    }
  }

  function dismissLogTenBatches() {
    logTenBatches.value = null
    logTenBatchIndex.value = 0
  }

  return {
    sending,
    sent,
    logTenBatches,
    logTenBatchIndex,
    reviewedEntries,
    resetSend,
    sendTo,
    sendLogTenBatch,
    dismissLogTenBatches,
  }
}
