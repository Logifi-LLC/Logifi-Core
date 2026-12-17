import { SKYWEST_SKEDPLUS_IMPORT_SOURCE } from './skywest'

/** Legacy FC View OAuth import rows. */
export const FC_VIEW_IMPORT_SOURCE = 'fc_view' as const

/** FLICA / AeroDataBox schedule import rows. */
export const FLICA_SCHEDULE_IMPORT_SOURCE = 'flica_aerodatabox' as const

/** Autofi airline schedule imports that use amber logbook styling (not generic file imports). */
export function isAutofiScheduleImportSource(source: string | undefined | null): boolean {
  if (!source) return false
  return (
    source === FC_VIEW_IMPORT_SOURCE ||
    source === FLICA_SCHEDULE_IMPORT_SOURCE ||
    source === SKYWEST_SKEDPLUS_IMPORT_SOURCE
  )
}