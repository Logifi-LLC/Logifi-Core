<template>
  <div class="space-y-3" data-testid="logbook-export-buttons">
    <p v-if="disabled" class="px-4 text-xs" :class="helper">
      Add flights to your logbook before exporting.
    </p>
    <template v-else>
      <div
        v-for="spec in LOGBOOK_EXPORT_BUTTON_SPECS"
        :key="spec.format"
        class="border-t px-4 py-3 first:border-t-0"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'"
      >
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0">
            <p class="text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">
              {{ spec.label }}
            </p>
            <p class="mt-0.5 text-xs leading-snug" :class="helper">
              {{ spec.importHint }}
            </p>
          </div>
          <button
            type="button"
            class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-50"
            :class="isDarkMode ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-blue-600 text-white hover:bg-blue-700'"
            :disabled="busy"
            @click="onDownload(spec.format)"
          >
            Download
          </button>
        </div>
      </div>

      <div
        class="border-t px-4 py-3"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'"
      >
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p class="text-sm font-medium" :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'">
              Download all
            </p>
            <p class="mt-0.5 text-xs" :class="helper">
              ZIP with every export format below plus totals summary HTML.
            </p>
          </div>
          <button
            type="button"
            class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border px-4 text-sm font-semibold disabled:opacity-50"
            :class="isDarkMode ? 'border-gray-600 text-gray-100 hover:bg-gray-800' : 'border-gray-300 text-gray-900 hover:bg-gray-50'"
            :disabled="busy"
            @click="onDownload('zip-all')"
          >
            ZIP
          </button>
        </div>
      </div>

      <div class="border-t px-4 py-3" :class="isDarkMode ? 'border-gray-700' : 'border-gray-100'">
        <NuxtLink
          to="/logbook-export-totals"
          class="flex min-h-11 items-center justify-between text-sm font-medium"
          :class="isDarkMode ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'"
          @click="$emit('navigate')"
        >
          <span>Totals summary (printable)</span>
          <Icon name="ri:printer-line" size="18" />
        </NuxtLink>
        <p class="mt-0.5 text-xs" :class="helper">
          Paper-style totals by category, class, and aircraft type.
        </p>
      </div>

      <p
        v-if="error"
        class="px-4 text-xs font-medium text-red-600 dark:text-red-400"
        role="alert"
      >
        {{ error }}
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  LOGBOOK_EXPORT_BUTTON_SPECS,
  type LogbookExportFormatId,
} from '../../../shared/logbookExport'
import { useLogbookExportDownload } from '~/composables/useLogbookExportDownload'
import { useSettingsClasses } from '~/components/settings/useSettingsClasses'
import type { LogEntry } from '~/utils/logbookTypes'

const props = withDefaults(
  defineProps<{
    isDarkMode: boolean
    entries?: LogEntry[]
    entryCount?: number
    pilotUserId?: string
    preferServer?: boolean
  }>(),
  {
    entries: undefined,
    entryCount: undefined,
    pilotUserId: undefined,
    preferServer: false,
  },
)

defineEmits<{ navigate: [] }>()

const disabled = computed(() => {
  const count = props.entryCount ?? props.entries?.length ?? 0
  return count <= 0
})

const { helper } = useSettingsClasses(computed(() => props.isDarkMode))

const { busy, error, downloadFormat } = useLogbookExportDownload({
  entries: () => props.entries ?? [],
  pilotUserId: () => props.pilotUserId,
  preferServer: () => props.preferServer,
})

function onDownload(format: LogbookExportFormatId) {
  void downloadFormat(format)
}
</script>