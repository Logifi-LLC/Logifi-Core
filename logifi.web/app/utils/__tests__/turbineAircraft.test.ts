import { describe, expect, it } from 'vitest'
import {
  effectiveIsTurbine,
  isTurbineAircraftType,
  toggleTurbineOverride,
  turbineAutoReason,
  turbineOverrideHint,
} from '../turbineAircraft'

describe('turbine aircraft type list', () => {
  it.each([
    'E170',
    'E175',
    'E75L',
    'CRJ2',
    'CRJ7',
    'CRJ9',
    'B738',
    '737-800',
    'Boeing 737',
    'A320',
    'A20N',
    'BE20',
    'BE9L',
    'King Air 200',
    'PC-12',
    'PC12',
    'C208',
    'Cessna 208 Caravan',
    'TBM 900',
    'TBM900',
  ])('matches %s', (makeModel) => {
    expect(isTurbineAircraftType(makeModel)).toBe(true)
  })

  it.each(['C172', 'PA-28', 'BE36', 'C182', 'C206', 'R22', 'SR22', ''])(
    'does not match %s',
    (makeModel) => {
      expect(isTurbineAircraftType(makeModel)).toBe(false)
    }
  )
})

describe('effective turbine', () => {
  it('uses an explicit override before type or tag', () => {
    expect(
      effectiveIsTurbine({ isTurbine: false, aircraftMakeModel: 'E175', tags: ['Turbine'] })
    ).toBe(false)
    expect(effectiveIsTurbine({ isTurbine: true, aircraftMakeModel: 'C172' })).toBe(true)
  })

  it('matches the type when the override is null', () => {
    expect(effectiveIsTurbine({ isTurbine: null, aircraftMakeModel: 'E175' })).toBe(true)
    expect(turbineAutoReason({ aircraftMakeModel: 'E175', tags: ['Turbine'] })).toBe('type')
  })

  it('matches a Turbine tag case-insensitively when the type does not', () => {
    expect(effectiveIsTurbine({ aircraftMakeModel: 'C172', tags: ['turbine'] })).toBe(true)
    expect(turbineAutoReason({ aircraftMakeModel: 'C172', tags: [' turbine '] })).toBe('tag')
    expect(effectiveIsTurbine({ aircraftMakeModel: 'C172', tags: ['Turbine PIC'] })).toBe(false)
  })

  it('clears the override when the toggle returns to the auto value', () => {
    expect(toggleTurbineOverride(null, true)).toBe(false)
    expect(toggleTurbineOverride(false, true)).toBe(null)
    expect(toggleTurbineOverride(null, false)).toBe(true)
    expect(turbineOverrideHint({ isTurbine: null, aircraftMakeModel: 'C172' })).toBe('Auto off')
    expect(turbineOverrideHint({ isTurbine: false, aircraftMakeModel: 'E175' })).toBe('Override off')
  })
})
