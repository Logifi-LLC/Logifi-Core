import { describe, expect, it } from 'vitest'
import {
  FLICA_SCHEDULE_IMPORT_SOURCE,
  FC_VIEW_IMPORT_SOURCE,
  isAutofiScheduleImportSource,
} from '../autofiImportSource'
import { SKYWEST_SKEDPLUS_IMPORT_SOURCE } from '../skywest'

describe('isAutofiScheduleImportSource', () => {
  it('includes FC View, FLICA, and Sked+ import_source values', () => {
    expect(isAutofiScheduleImportSource(FC_VIEW_IMPORT_SOURCE)).toBe(true)
    expect(isAutofiScheduleImportSource(FLICA_SCHEDULE_IMPORT_SOURCE)).toBe(true)
    expect(isAutofiScheduleImportSource(SKYWEST_SKEDPLUS_IMPORT_SOURCE)).toBe(true)
  })

  it('excludes generic file imports', () => {
    expect(isAutofiScheduleImportSource('csv')).toBe(false)
    expect(isAutofiScheduleImportSource(null)).toBe(false)
  })
})