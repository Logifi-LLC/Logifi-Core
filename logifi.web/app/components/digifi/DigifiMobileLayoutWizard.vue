<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { useAuth } from '~/composables/useAuth'
import { supabase } from '~/lib/supabase'
import {
  noteGridTemplateApplied,
  persistLastTemplateId,
} from '~/composables/useLogbookBuilderLastTemplate'
import { useLogbookBuilderTemplateMatch } from '~/composables/useLogbookBuilderTemplateMatch'
import { readLastTemplateId } from '~/utils/logbookBuilderDraft'
import {
  CATEGORY_CLASS_OPTIONS,
  DIGIFI_SCAN_FIELD_CHECKLIST,
  ROLE_OPTIONS,
  type BuilderLayout,
  type BuilderTemplateColumn,
} from '~/utils/logbookBuilderTypes'
import { ACCOUNT_SCOPED_STORAGE_KEYS, getScopedItem, setScopedItem } from '~/utils/userScopedStorage'
import type { LogbookColumnKey } from '~/utils/logbookTypes'
import { useTheme } from '~/composables/useTheme'
import { digifiMobileAccentIdle, digifiMobileAccentSelected } from '~/utils/digifiMobileTheme'

const grid = inject<ReturnType<typeof useLogbookBuilderGrid>>('logbookBuilderGrid')
const { isDark: isDarkMode } = useTheme()
if (!grid) throw new Error('DigifiMobileLayoutWizard requires logbookBuilderGrid')

const { user, isAuthenticated } = useAuth()

const DEFAULT_ROLE_STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.BUILDER_DEFAULT_ROLE

const defaultYearDraft = ref('')
const defaultYearFocused = ref(false)

function syncDefaultYearDraftFromGrid() {
  defaultYearDraft.value = String(grid.defaultYear.value ?? new Date().getFullYear())
}

function commitDefaultYearDraft() {
  const trimmed = defaultYearDraft.value.trim()
  const parsed = trimmed === '' ? NaN : Number.parseInt(trimmed, 10)
  const fallback = new Date().getFullYear()
  const n = Number.isFinite(parsed) ? parsed : fallback
  const clamped = Math.min(2100, Math.max(1900, n))
  grid.defaultYear.value = clamped
  defaultYearDraft.value = String(clamped)
}

function onDefaultYearFocus() {
  defaultYearFocused.value = true
  syncDefaultYearDraftFromGrid()
}

function onDefaultYearBlur() {
  defaultYearFocused.value = false
  commitDefaultYearDraft()
}

watch(
  () => grid.defaultYear.value,
  () => {
    if (!defaultYearFocused.value) syncDefaultYearDraftFromGrid()
  }
)

function onDefaultRoleChange(e: Event) {
  const value = (e.target as HTMLSelectElement).value
  grid.defaultImportRole.value = value
  try {
    const userId = user.value?.id
    if (userId) {
      setScopedItem(DEFAULT_ROLE_STORAGE_KEY, userId, value)
    } else {
      localStorage.setItem(DEFAULT_ROLE_STORAGE_KEY, value)
    }
  } catch (_) {}
}

const props = defineProps<{
  scanning: boolean
  captureLabel: string
  twoPageStep?: 1 | 2 | null
  leftChipLabel?: string
  rightChipLabel?: string
  readyForReview?: boolean
  /** Set when parent finishes async loadLastTemplateIfAny (wizard may mount earlier). */
  templatePreloaded?: boolean
}>()

const { loadTemplateProminent } = useLogbookBuilderTemplateMatch()

const leftChipError = computed(() => props.leftChipLabel === 'Retake')
const rightChipError = computed(() => props.rightChipLabel === 'Retake')

const leftChipActive = computed(() => {
  const label = props.leftChipLabel ?? ''
  return label === 'Scanning…' || label === 'Ready' || label === 'Tap to photo'
})

const rightChipActive = computed(() => {
  const label = props.rightChipLabel ?? ''
  return label === 'Scanning…' || label === 'Ready' || label === 'Tap to photo'
})

const leftZoneBusy = computed(() => props.leftChipLabel === 'Scanning…')
const rightZoneBusy = computed(() => props.rightChipLabel === 'Scanning…')

const leftZoneTappable = computed(() => {
  const label = props.leftChipLabel ?? ''
  return label === 'Tap to photo' || label === 'Ready' || label === 'Retake'
})

const rightZoneTappable = computed(() => {
  const label = props.rightChipLabel ?? ''
  return label === 'Tap to photo' || label === 'Ready' || label === 'Retake'
})

const captureButtonDisabled = computed(() => {
  if (props.readyForReview && props.twoPageStep === null) {
    return selectedFieldKeys.value.size === 0
  }
  if (props.captureLabel === 'Scanning…') {
    return true
  }
  if (props.scanning) {
    const canShootRightWhileLeftScans = props.twoPageStep === 2
    if (!canShootRightWhileLeftScans) return true
  }
  return selectedFieldKeys.value.size === 0
})

const emit = defineEmits<{
  capture: [pageSide?: 'left' | 'right']
  retake: [pageSide: 'left' | 'right']
}>()

const templates = ref<{ id: string; name: string; layout: string; default_row_count: number; columns: BuilderTemplateColumn[]; tags_column_width?: number; default_import_role?: string; two_page_split_index?: number }[]>([])
const selectedTemplateId = ref('')
const templateError = ref<string | null>(null)
const columnsEditorExpanded = ref(true)
/** Avoid re-collapsing after the pilot expands the column editor (e.g. when templates fetch completes). */
let didAutoCollapseColumnsForTemplate = false
const addFieldKey = ref<string>('')
const addCategoryClassValue = ref('')
const customColumnTitle = ref('')

const selectedFieldKeys = computed(() => {
  return new Set(
    grid.visibleColumns.value
      .map((column) => column.fieldKey)
      .filter((key): key is LogbookColumnKey => key != null)
  )
})

function setLayout(value: BuilderLayout) {
  if (grid.layout.value === value) return
  grid.layout.value = value
  if (value === 'two-page' && grid.visibleColumns.value.length > 1) {
    grid.setTwoPageSplitIndex(Math.ceil(grid.visibleColumns.value.length / 2))
  }
  grid.resetDigifiPageState()
}

function collapseColumnEditor() {
  columnsEditorExpanded.value = false
}

function bumpRows(delta: number) {
  const next = Math.min(100, Math.max(1, grid.rowCount.value + delta))
  grid.setRowCount(next)
}

const orderedColumns = computed(() => grid.visibleColumns.value)

const takenCategoryClasses = computed(() => {
  const taken = new Set<string>()
  for (const column of grid.visibleColumns.value) {
    const categoryClassValue = column.categoryClassValue?.trim()
    if (column.fieldKey === 'categoryClass' && categoryClassValue) {
      taken.add(categoryClassValue)
    }
  }
  return taken
})

const availableCategoryClasses = computed(() =>
  CATEGORY_CLASS_OPTIONS.filter((cc) => !takenCategoryClasses.value.has(cc))
)

const availableFieldsToAdd = computed(() =>
  DIGIFI_SCAN_FIELD_CHECKLIST.filter((item) => {
    if (item.fieldKey === 'categoryClass') return availableCategoryClasses.value.length > 0
    return !selectedFieldKeys.value.has(item.fieldKey)
  })
)

function resetAddFieldSelects() {
  addFieldKey.value = ''
  addCategoryClassValue.value = ''
}

function addField(fieldKey: LogbookColumnKey) {
  grid.addColumn(fieldKey)
  resetAddFieldSelects()
  columnsEditorExpanded.value = true
}

function addDayColumn() {
  grid.addColumn(null, { columnKind: 'day', label: 'Day' })
  resetAddFieldSelects()
  columnsEditorExpanded.value = true
}

function addCustomColumn() {
  const title = customColumnTitle.value.trim()
  if (!title) return
  grid.addColumn(null, { columnKind: 'custom', label: title })
  customColumnTitle.value = ''
  resetAddFieldSelects()
  columnsEditorExpanded.value = true
}

function addCategoryClassColumn(categoryClassValue: string) {
  grid.addColumn('categoryClass', { categoryClassValue, label: categoryClassValue })
  resetAddFieldSelects()
  columnsEditorExpanded.value = true
}

function onAddFieldChange() {
  const value = addFieldKey.value
  if (value === 'categoryClass') {
    addCategoryClassValue.value = ''
    return
  }
  addCategoryClassValue.value = ''
  if (!value) return
  if (value === '__day') {
    addDayColumn()
    return
  }
  addField(value as LogbookColumnKey)
}

function onCategoryClassChange(event: Event) {
  const categoryClassValue = (event.target as HTMLSelectElement).value
  if (!categoryClassValue) return
  if (!(CATEGORY_CLASS_OPTIONS as readonly string[]).includes(categoryClassValue)) return
  if (takenCategoryClasses.value.has(categoryClassValue)) return
  addCategoryClassColumn(categoryClassValue)
}

function removeField(columnId: string) {
  if (grid.columns.value.length <= 1) return
  grid.removeColumn(columnId)
}

function expandColumnEditor() {
  columnsEditorExpanded.value = true
}

const columnSummaryLabel = computed(() => {
  const n = orderedColumns.value.length
  return `${n} column${n === 1 ? '' : 's'} · Tap to edit`
})

function moveOrderedColumn(index: number, direction: 'up' | 'down') {
  const cols = orderedColumns.value
  const swapWith = direction === 'up' ? index - 1 : index + 1
  if (swapWith < 0 || swapWith >= cols.length) return
  const ids = cols.map((column) => column.id)
  ;[ids[index], ids[swapWith]] = [ids[swapWith]!, ids[index]!]
  grid.reorderColumns(ids)
}

async function loadTemplates() {
  if (!isAuthenticated.value || !user.value) return
  templateError.value = null
  const { data, error } = await (supabase as any)
    .from('logbook_builder_templates')
    .select('id, name, layout, default_row_count, columns, tags_column_width, default_import_role, two_page_split_index')
    .eq('user_id', user.value.id)
    .order('updated_at', { ascending: false })
  if (error) {
    templateError.value = error.message
    return
  }
  templates.value = data ?? []
}

function applyTemplate(template: (typeof templates.value)[0]) {
  if (grid.gridHasFilledCells() && !window.confirm('Load this template? It will replace the current grid.')) {
    return
  }
  grid.loadTemplate({
    columns: template.columns,
    layout: template.layout as 'single' | 'two-page',
    default_row_count: template.default_row_count,
    tags_column_width: template.tags_column_width,
    default_import_role: template.default_import_role,
    two_page_split_index: template.two_page_split_index,
  })
  persistLastTemplateId(template.id, user.value?.id)
  noteGridTemplateApplied(grid, template.id)
  selectedTemplateId.value = template.id
  columnsEditorExpanded.value = false
}

function onTemplateSelectChange(e: Event) {
  const id = (e.target as HTMLSelectElement).value
  if (!id) return
  const template = templates.value.find((t) => t.id === id)
  if (template) applyTemplate(template)
}

function syncSelectedTemplateFromStorage() {
  const id = readLastTemplateId(user.value?.id)
  if (id && templates.value.some((t) => t.id === id)) {
    selectedTemplateId.value = id
  }
}

function collapseColumnsIfTemplateApplied() {
  if (didAutoCollapseColumnsForTemplate) return
  if (readLastTemplateId(user.value?.id) || props.templatePreloaded) {
    columnsEditorExpanded.value = false
    didAutoCollapseColumnsForTemplate = true
  }
}

onMounted(() => {
  syncDefaultYearDraftFromGrid()
  try {
    const userId = user.value?.id
    const stored = userId
      ? getScopedItem(DEFAULT_ROLE_STORAGE_KEY, userId)
      : localStorage.getItem(DEFAULT_ROLE_STORAGE_KEY)
    if (stored && ROLE_OPTIONS.some((o) => o.value === stored)) {
      grid.defaultImportRole.value = stored
    }
  } catch (_) {}
  collapseColumnsIfTemplateApplied()
  void loadTemplates().then(() => {
    syncSelectedTemplateFromStorage()
    collapseColumnsIfTemplateApplied()
  })
})

watch(
  () => props.templatePreloaded,
  (loaded) => {
    if (loaded) collapseColumnsIfTemplateApplied()
  }
)
</script>

<template>
  <div class="space-y-5">
    <section class="space-y-2">
      <p
        :class="[
          'text-xs font-semibold uppercase tracking-wide',
          loadTemplateProminent
            ? (isDarkMode ? 'text-blue-300' : 'text-blue-700')
            : (isDarkMode ? 'text-gray-400' : 'text-gray-500'),
        ]"
      >
        {{ loadTemplateProminent ? 'Load template' : 'Template' }}
      </p>
      <div v-if="templates.length">
        <label class="sr-only" for="digifi-template-select">Load template</label>
        <select
          id="digifi-template-select"
          v-model="selectedTemplateId"
          class="w-full rounded-2xl border px-4 py-3 text-sm font-semibold"
          :class="
            loadTemplateProminent
              ? (isDarkMode
                ? 'border-blue-400 bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                : 'border-blue-600 bg-blue-600 text-white shadow-sm ring-2 ring-blue-300')
              : (isDarkMode
                ? 'border-white/10 bg-white/5 text-gray-100'
                : 'border-gray-200 bg-white text-gray-900 shadow-sm')
          "
          aria-label="Load template"
          @change="onTemplateSelectChange"
        >
          <option value="">Choose saved layout…</option>
          <option v-for="template in templates" :key="template.id" :value="template.id">
            {{ template.name }}
          </option>
        </select>
      </div>
      <p v-else :class="['text-xs', isDarkMode ? 'text-gray-500' : 'text-gray-500']">No saved layouts.</p>
      <p v-if="templateError" :class="['text-xs', isDarkMode ? 'text-rose-300' : 'text-rose-600']">{{ templateError }}</p>
    </section>

    <section class="space-y-2">
      <p :class="['text-xs font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-400' : 'text-gray-600']">Layout</p>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="option in ([
            { value: 'single', label: 'Single page' },
            { value: 'two-page', label: 'Two-page spread' },
          ] as const)"
          :key="option.value"
          type="button"
          class="min-h-[48px] rounded-2xl border px-2 py-3 text-sm font-semibold"
          :class="
            grid.layout.value === option.value
              ? digifiMobileAccentSelected(isDarkMode)
              : digifiMobileAccentIdle(isDarkMode)
          "
          @click="setLayout(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
      <p :class="['text-xs leading-snug', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
        <template v-if="grid.layout.value === 'two-page'">
          Photograph the left page, then the right page — one photo per page, not both at once.
        </template>
        <template v-else>One photograph for the full page.</template>
      </p>
    </section>

    <section
      class="grid grid-cols-2 gap-3 rounded-2xl border px-4 py-3"
      :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
    >
      <label class="min-w-0 space-y-1">
        <span :class="['block text-xs font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-400' : 'text-gray-600']">Year</span>
        <input
          v-model="defaultYearDraft"
          type="text"
          inputmode="numeric"
          maxlength="4"
          autocomplete="off"
          class="w-full rounded-xl border px-3 py-2.5 text-sm font-mono tabular-nums"
          @focus="onDefaultYearFocus"
          @blur="onDefaultYearBlur"
          :class="
            isDarkMode
              ? 'border-white/10 bg-black/20 text-gray-100'
              : 'border-gray-200 bg-white text-gray-900 shadow-sm'
          "
        >
      </label>
      <label class="min-w-0 space-y-1">
        <span :class="['block text-xs font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-400' : 'text-gray-600']">Default role</span>
        <select
          :value="grid.defaultImportRole.value"
          class="w-full rounded-xl border px-3 py-2.5 text-sm font-semibold"
          :class="
            isDarkMode
              ? 'border-white/10 bg-black/20 text-gray-100'
              : 'border-gray-200 bg-white text-gray-900 shadow-sm'
          "
          @change="onDefaultRoleChange"
        >
          <option v-for="opt in ROLE_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </label>
    </section>

    <section
      class="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
      :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
    >
      <p :class="['text-sm font-medium', isDarkMode ? 'text-gray-200' : 'text-gray-700']">Flight lines</p>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="h-11 w-11 rounded-xl border text-lg font-semibold"
          :class="
            isDarkMode
              ? 'border-white/15 text-gray-100'
              : 'border-gray-300 text-gray-900 hover:bg-gray-50'
          "
          :disabled="grid.rowCount.value <= 1"
          @click="bumpRows(-1)"
        >
          −
        </button>
        <span :class="['w-8 text-center font-mono text-sm tabular-nums', isDarkMode ? 'text-gray-100' : 'text-gray-900']">{{ grid.rowCount.value }}</span>
        <button
          type="button"
          class="h-11 w-11 rounded-xl border text-lg font-semibold"
          :class="
            isDarkMode
              ? 'border-white/15 text-gray-100'
              : 'border-gray-300 text-gray-900 hover:bg-gray-50'
          "
          :disabled="grid.rowCount.value >= 100"
          @click="bumpRows(1)"
        >
          +
        </button>
      </div>
    </section>

    <section class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <p :class="['text-xs font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-400' : 'text-gray-500']">Columns</p>
        <button
          v-if="columnsEditorExpanded && orderedColumns.length"
          type="button"
          class="min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold"
          :class="
            isDarkMode
              ? 'text-gray-300 hover:bg-white/5'
              : 'text-gray-600 hover:bg-gray-50'
          "
          aria-label="Done editing columns"
          @click="collapseColumnEditor"
        >
          Done
        </button>
      </div>
      <button
        v-if="!columnsEditorExpanded && orderedColumns.length"
        type="button"
        class="flex w-full min-h-[48px] items-center justify-between rounded-2xl border px-4 py-3 text-left"
        :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
        aria-label="Edit columns"
        @click="expandColumnEditor"
      >
        <span :class="['text-sm font-semibold', isDarkMode ? 'text-green-200' : 'text-green-800']">
          {{ columnSummaryLabel }}
        </span>
        <span :class="['text-xs', isDarkMode ? 'text-gray-400' : 'text-gray-500']">›</span>
      </button>

      <template v-else>
        <ol v-if="orderedColumns.length" class="space-y-2">
          <li
            v-for="(column, index) in orderedColumns"
            :key="column.id"
            class="flex items-center gap-2 rounded-2xl border px-3 py-2"
            :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
          >
            <span
              :class="[
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums',
                isDarkMode ? 'bg-green-500/20 text-green-200' : 'bg-green-50 text-green-800',
              ]"
            >
              {{ index + 1 }}
            </span>
            <span :class="['min-w-0 flex-1 text-sm font-semibold', isDarkMode ? 'text-gray-100' : 'text-gray-900']">
              {{ column.label }}
            </span>
            <div class="flex shrink-0 gap-1">
              <button
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-xl border text-lg font-semibold disabled:opacity-30"
                :class="
                  isDarkMode
                    ? 'border-white/15 text-gray-100'
                    : 'border-gray-300 text-gray-900 hover:bg-gray-50'
                "
                :disabled="index === 0"
                aria-label="Move column up"
                @click="moveOrderedColumn(index, 'up')"
              >
                ↑
              </button>
              <button
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-xl border text-lg font-semibold disabled:opacity-30"
                :class="
                  isDarkMode
                    ? 'border-white/15 text-gray-100'
                    : 'border-gray-300 text-gray-900 hover:bg-gray-50'
                "
                :disabled="index === orderedColumns.length - 1"
                aria-label="Move column down"
                @click="moveOrderedColumn(index, 'down')"
              >
                ↓
              </button>
              <button
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-xl border text-lg font-semibold disabled:opacity-30"
                :class="
                  isDarkMode
                    ? 'border-white/15 text-rose-200'
                    : 'border-gray-300 text-rose-700 hover:bg-gray-50'
                "
                :disabled="grid.columns.value.length <= 1"
                aria-label="Remove column"
                @click="removeField(column.id)"
              >
                ×
              </button>
            </div>
          </li>
        </ol>

        <div class="pt-1">
          <label class="sr-only" for="digifi-add-column-field">Add column field</label>
          <select
            id="digifi-add-column-field"
            v-model="addFieldKey"
            class="w-full rounded-2xl border px-4 py-3 text-sm font-semibold"
            :class="
              isDarkMode
                ? 'border-white/10 bg-white/5 text-gray-100'
                : 'border-gray-200 bg-white text-gray-900 shadow-sm'
            "
            aria-label="Add column field"
            @change="onAddFieldChange"
          >
            <option value="">Add field…</option>
            <option value="__day">Day</option>
            <option v-for="item in availableFieldsToAdd" :key="item.fieldKey" :value="item.fieldKey">
              {{ item.label }}
            </option>
          </select>
          <template v-if="addFieldKey === 'categoryClass'">
            <label class="sr-only" for="digifi-add-category-class">Pick a class</label>
            <select
              id="digifi-add-category-class"
              v-model="addCategoryClassValue"
              class="mt-2 w-full rounded-2xl border px-4 py-3 text-sm font-semibold"
              :class="
                isDarkMode
                  ? 'border-white/10 bg-white/5 text-gray-100'
                  : 'border-gray-200 bg-white text-gray-900 shadow-sm'
              "
              aria-label="Pick a class"
              @change="onCategoryClassChange"
            >
              <option value="">Pick a class…</option>
              <option v-for="cc in availableCategoryClasses" :key="cc" :value="cc">
                {{ cc }}
              </option>
            </select>
          </template>
          <form class="mt-2 flex gap-2" @submit.prevent="addCustomColumn">
            <input
              v-model="customColumnTitle"
              type="text"
              placeholder="Custom column"
              aria-label="Custom column title"
              class="min-w-0 flex-1 rounded-2xl border px-4 py-3 text-sm placeholder:text-gray-600 dark:placeholder:text-gray-400"
              :class="
                isDarkMode
                  ? 'border-white/10 bg-white/5 text-gray-100'
                  : 'border-gray-200 bg-white text-gray-900 shadow-sm'
              "
            />
            <button
              type="submit"
              class="rounded-2xl border px-3 py-3 text-sm font-semibold"
              :class="
                isDarkMode
                  ? 'border-white/15 text-gray-100'
                  : 'border-gray-300 text-gray-900 hover:bg-gray-50'
              "
            >
              Add
            </button>
          </form>
        </div>
      </template>
    </section>

    <section
      v-if="grid.layout.value === 'two-page'"
      class="space-y-2 rounded-2xl border px-4 py-3"
      :class="isDarkMode ? 'border-white/10 bg-white/5' : 'border-gray-200 bg-white shadow-sm'"
      aria-label="Two-page capture progress"
    >
      <p :class="['text-xs font-semibold uppercase tracking-wide', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
        Two-page photos
      </p>
      <ol class="flex gap-2">
        <li class="flex-1">
          <button
            type="button"
            class="flex min-h-[44px] w-full flex-col items-center justify-center rounded-xl border px-2 py-2 text-center text-xs font-semibold disabled:cursor-default"
            :class="
              leftChipError
                ? (isDarkMode
                  ? 'border-red-400 bg-red-950/50 text-red-100 ring-2 ring-red-500'
                  : 'border-red-500 bg-red-50 text-red-800 ring-2 ring-red-400')
                : leftChipActive || twoPageStep === 1
                  ? digifiMobileAccentSelected(isDarkMode)
                  : digifiMobileAccentIdle(isDarkMode)
            "
            :disabled="leftZoneBusy || !leftZoneTappable"
            :aria-label="
              leftChipError
                ? 'Retake left page'
                : leftZoneBusy
                  ? 'Left page scanning'
                  : leftChipLabel === 'Ready'
                    ? 'Retake left page photo'
                    : 'Photograph left page'
            "
            @click="
              leftChipError || leftChipLabel === 'Ready'
                ? emit('retake', 'left')
                : leftZoneTappable && emit('capture', 'left')
            "
          >
            <span class="text-[10px] uppercase tracking-wide opacity-80">1 · Left</span>
            <span>{{ leftChipLabel || 'Tap to photo' }}</span>
          </button>
        </li>
        <li class="flex-1">
          <button
            type="button"
            class="flex min-h-[44px] w-full flex-col items-center justify-center rounded-xl border px-2 py-2 text-center text-xs font-semibold disabled:cursor-default"
            :class="
              rightChipError
                ? (isDarkMode
                  ? 'border-red-400 bg-red-950/50 text-red-100 ring-2 ring-red-500'
                  : 'border-red-500 bg-red-50 text-red-800 ring-2 ring-red-400')
                : twoPageStep === 2 || rightChipActive
                  ? digifiMobileAccentSelected(isDarkMode)
                  : digifiMobileAccentIdle(isDarkMode)
            "
            :disabled="rightZoneBusy || !rightZoneTappable"
            :aria-label="
              rightChipError
                ? 'Retake right page'
                : rightZoneBusy
                  ? 'Right page scanning'
                  : rightChipLabel === 'Ready'
                    ? 'Retake right page photo'
                    : 'Photograph right page'
            "
            @click="
              rightChipError || rightChipLabel === 'Ready'
                ? emit('retake', 'right')
                : rightZoneTappable && emit('capture', 'right')
            "
          >
            <span class="text-[10px] uppercase tracking-wide opacity-80">2 · Right</span>
            <span>{{ rightChipLabel || 'After left' }}</span>
          </button>
        </li>
      </ol>
    </section>

    <button
      type="button"
      class="w-full min-h-[52px] rounded-2xl bg-green-700 px-4 py-4 text-base font-semibold text-white shadow-sm disabled:opacity-50"
      :disabled="captureButtonDisabled"
      @click="emit('capture', twoPageStep === 2 ? 'right' : twoPageStep === 1 ? 'left' : undefined)"
    >
      {{ scanning && captureButtonDisabled ? 'Scanning…' : captureLabel }}
    </button>
  </div>
</template>
