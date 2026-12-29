/**
 * When dashboard Hobbs watchers may overwrite total/pic/sic (and then XC /
 * categoryClassTime). Opening or hydrating an existing entry must not rewrite
 * stored times: only a real change to Hobbs Out/In may auto-fill.
 *
 * Same snapshot guard as oooiDerivedTimePolicy. Tach is stored for engine
 * time only and never writes Total.
 */

import {
  applyOooiDerivedFlightTimes,
  type OooiDerivedFlightTime,
} from './oooiDerivedTimePolicy'

export type MeterDerivedFlightTime = OooiDerivedFlightTime

export interface HobbsMeterInputs {
  hobbsOut?: number | null
  hobbsIn?: number | null
}

function formatHobbsReadingForKey(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1)
}

export function hobbsMeterInputKey(inputs: HobbsMeterInputs): string {
  const out =
    inputs.hobbsOut != null && Number.isFinite(inputs.hobbsOut)
      ? formatHobbsReadingForKey(inputs.hobbsOut)
      : ''
  const inn =
    inputs.hobbsIn != null && Number.isFinite(inputs.hobbsIn)
      ? formatHobbsReadingForKey(inputs.hobbsIn)
      : ''
  return `${out}|${inn}`
}

/** Skip re-deriving role columns when Hobbs delta already matches stored total. */
export function hobbsDeltaMatchesExistingTotal(
  delta: number,
  existingTotal: number | null | undefined
): boolean {
  if (existingTotal == null || !Number.isFinite(existingTotal)) return false
  return Math.abs(existingTotal - delta) < 0.05
}

export function shouldApplyHobbsDerivedTimes(opts: {
  /** Hobbs Out/In still match the snapshot taken when the form opened. */
  inputsUnchangedFromOpen: boolean
  /** Hobbs Out/In did not change from the previous watcher tick. */
  hobbsUnchangedFromPrevious: boolean
  /**
   * True after this form has already written derived times.
   * Retyping back to the opening Hobbs pair must re-derive so an in-between
   * total does not stick.
   */
  derivedTimesHaveBeenApplied?: boolean
}): boolean {
  if (opts.hobbsUnchangedFromPrevious) return false
  if (opts.inputsUnchangedFromOpen && !opts.derivedTimesHaveBeenApplied) return false
  return true
}

/**
 * Hobbs In minus Hobbs Out, rounded to one tenth.
 * Both readings required. Negative or non-finite: null (do not touch Total).
 */
export function hobbsDeltaHours(
  hobbsOut: number | null | undefined,
  hobbsIn: number | null | undefined
): number | null {
  if (hobbsOut == null || hobbsIn == null) return null
  if (!Number.isFinite(hobbsOut) || !Number.isFinite(hobbsIn)) return null
  const delta = hobbsIn - hobbsOut
  if (delta < 0) return null
  return Math.round(delta * 10) / 10
}

/** Fill total and role columns from a Hobbs delta (same role rules as OOOI). */
export function applyHobbsDerivedFlightTimes(
  flightTime: MeterDerivedFlightTime,
  role: string | null | undefined,
  hobbsHours: number
): void {
  applyOooiDerivedFlightTimes(flightTime, role, hobbsHours)
}
