<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-end gap-2">
      <label class="min-w-40 flex-1 space-y-1">
        <span class="text-sm">Layout name</span>
        <input v-model="draft.name" :class="inputClass">
      </label>
      <label class="min-w-32 space-y-1">
        <span class="text-sm">Page layout</span>
        <select v-model="draft.layout" :class="inputClass">
          <option value="two-page">Two-page</option>
          <option value="single">Single page</option>
        </select>
      </label>
      <label class="w-24 space-y-1">
        <span class="text-sm">Rows</span>
        <input v-model.number="draft.defaultRowCount" :class="inputClass" type="number" min="1" max="100">
      </label>
      <label v-if="draft.layout === 'two-page'" class="w-36 space-y-1">
        <span class="text-sm">Columns on left</span>
        <input
          v-model.number="draft.splitIndex"
          :class="inputClass"
          type="number"
          min="1"
          :max="Math.max(1, draft.columns.length - 1)"
        >
      </label>
    </div>

    <div class="flex flex-wrap gap-2">
      <button type="button" :class="btnClass" @click="applyStandardPreset">Standard two-page</button>
      <button type="button" :class="btnClass" @click="addColumn">Add column</button>
    </div>

    <div class="space-y-2">
      <div
        v-for="(column, index) in draft.columns"
        :key="column.id"
        class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
      >
        <input v-model="column.label" :class="inputClass" :aria-label="`Column ${index + 1} label`">
        <select v-model="column.fieldKey" :class="inputClass" :aria-label="`Column ${index + 1} field`">
          <option value="">Unmapped</option>
          <option v-for="field in fieldOptions" :key="field.fieldKey" :value="field.fieldKey">
            {{ field.label }}
          </option>
        </select>
        <button type="button" :class="btnClass" :disabled="draft.columns.length <= 1" @click="removeColumn(index)">
          Remove
        </button>
      </div>
    </div>

    <button type="button" :class="primaryClass" :disabled="saving" @click="$emit('save', snapshot())">
      Save layout
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import {
  DEFAULT_BUILDER_COLUMNS,
  DIGIFI_SCAN_FIELD_CHECKLIST,
  type BuilderLayout,
  type BuilderTemplateColumn,
} from '~/utils/logbookBuilderTypes'
import type { LogbookColumnKey } from '~/utils/logbookTypes'

export type PlatLayoutDraft = {
  name: string
  layout: BuilderLayout
  splitIndex: number | null
  defaultRowCount: number
  columns: BuilderTemplateColumn[]
}

const props = defineProps<{
  modelValue: PlatLayoutDraft | null
  isDarkMode: boolean
  saving: boolean
}>()

defineEmits<{
  save: [layout: PlatLayoutDraft]
}>()

const fieldOptions = DIGIFI_SCAN_FIELD_CHECKLIST

function standardLayout(): PlatLayoutDraft {
  return {
    name: 'Standard two-page',
    layout: 'two-page',
    splitIndex: 4,
    defaultRowCount: 12,
    columns: DEFAULT_BUILDER_COLUMNS.map((column, index) => ({
      id: `col-${index + 1}`,
      fieldKey: column.fieldKey,
      label: column.label,
      order: column.order,
      width: column.width,
    })),
  }
}

const draft = reactive<PlatLayoutDraft>(props.modelValue ? cloneLayout(props.modelValue) : standardLayout())

watch(
  () => props.modelValue,
  (value) => {
    const next = value ? cloneLayout(value) : standardLayout()
    draft.name = next.name
    draft.layout = next.layout
    draft.splitIndex = next.splitIndex
    draft.defaultRowCount = next.defaultRowCount
    draft.columns = next.columns
  }
)

function cloneLayout(value: PlatLayoutDraft): PlatLayoutDraft {
  return {
    name: value.name,
    layout: value.layout,
    splitIndex: value.splitIndex,
    defaultRowCount: value.defaultRowCount,
    columns: value.columns.map((column, index) => ({
      ...column,
      order: index,
      fieldKey: (column.fieldKey ?? null) as LogbookColumnKey | null,
    })),
  }
}

function snapshot(): PlatLayoutDraft {
  return cloneLayout(draft)
}

function applyStandardPreset() {
  const next = standardLayout()
  draft.name = next.name
  draft.layout = next.layout
  draft.splitIndex = next.splitIndex
  draft.defaultRowCount = next.defaultRowCount
  draft.columns = next.columns
}

function addColumn() {
  draft.columns.push({
    id: `col-${Date.now()}`,
    fieldKey: null,
    label: 'Column',
    order: draft.columns.length,
  })
}

function removeColumn(index: number) {
  if (draft.columns.length <= 1) return
  draft.columns.splice(index, 1)
}

const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    props.isDarkMode
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const primaryClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60'
</script>
