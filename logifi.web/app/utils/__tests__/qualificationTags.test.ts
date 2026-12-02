import { describe, expect, it } from 'vitest'
import {
  absorbQualificationTags,
  appliedQualificationTags,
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

  it('shows an auto type as selected without an override', () => {
    expect(appliedQualificationTags({ aircraftMakeModel: 'E175', tags: [] })).toEqual(['Turbine'])
    expect(appliedQualificationTags({ aircraftMakeModel: 'PA-28R-201', tags: ['Turbine'] })).toEqual([
      'Turbine',
      'Complex',
    ])
  })
})