import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import {
  restoreBuilderDefaultYear,
  setupBuilderDefaultYearPersistence,
} from '~/composables/useLogbookBuilderDraft'
import {
  BUILDER_DEFAULT_YEAR_STORAGE_KEY,
  isValidPersistedBuilderYear,
  readSavedBuilderDefaultYear,
  writeSavedBuilderDefaultYear,
} from '~/utils/logbookBuilderDraft'
import { scopedKey } from '~/utils/userScopedStorage'

describe('builder default year persistence', () => {
  const referenceDate = new Date('2026-06-01T12:00:00.000Z')

  beforeEach(() => {
    localStorage.clear()
  })

  it('validates persisted years between 1900 and calendar year + 1', () => {
    expect(isValidPersistedBuilderYear(2023, referenceDate)).toBe(true)
    expect(isValidPersistedBuilderYear(2027, referenceDate)).toBe(true)
    expect(isValidPersistedBuilderYear(1899, referenceDate)).toBe(false)
    expect(isValidPersistedBuilderYear(2028, referenceDate)).toBe(false)
    expect(isValidPersistedBuilderYear(2023.5, referenceDate)).toBe(false)
  })

  it('restores the saved year per user on this device', () => {
    writeSavedBuilderDefaultYear(2023, 'user-a')
    writeSavedBuilderDefaultYear(2024, 'user-b')
    expect(readSavedBuilderDefaultYear('user-a')).toBe(2023)
    expect(readSavedBuilderDefaultYear('user-b')).toBe(2024)
  })

  it('copies a legacy global year into the signed-in user key', () => {
    localStorage.setItem(BUILDER_DEFAULT_YEAR_STORAGE_KEY, '2023')
    expect(readSavedBuilderDefaultYear('user-a')).toBe(2023)
    expect(localStorage.getItem(scopedKey(BUILDER_DEFAULT_YEAR_STORAGE_KEY, 'user-a'))).toBe('2023')
  })

  it('falls back when the stored value is corrupt or out of range', () => {
    localStorage.setItem(scopedKey(BUILDER_DEFAULT_YEAR_STORAGE_KEY, 'user-1'), 'not-a-year')
    expect(readSavedBuilderDefaultYear('user-1')).toBeNull()

    localStorage.setItem(scopedKey(BUILDER_DEFAULT_YEAR_STORAGE_KEY, 'user-1'), '1800')
    expect(readSavedBuilderDefaultYear('user-1')).toBeNull()

    localStorage.setItem(scopedKey(BUILDER_DEFAULT_YEAR_STORAGE_KEY, 'user-1'), '2099')
    expect(readSavedBuilderDefaultYear('user-1')).toBeNull()
  })

  it('applies the saved year to the grid on restore', () => {
    const grid = useLogbookBuilderGrid()
    grid.defaultYear.value = 2026
    writeSavedBuilderDefaultYear(2023, 'user-1')
    restoreBuilderDefaultYear(grid, 'user-1')
    expect(grid.defaultYear.value).toBe(2023)
  })

  it('saves the year when the grid value changes', async () => {
    const grid = useLogbookBuilderGrid()
    const stop = setupBuilderDefaultYearPersistence(grid, 'user-1')
    grid.defaultYear.value = 2023
    await nextTick()
    expect(readSavedBuilderDefaultYear('user-1')).toBe(2023)
    stop()
  })
})