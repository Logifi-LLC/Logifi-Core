import { describe, expect, it } from 'vitest'
import { effectiveIsComplex } from '../complexAircraft'
import { mapSupabaseRowToLogEntry, logEntryToSupabaseRow } from '../logEntrySupabaseRow'
import { createEmptyFlightTime, createEmptyPerformance, type LogEntry } from '../logbookTypes'
import {
  QUALIFICATION_TAG_NAMES,
  absorbQualificationTags,
  appliedQualificationTags,
  qualificationChipChecked,
  qualificationOverrideColumns,
  setQualificationOverride,
} from '../qualificationTags'

describe('qualification tags', () => {
  it('shows one Turbine chip for a legacy custom tag and folds it on write', () => {
    const entry = { aircraftMakeModel: 'C172', tags: ['Checkride', 'Turbine'], isTurbine: null }
    expect(appliedQualificationTags(entry)).toEqual(['Turbine'])
    const folded = absorbQualificationTags(entry)
    expect(folded.tags).toEqual(['Checkride'])
    expect(folded.isTurbine).toBe(true)
    expect(entry.tags).toEqual(['Checkride', 'Turbine'])
  })

  it('does not fold a tag over an explicit false override', () => {
    const folded = absorbQualificationTags({
      tags: ['turbine', 'Part 135'],
      isTurbine: false,
    })
    expect(folded.tags).toEqual(['Part 135'])
    expect(folded.isTurbine).toBe(false)
    expect(appliedQualificationTags(folded)).toEqual([])
  })

  it('adds and removes the override without storing a custom tag', () => {
    const entry = { aircraftMakeModel: 'C172', tags: ['IPC'], isTurbine: null, isComplex: null }
    setQualificationOverride(entry, 'Complex', true)
    expect(entry.isComplex).toBe(true)
    expect(entry.tags).toEqual(['IPC'])
    expect(appliedQualificationTags(entry)).toEqual(['Complex'])
    setQualificationOverride(entry, 'Complex', false)
    expect(entry.isComplex).toBe(false)
    expect(appliedQualificationTags(entry)).toEqual([])
  })

  it('keeps an explicit Complex false through save, reload, and a Bonanza that would otherwise auto-check', () => {
    const entry = {
      aircraftMakeModel: 'BE36',
      tags: ['Complex', 'IPC'],
      isTurbine: null as boolean | null,
      isComplex: null as boolean | null,
    }
    expect(QUALIFICATION_TAG_NAMES).toEqual(['Turbine', 'Complex'])
    expect(qualificationChipChecked(entry, 'Complex')).toBe(true)
    setQualificationOverride(entry, 'Complex', false)
    expect(entry.isComplex).toBe(false)
    expect(entry.tags).toEqual(['IPC'])
    expect(qualificationChipChecked(entry, 'Complex')).toBe(false)

    const columns = qualificationOverrideColumns(entry)
    expect(columns.is_complex).toBe(false)
    expect(columns.tags).toEqual(['IPC'])

    const saved = logEntryToSupabaseRow(
      {
        id: '00000000-0000-4000-8000-000000000036',
        date: '2024-06-01',
        role: 'PIC',
        aircraftCategoryClass: 'ASEL',
        categoryClassTime: null,
        aircraftMakeModel: 'BE36',
        registration: 'N36FX',
        flightNumber: null,
        departure: 'KPAO',
        destination: 'KSQL',
        route: '',
        trainingElements: '',
        trainingInstructor: '',
        instructorCertificate: '',
        flightConditions: [],
        remarks: '',
        tags: columns.tags,
        logbookType: 'flight',
        flightTime: { ...createEmptyFlightTime(), total: 1.2, pic: 1.2 },
        performance: createEmptyPerformance(),
        isTurbine: columns.is_turbine,
        isComplex: columns.is_complex,
        flagged: false,
      } satisfies LogEntry,
      '00000000-0000-4000-8000-000000000001'
    )
    expect(saved.is_complex).toBe(false)
    expect(saved.tags).toEqual(['IPC'])

    const reloaded = mapSupabaseRowToLogEntry(saved)
    expect(reloaded.isComplex).toBe(false)
    expect(effectiveIsComplex(reloaded)).toBe(false)
    expect(qualificationChipChecked(reloaded, 'Complex')).toBe(false)
  })

  it('shows an auto type as selected without an override', () => {
    expect(appliedQualificationTags({ aircraftMakeModel: 'E175', tags: [] })).toEqual(['Turbine'])
    expect(appliedQualificationTags({ aircraftMakeModel: 'PA-28R-201', tags: ['Turbine'] })).toEqual([
      'Turbine',
      'Complex',
    ])
  })
})