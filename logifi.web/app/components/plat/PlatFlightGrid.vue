<template>
  <div class="space-y-3">
    <div class="hidden md:block">
      <div
        class="overflow-x-auto rounded-xl border"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-200'"
      >
        <table class="min-w-[1100px] w-full border-collapse text-sm">
          <thead :class="isDarkMode ? 'bg-gray-900 text-gray-300' : 'bg-gray-50 text-gray-600'">
            <tr>
              <th v-for="col in columns" :key="col.key" class="px-2 py-2 text-left font-medium">{{ col.label }}</th>
              <th class="px-2 py-2 text-left font-medium"> </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, idx) in rows" :key="idx" :class="isDarkMode ? 'border-t border-gray-700' : 'border-t border-gray-200'">
              <td v-for="col in columns" :key="col.key" class="px-1 py-1">
                <input
                  :id="`plat-grid-${col.key}-${idx}`"
                  v-model="row[col.key]"
                  :aria-label="`${col.label} row ${idx + 1}`"
                  :class="[inputClass, low(col.confidence) ? 'border-amber-500' : '']"
                >
              </td>
              <td class="px-1 py-1">
                <button type="button" :class="btnClass" @click="removeRow(idx)">Remove</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="space-y-3 md:hidden">
      <div
        v-for="(row, idx) in rows"
        :key="idx"
        class="rounded-xl border p-3"
        :class="isDarkMode ? 'border-gray-700 bg-gray-900' : 'border-gray-200 bg-white'"
      >
        <div class="mb-2 flex items-center justify-between">
          <p class="text-sm font-medium">Flight {{ idx + 1 }}</p>
          <button type="button" :class="btnClass" @click="removeRow(idx)">Remove</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label v-for="col in columns" :key="col.key" class="block space-y-1" :class="col.key === 'remarks' ? 'col-span-2' : ''">
            <span class="text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">{{ col.label }}</span>
            <input
              :id="`plat-card-${col.key}-${idx}`"
              v-model="row[col.key]"
              :class="[inputClass, low(col.confidence) ? 'border-amber-500' : '']"
            >
          </label>
        </div>
      </div>
    </div>

    <button type="button" :class="btnClass" @click="rows.push(emptyPlatEditorRow())">Add row</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { emptyPlatEditorRow, type PlatEditorRow } from '~/utils/platOpsView'

const props = defineProps<{
  rows: PlatEditorRow[]
  confidence: Record<string, unknown> | null
  isDarkMode: boolean
}>()

const columns: Array<{ key: keyof PlatEditorRow; label: string; confidence: string }> = [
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

const inputClass = computed(() =>
  [
    'min-h-11 w-full min-w-20 rounded-lg border px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-gray-600 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)

const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-gray-600 bg-gray-800 text-gray-200 hover:bg-gray-700'
      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)

function low(field: string): boolean {
  const value = props.confidence?.[field]
  return typeof value === 'number' && value < 0.7
}

function removeRow(index: number) {
  props.rows.splice(index, 1)
}
</script>
