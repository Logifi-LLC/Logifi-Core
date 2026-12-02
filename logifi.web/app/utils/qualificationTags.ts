/**
 * Turbine and Complex are preset tags backed by is_turbine / is_complex.
 * They are not stored again in the tags array.
 * A legacy custom tag with the same name folds into the override when that
 * override is still null, so an older Turbine tag does not draw a second chip.
 */

import { effectiveIsComplex } from './complexAircraft'
import { effectiveIsTurbine } from './turbineAircraft'

export const QUALIFICATION_TAG_NAMES = ['Turbine', 'Complex'] as const
export type QualificationTagName = (typeof QUALIFICATION_TAG_NAMES)[number]

export interface QualificationEntry {
  aircraftMakeModel?: string | null
  tags?: string[] | null
  isTurbine?: boolean | null
  isComplex?: boolean | null
}

export function qualificationTagName(label: string | null | undefined): QualificationTagName | null {
  const key = (label || '').trim().toLowerCase()
  if (key === 'turbine') return 'Turbine'
  if (key === 'complex') return 'Complex'
  return null
}

export function isQualificationTag(label: string | null | undefined): boolean {
  return qualificationTagName(label) != null
}

export function stripQualificationTags(tags: readonly string[] | null | undefined): string[] {
  return (tags || []).filter((tag) => !isQualificationTag(tag))
}

export function appliedQualificationTags(entry: QualificationEntry): QualificationTagName[] {
  const applied: QualificationTagName[] = []
  if (effectiveIsTurbine(entry)) applied.push('Turbine')
  if (effectiveIsComplex(entry)) applied.push('Complex')
  return applied
}

/** Pure copy. Null override plus a legacy tag becomes an explicit true. */
export function absorbQualificationTags<T extends QualificationEntry>(entry: T): T {
  const tags = Array.isArray(entry.tags) ? entry.tags : []
  let isTurbine = entry.isTurbine
  let isComplex = entry.isComplex
  let sawTurbine = false
  let sawComplex = false
  const kept: string[] = []
  for (const tag of tags) {
    const name = qualificationTagName(tag)
    if (name === 'Turbine') {
      sawTurbine = true
      continue
    }
    if (name === 'Complex') {
      sawComplex = true
      continue
    }
    kept.push(tag)
  }
  if (sawTurbine && isTurbine == null) isTurbine = true
  if (sawComplex && isComplex == null) isComplex = true
  return { ...entry, tags: kept, isTurbine, isComplex }
}

/** Adding selects the override. Removing clears it and drops any legacy tag. */
export function setQualificationOverride(
  entry: QualificationEntry,
  name: QualificationTagName,
  on: boolean
): void {
  if (name === 'Turbine') entry.isTurbine = on
  else entry.isComplex = on
  entry.tags = stripQualificationTags(entry.tags)
}
