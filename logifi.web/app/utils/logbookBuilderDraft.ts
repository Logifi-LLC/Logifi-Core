import type {
  BuilderColumn,
  BuilderLayout,
  BuilderRow,
  BuilderTemplateColumn,
} from './logbookBuilderTypes'
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  getScopedItem,
  migrateGlobalToScoped,
  removeScopedItem,
  setScopedItem,
} from './userScopedStorage'

export const BUILDER_DRAFT_STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.BUILDER_DRAFT
export const BUILDER_LAST_TEMPLATE_STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.BUILDER_LAST_TEMPLATE
export const BUILDER_DEFAULT_YEAR_STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.BUILDER_DEFAULT_YEAR

export function createBuilderSpreadId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export interface LogbookBuilderDraft {
  version: 1
  savedAt: string
  spreadId: string
  columns: BuilderTemplateColumn[]
  layout: BuilderLayout
  rowCount: number
  twoPageSplitIndex: number
  tagsColumnWidth: number
  defaultImportRole: string
  defaultYear: number | null
  rows: BuilderRow[]
  leftPageScanned: boolean
  singleLayoutRightStartRow: number
  /** Mobile Digifi scan screen phase (resume review vs setup). */
  digifiMobilePhase?: 'setup' | 'review'
}

export function draftHasContent(draft: LogbookBuilderDraft): boolean {
  for (const row of draft.rows) {
    if (row.tags?.length) return true
    for (const v of Object.values(row.cells ?? {})) {
      if ((v ?? '').trim()) return true
    }
  }
  return false
}

export function readDraftFromStorage(userId?: string): LogbookBuilderDraft | null {
  try {
    const raw = userId
      ? getScopedItem(BUILDER_DRAFT_STORAGE_KEY, userId)
      : localStorage.getItem(BUILDER_DRAFT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LogbookBuilderDraft
    if (parsed?.version !== 1 || !Array.isArray(parsed.rows) || !Array.isArray(parsed.columns)) {
      return null
    }
    if (!parsed.spreadId || typeof parsed.spreadId !== 'string') {
      parsed.spreadId = createBuilderSpreadId()
    }
    return parsed
  } catch {
    return null
  }
}

export function writeDraftToStorage(draft: LogbookBuilderDraft, userId?: string): void {
  try {
    if (userId) {
      setScopedItem(BUILDER_DRAFT_STORAGE_KEY, userId, JSON.stringify(draft))
    } else {
      localStorage.setItem(BUILDER_DRAFT_STORAGE_KEY, JSON.stringify(draft))
    }
  } catch (_) {}
}

export function clearDraftStorage(userId?: string): void {
  try {
    if (userId) {
      removeScopedItem(BUILDER_DRAFT_STORAGE_KEY, userId)
    } else {
      localStorage.removeItem(BUILDER_DRAFT_STORAGE_KEY)
    }
  } catch (_) {}
}

/**
 * Last-used Digifi template, per user on this device.
 * Web and the Capacitor app both persist this in localStorage (WKWebView on iOS).
 * Older builds stored one global id; the first read for a user copies it into their key.
 */
export function readLastTemplateId(userId?: string | null): string | null {
  try {
    if (userId) {
      migrateGlobalToScoped(BUILDER_LAST_TEMPLATE_STORAGE_KEY, userId, false)
      return getScopedItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY, userId)
    }
    return localStorage.getItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY)
  } catch {
    return null
  }
}

export function writeLastTemplateId(id: string, userId?: string | null): void {
  try {
    if (userId) {
      setScopedItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY, userId, id)
      if (localStorage.getItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY) === id) {
        localStorage.removeItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY)
      }
      return
    }
    localStorage.setItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY, id)
  } catch (_) {}
}

/**
 * Forget a template id that is gone for this user.
 * A network/auth error must not call this — that was wiping the last-used id.
 * The legacy global key is removed only when it is the same id.
 */
/** Restorable builder default year (Digifi date column when user enters MM/DD only). */
export function isValidPersistedBuilderYear(year: number, referenceDate = new Date()): boolean {
  if (!Number.isInteger(year)) return false
  const maxYear = referenceDate.getFullYear() + 1
  return year >= 1900 && year <= maxYear
}

export function readSavedBuilderDefaultYear(userId?: string | null): number | null {
  try {
    let raw: string | null
    if (userId) {
      migrateGlobalToScoped(BUILDER_DEFAULT_YEAR_STORAGE_KEY, userId, false)
      raw = getScopedItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY, userId)
    } else if (typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY)
    } else {
      return null
    }
    if (!raw) return null
    const parsed = Number.parseInt(raw, 10)
    if (!Number.isFinite(parsed) || !isValidPersistedBuilderYear(parsed)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function writeSavedBuilderDefaultYear(year: number, userId?: string | null): void {
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return
  const value = String(year)
  try {
    if (userId) {
      setScopedItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY, userId, value)
      if (typeof localStorage !== 'undefined' && localStorage.getItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY) === value) {
        localStorage.removeItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY)
      }
      return
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY, value)
    }
  } catch (_) {}
}

export function clearLastTemplateId(userId?: string | null, id?: string): void {
  try {
    if (userId) {
      const scoped = getScopedItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY, userId)
      if (!id || scoped === id) {
        removeScopedItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY, userId)
      }
    } else if (!id) {
      localStorage.removeItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY)
      return
    }
    if (id && localStorage.getItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY) === id) {
      localStorage.removeItem(BUILDER_LAST_TEMPLATE_STORAGE_KEY)
    }
  } catch (_) {}
}

export function columnsToTemplateColumns(columns: BuilderColumn[]): BuilderTemplateColumn[] {
  return columns.map((c) => ({
    id: c.id,
    fieldKey: c.fieldKey,
    label: c.label,
    order: c.order,
    width: c.width,
    categoryClassValue: c.categoryClassValue,
    columnKind: c.columnKind,
  }))
}
