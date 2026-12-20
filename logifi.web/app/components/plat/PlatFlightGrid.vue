<template>
  <div class="space-y-3">
    <div class="hidden md:block">
      <div
        class="max-h-[70vh] overflow-auto border"
        :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
      >
        <table class="min-w-[1180px] w-full border-collapse font-quicksand text-sm">
          <thead
            class="sticky top-0 z-10 border-b"
            :class="isDarkMode ? 'border-white/10 bg-gray-900 text-gray-300' : 'border-gray-200 bg-gray-50 text-gray-700'"
          >
            <tr>
              <th
                v-for="col in columns"
                :key="col.key"
                class="border px-1.5 py-1 text-center text-xs font-semibold"
                :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
              >
                {{ col.label }}
              </th>
              <th
                class="border px-1.5 py-1 text-center text-xs font-semibold"
                :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
              >
                Note
              </th>
              <th
                class="border px-1.5 py-1 text-center text-xs font-semibold"
                :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
              >
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(row, idx) in rows" :key="idx">
              <tr :class="isDarkMode ? 'border-t border-white/10' : 'border-t border-gray-200'">
                <td
                  v-for="col in columns"
                  :key="col.key"
                  class="border px-1 py-1"
                  :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
                >
                  <input
                    :id="`plat-grid-${col.key}-${idx}`"
                    v-model="row[col.key]"
                    :aria-label="`${col.label} row ${idx + 1}`"
                    :class="[inputClass, low(col.confidence) ? 'border-amber-500' : '']"
                  >
                </td>
                <td class="border px-1 py-1" :class="isDarkMode ? 'border-white/10' : 'border-gray-200'">
                  <button
                    type="button"
                    :class="[btnClass, row.note.trim() ? 'border-blue-600 text-blue-600' : '']"
                    :aria-expanded="openNotes[idx] === true"
                    @click="toggleNote(idx)"
                  >
                    {{ row.note.trim() ? 'Note' : 'Add note' }}
                  </button>
                </td>
                <td class="border px-1 py-1" :class="isDarkMode ? 'border-white/10' : 'border-gray-200'">
                  <button type="button" :class="btnClass" @click="removeRow(idx)">Remove</button>
                </td>
              </tr>
              <tr v-if="openNotes[idx] || row.note.trim()">
                <td :colspan="columns.length + 2" class="px-2 py-2">
                  <label class="block space-y-1">
                    <span class="text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">Line note</span>
                    <input
                      v-model="row.note"
                      :class="inputClass"
                      :aria-label="`Line note row ${idx + 1}`"
                    >
                  </label>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>

    <div class="space-y-3 md:hidden">
      <div
        v-for="(row, idx) in rows"
        :key="idx"
        class="rounded-xl border p-3"
        :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <p class="text-sm font-medium">Flight {{ idx + 1 }}</p>
          <button type="button" :class="btnClass" @click="removeRow(idx)">Remove</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label
            v-for="col in columns"
            :key="col.key"
            class="block space-y-1"
            :class="col.key === 'remarks' ? 'col-span-2' : ''"
          >
            <span class="text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">{{ col.label }}</span>
            <input
              :id="`plat-card-${col.key}-${idx}`"
              v-model="row[col.key]"
              :class="[inputClass, low(col.confidence) ? 'border-amber-500' : '']"
            >
          </label>
          <label class="col-span-2 block space-y-1">
            <span class="text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">Line note</span>
            <input v-model="row.note" :class="inputClass" :aria-label="`Line note row ${idx + 1}`">
          </label>
        </div>
      </div>
    </div>

    <button type="button" :class="btnClass" @click="rows.push(emptyPlatEditorRow())">Add row</button>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import { emptyPlatEditorRow, type PlatEditorRow } from '~/utils/platOpsView'

const props = defineProps<{
  rows: PlatEditorRow[]
  confidence: Record<string, unknown> | null
  isDarkMode: boolean
}>()

const columns: Array<{ key: Exclude<keyof PlatEditorRow, 'note'>; label: string; confidence: string }> = [
  { key: 'date', label: 'Date', confidence: 'date' },
  { key: 'aircraft', label: 'Aircraft', confidence: 'aircraft_make_model' },
  { key: 'registration', label: 'Tail', confidence: 'registration' },
  { key: 'departure', label: 'From', confidence: 'departure' },
  { key: 'destination', label: 'To', confidence: 'destination' },
  { key: 'total', label: 'Total', confidence: 'total' },
  { key: 'pic', label: 'PIC', confidence: 'pic' },
  { key: 'sic', label: 'SIC', confidence: 'sic' },
  { key: 'night', label: 'Night', confidence: 'night' },
  { key: 'crossCountry', label: 'XC', confidence: 'cross_country' },
  { key: 'actualInstrument', label: 'Inst', confidence: 'actual_instrument' },
  { key: 'simulatedInstrument', label: 'Sim', confidence: 'simulated_instrument' },
  { key: 'dayLandings', label: 'Day Ldg', confidence: 'day_landings' },
  { key: 'nightLandings', label: 'Night Ldg', confidence: 'night_landings' },
  { key: 'remarks', label: 'Remarks', confidence: 'remarks' },
]

const openNotes = reactive<Record<number, boolean>>({})

const inputClass = computed(() =>
  [
    'min-h-11 w-full min-w-20 rounded-lg border px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)

const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)

function low(field: string): boolean {
  const value = props.confidence?.[field]
  return typeof value === 'number' && value < 0.7
}

function toggleNote(index: number) {
  openNotes[index] = !openNotes[index]
}

function removeRow(index: number) {
  props.rows.splice(index, 1)
}
</script>
