import { describe, expect, it } from 'vitest'
import {
  applyHobbsDerivedFlightTimes,
  hobbsDeltaHours,
  hobbsDeltaMatchesExistingTotal,
  hobbsMeterInputKey,
  shouldApplyHobbsDerivedTimes,
  type HobbsMeterInputs,
  type MeterDerivedFlightTime,
} from '../meterDerivedTimePolicy'

/** Fictional meter readings. Not from a real airplane. */
const SAVED_HOBBS: HobbsMeterInputs = {
  hobbsOut: 412.3,
  hobbsIn: 413.6,
}

function savedFlightTime(): MeterDerivedFlightTime & { crossCountry: number | null } {
  return {
    total: 1.0,
    pic: 0.8,
    sic: 0.4,
    dual: null,
    solo: null,
    crossCountry: 1.0,
  }
}

function simulateHobbsWatcher(opts: {
  baseline: string | null
  previousHobbs: HobbsMeterInputs | null
  currentHobbs: HobbsMeterInputs
  role: string
  flightTime: MeterDerivedFlightTime & { crossCountry: number | null }
  categoryClassTime: number | null
  derivedTimesHaveBeenApplied?: boolean
}): {
  applied: boolean
  flightTime: MeterDerivedFlightTime & { crossCountry: number | null }
  categoryClassTime: number | null
} {
  const currentKey = hobbsMeterInputKey(opts.currentHobbs)
  const applied = shouldApplyHobbsDerivedTimes({
    inputsUnchangedFromOpen:
      opts.baseline != null && currentKey === opts.baseline,
    hobbsUnchangedFromPrevious:
      opts.previousHobbs != null &&
      hobbsMeterInputKey(opts.previousHobbs) === currentKey,
    derivedTimesHaveBeenApplied: opts.derivedTimesHaveBeenApplied,
  })
  if (!applied) {
    return {
      applied: false,
      flightTime: opts.flightTime,
      categoryClassTime: opts.categoryClassTime,
    }
  }
  const delta = hobbsDeltaHours(opts.currentHobbs.hobbsOut, opts.currentHobbs.hobbsIn)
  if (delta == null) {
    return {
      applied: false,
      flightTime: opts.flightTime,
      categoryClassTime: opts.categoryClassTime,
    }
  }
  applyHobbsDerivedFlightTimes(opts.flightTime, opts.role, delta)
  opts.flightTime.crossCountry = Math.round(delta * 10) / 10
  return {
    applied: true,
    flightTime: opts.flightTime,
    categoryClassTime: delta,
  }
}

describe('hobbsDeltaMatchesExistingTotal', () => {
  it('treats a matching tenth-hour total as unchanged', () => {
    expect(hobbsDeltaMatchesExistingTotal(1.3, 1.3)).toBe(true)
    expect(hobbsDeltaMatchesExistingTotal(1.3, 0.7)).toBe(false)
  })
})

describe('hobbsMeterInputKey', () => {
  it('normalizes readings to one decimal place for stable comparison', () => {
    expect(hobbsMeterInputKey({ hobbsOut: 412.3, hobbsIn: 413.6000000000001 })).toBe(
      '412.3|413.6'
    )
  })
})

describe('hobbsDeltaHours', () => {
  it('returns tenths for a complete Hobbs pair', () => {
    expect(hobbsDeltaHours(412.3, 413.6)).toBe(1.3)
  })

  it('returns 0 when out equals in', () => {
    expect(hobbsDeltaHours(100.0, 100.0)).toBe(0)
  })

  it('returns null when either reading is missing', () => {
    expect(hobbsDeltaHours(null, 413.6)).toBeNull()
    expect(hobbsDeltaHours(412.3, null)).toBeNull()
    expect(hobbsDeltaHours(undefined, 413.6)).toBeNull()
  })

  it('returns null for a negative delta and leaves Total alone', () => {
    expect(hobbsDeltaHours(413.6, 412.3)).toBeNull()
  })

  it('does not use Tach for the delta', () => {
    // Tach readings are irrelevant. Only Hobbs pair matters
    expect(hobbsDeltaHours(200.0, 201.5)).toBe(1.5)
  })
})

describe('meterDerivedTimePolicy', () => {
  it('hydrating a Hobbs entry unchanged keeps total/pic/sic/xc/categoryClassTime', () => {
    const baseline = hobbsMeterInputKey(SAVED_HOBBS)
    const flightTime = savedFlightTime()
    const result = simulateHobbsWatcher({
      baseline,
      previousHobbs: null,
      currentHobbs: { ...SAVED_HOBBS },
      role: 'PIC',
      flightTime,
      categoryClassTime: 1.0,
    })

    expect(result.applied).toBe(false)
    expect(result.flightTime.total).toBe(1.0)
    expect(result.flightTime.pic).toBe(0.8)
    expect(result.flightTime.sic).toBe(0.4)
    expect(result.flightTime.crossCountry).toBe(1.0)
    expect(result.categoryClassTime).toBe(1.0)
  })

  it('does not rewrite times when role changes but Hobbs does not', () => {
    const baseline = hobbsMeterInputKey(SAVED_HOBBS)
    const flightTime = savedFlightTime()
    const result = simulateHobbsWatcher({
      baseline,
      previousHobbs: { ...SAVED_HOBBS },
      currentHobbs: { ...SAVED_HOBBS },
      role: 'SIC',
      flightTime,
      categoryClassTime: 1.0,
    })

    expect(result.applied).toBe(false)
    expect(result.flightTime.pic).toBe(0.8)
    expect(result.flightTime.sic).toBe(0.4)
  })

  it('recomputes total/pic after a real Hobbs edit', () => {
    const baseline = hobbsMeterInputKey(SAVED_HOBBS)
    const edited = { ...SAVED_HOBBS, hobbsIn: 414.0 }
    const flightTime = savedFlightTime()
    const result = simulateHobbsWatcher({
      baseline,
      previousHobbs: { ...SAVED_HOBBS },
      currentHobbs: edited,
      role: 'PIC',
      flightTime,
      categoryClassTime: 1.0,
    })

    expect(result.applied).toBe(true)
    expect(result.flightTime.total).toBe(1.7)
    expect(result.flightTime.pic).toBe(1.7)
    expect(result.flightTime.sic).toBeNull()
  })

  it('auto-fills a new entry when Hobbs goes from empty to filled', () => {
    const empty: HobbsMeterInputs = { hobbsOut: null, hobbsIn: null }
    const baseline = hobbsMeterInputKey(empty)
    const filled: HobbsMeterInputs = { hobbsOut: 50.0, hobbsIn: 51.2 }
    const flightTime: MeterDerivedFlightTime & { crossCountry: number | null } = {
      total: null,
      pic: null,
      sic: null,
      dual: null,
      solo: null,
      crossCountry: null,
    }
    const result = simulateHobbsWatcher({
      baseline,
      previousHobbs: empty,
      currentHobbs: filled,
      role: 'Solo',
      flightTime,
      categoryClassTime: null,
    })

    expect(result.applied).toBe(true)
    expect(result.flightTime.total).toBe(1.2)
    expect(result.flightTime.solo).toBe(1.2)
    expect(result.flightTime.pic).toBe(1.2)
  })

  it('re-derives when Hobbs is retyped back to the opening pair after an intermediate apply', () => {
    const baseline = hobbsMeterInputKey(SAVED_HOBBS)
    const flightTime = savedFlightTime()
    const mid = simulateHobbsWatcher({
      baseline,
      previousHobbs: { ...SAVED_HOBBS },
      currentHobbs: { hobbsOut: 412.3, hobbsIn: 413.0 },
      role: 'PIC',
      flightTime,
      categoryClassTime: 1.0,
    })
    expect(mid.applied).toBe(true)
    expect(mid.flightTime.total).toBe(0.7)

    const restored = simulateHobbsWatcher({
      baseline,
      previousHobbs: { hobbsOut: 412.3, hobbsIn: 413.0 },
      currentHobbs: { ...SAVED_HOBBS },
      role: 'PIC',
      flightTime,
      categoryClassTime: 0.7,
      derivedTimesHaveBeenApplied: true,
    })
    expect(restored.applied).toBe(true)
    expect(restored.flightTime.total).toBe(1.3)
    expect(restored.flightTime.pic).toBe(1.3)
  })

  it('does not apply when Hobbs In is less than Hobbs Out', () => {
    const empty: HobbsMeterInputs = { hobbsOut: null, hobbsIn: null }
    const baseline = hobbsMeterInputKey(empty)
    const bad: HobbsMeterInputs = { hobbsOut: 100.5, hobbsIn: 99.0 }
    const flightTime = savedFlightTime()
    const result = simulateHobbsWatcher({
      baseline,
      previousHobbs: empty,
      currentHobbs: bad,
      role: 'PIC',
      flightTime,
      categoryClassTime: 1.0,
    })

    expect(result.applied).toBe(false)
    expect(result.flightTime.total).toBe(1.0)
  })
})
