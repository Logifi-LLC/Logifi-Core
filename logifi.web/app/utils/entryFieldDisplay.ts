import { toCatalogAirportCode } from '../../shared/airportCodeCanonical'
import {
  getTotalApproachCount,
  type FlightTimeKey,
  type LogbookColumnKey,
  type LogEntry,
} from './logbookTypes'
import { getDisplayConditions } from './flightConditions'
import { isPartnerImport } from './flightSigning'
import { effectiveHours, formatEntryHour, hasBlockClock, hourStyleFor, type TimeDisplayMode } from './timeDisplay'

function isAirlineScheduleImport(source: string | undefined): boolean {
  return source === 'fc_view' || source === 'flica_aerodatabox'
}

/** Display airport codes in catalog ICAO form when known (LGA → KLGA). Stored values are unchanged. */
export function formatEntryAirportCode(
  _entry: Pick<LogEntry, 'importSource'>,
  code: string | null | undefined
): string {
  const raw = (code ?? '').trim()
  if (!raw) return raw
  return toCatalogAirportCode(raw)
}

export function roleDisplayLabel(role: string): string {
  return role === 'Dual Received' ? 'Student' : role
}

export function formatLogbookNumber(
  value: number | null | undefined,
  entry?: { oooi?: { out?: string | null; off?: string | null; on?: string | null; in?: string | null } | null },
  mode: TimeDisplayMode = 'auto'
): string {
  const style = hourStyleFor(mode, entry ? hasBlockClock(entry) : false)
  return formatEntryHour(value, style)
}

export function formatDisplayDate(date: string): string {
  if (!date) return '—'

  const isoMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) {
    return `${isoMatch[2]}/${isoMatch[3]}/${isoMatch[1]}`
  }

  const mdyMatch = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mdyMatch?.[1] && mdyMatch[2] && mdyMatch[3]) {
    return `${mdyMatch[1].padStart(2, '0')}/${mdyMatch[2].padStart(2, '0')}/${mdyMatch[3]}`
  }

  const d = new Date(`${date}T00:00:00`)
  if (!Number.isNaN(d.getTime())) {
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const yyyy = d.getFullYear()
    return `${mm}/${dd}/${yyyy}`
  }

  return '—'
}

export type SimTypeKey = 'FFS' | 'FTD' | 'ATD'

export function getSelectedSimType(entry: LogEntry): '' | SimTypeKey {
  const ft = entry.flightTime
  if (ft.ffs != null) return 'FFS'
  if (ft.ftd != null) return 'FTD'
  if (ft.atd != null) return 'ATD'
  return ''
}

export interface EntryFieldDisplay {
  text: string
  isEmpty: boolean
  conditions?: string[]
}

function hourCell(
  entry: LogEntry,
  field: FlightTimeKey,
  value: number | null | undefined,
  mode: TimeDisplayMode
): EntryFieldDisplay {
  const text = formatLogbookNumber(effectiveHours(entry, field) ?? value, entry, mode)
  return { text, isEmpty: text === '—' }
}

export function getEntryFieldDisplay(
  entry: LogEntry,
  key: LogbookColumnKey,
  mode: TimeDisplayMode = 'auto'
): EntryFieldDisplay {
  switch (key) {
    case 'date':
      return { text: formatDisplayDate(entry.date), isEmpty: !entry.date }
    case 'aircraft': {
      const text = [entry.aircraftMakeModel, entry.aircraftCategoryClass].filter(Boolean).join(' · ')
      return { text: text || '—', isEmpty: !text }
    }
    case 'identification':
      return { text: entry.registration || '—', isEmpty: !entry.registration }
    case 'flightNumber':
      return { text: entry.flightNumber || '—', isEmpty: !entry.flightNumber }
    case 'fromTo': {
      const dep = formatEntryAirportCode(entry, entry.departure)
      const dest = formatEntryAirportCode(entry, entry.destination)
      const route = `${dep} → ${dest}`
      const text = entry.route ? `${route} (${entry.route})` : route
      return { text, isEmpty: !entry.departure && !entry.destination }
    }
    case 'conditions': {
      const conditions = getDisplayConditions(entry)
      return { text: conditions.join(', ') || '—', isEmpty: conditions.length === 0, conditions }
    }
    case 'remarks':
      return { text: entry.remarks || '—', isEmpty: !entry.remarks?.trim() }
    case 'pic':
      return hourCell(entry, 'pic', entry.flightTime.pic, mode)
    case 'sic':
      return hourCell(entry, 'sic', entry.flightTime.sic, mode)
    case 'dualR':
      return hourCell(entry, 'dual', entry.flightTime.dual, mode)
    case 'solo':
      return hourCell(entry, 'solo', entry.flightTime.solo, mode)
    case 'night':
      return hourCell(entry, 'night', entry.flightTime.night, mode)
    case 'nvg':
      return hourCell(entry, 'nvg', entry.flightTime.nvg, mode)
    case 'actual':
      return hourCell(entry, 'actualInstrument', entry.flightTime.actualInstrument, mode)
    case 'hood':
      return hourCell(entry, 'simulatedInstrument', entry.flightTime.simulatedInstrument, mode)
    case 'dualG':
      return hourCell(entry, 'dualGiven', entry.flightTime.dualGiven, mode)
    case 'xc':
      return hourCell(entry, 'crossCountry', entry.flightTime.crossCountry, mode)
    case 'dayLandings':
      return { text: entry.performance.dayLandings != null ? String(entry.performance.dayLandings) : '—', isEmpty: entry.performance.dayLandings == null }
    case 'nightLandings':
      return { text: entry.performance.nightLandings != null ? String(entry.performance.nightLandings) : '—', isEmpty: entry.performance.nightLandings == null }
    case 'approach':
      return { text: String(getTotalApproachCount(entry.performance) || '—'), isEmpty: !getTotalApproachCount(entry.performance) }
    case 'pilots':
      return { text: entry.trainingElements || '—', isEmpty: !entry.trainingElements?.trim() }
    case 'total':
      return hourCell(entry, 'total', entry.flightTime.total, mode)
    default:
      return { text: '—', isEmpty: true }
  }
}

export function getTotalTimeColorClass(entry: LogEntry, isDarkMode: boolean): string {
  if (isAirlineScheduleImport(entry.importSource) || isPartnerImport(entry.importSource)) {
    return isDarkMode ? 'text-amber-400' : 'text-amber-600'
  }
  if (entry.importSource === 'logbook_builder') {
    return isDarkMode ? 'text-green-400' : 'text-green-600'
  }
  if (entry.isImported && entry.importSource !== 'localStorage') {
    return isDarkMode ? 'text-red-400' : 'text-red-600'
  }
  return isDarkMode ? 'text-blue-400' : 'text-blue-600'
}

export function getSimHeaderLabel(entry: LogEntry): string {
  const simType = getSelectedSimType(entry)
  if (simType) return simType
  return entry.aircraftCategoryClass || 'Simulator'
}

export function getSimHeaderTime(entry: LogEntry, mode: TimeDisplayMode = 'auto'): string {
  const simType = getSelectedSimType(entry)
  const total = effectiveHours(entry, 'total') ?? entry.flightTime.total
  if (!simType) return formatLogbookNumber(total, entry, mode)
  const key = simType.toLowerCase() as 'ffs' | 'ftd' | 'atd'
  const val = effectiveHours(entry, key) ?? entry.flightTime[key]
  return formatLogbookNumber(val ?? total, entry, mode)
}
