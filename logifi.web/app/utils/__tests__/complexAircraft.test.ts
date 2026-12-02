import { describe, expect, it } from 'vitest'
import { effectiveIsComplex, isComplexAircraftType } from '../complexAircraft'

describe('complex aircraft types', () => {
  it('matches the conservative retractable list', () => {
    for (const makeModel of [
      'PA-28R-201',
      'P28R',
      'C172RG',
      'C72R',
      'R182',
      'C82R',
      'Beechcraft Bonanza A36',
      'BE36',
      'Mooney M20J',
      'M20TN',
      'PA-32R-301',
      'P32R',
      'C177RG',
    ]) {
      expect(isComplexAircraftType(makeModel), makeModel).toBe(true)
    }
  })

  it('leaves fixed-gear siblings and ambiguous types out', () => {
    for (const makeModel of [
      'PA-28-181',
      'C172',
      'C182T',
      'PA-32-301',
      'BE23',
      'C210',
      'Mooney',
      'PA-46',
      'E175',
    ]) {
      expect(isComplexAircraftType(makeModel), makeModel).toBe(false)
    }
  })

  it('lets an override win over type and a Complex tag', () => {
    expect(effectiveIsComplex({ isComplex: false, aircraftMakeModel: 'PA-28R', tags: ['Complex'] })).toBe(false)
    expect(effectiveIsComplex({ isComplex: true, aircraftMakeModel: 'C172' })).toBe(true)
    expect(effectiveIsComplex({ isComplex: null, aircraftMakeModel: 'PA-28R' })).toBe(true)
    expect(effectiveIsComplex({ aircraftMakeModel: 'C172', tags: ['complex'] })).toBe(true)
    expect(effectiveIsComplex({ aircraftMakeModel: 'C172', tags: ['Complex airplane'] })).toBe(false)
  })
})
