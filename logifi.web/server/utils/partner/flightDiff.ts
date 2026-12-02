import { normalizeOooiOutForMatch } from '../../../shared/duplicateEntryMatch'
import { FLIGHT_TIME_KEYS, type PartnerFlightSnapshot, type PartnerOooi } from './flightModel'

export type ReviewFieldChange = {
  field: string
  label: string
  yours: string
  theirs: string
}

const TIME_LABELS: Record<(typeof FLIGHT_TIME_KEYS)[number], string> = {
  total: 'Total',
  pic: 'PIC',
  sic: 'SIC',
  dual: 'Dual received',
  solo: 'Solo',
  night: 'Night',
  nvg: 'NVG',
  actualInstrument: 'Actual instrument',
  simulatedInstrument: 'Simulated instrument',
  dualGiven: 'Dual given',
  crossCountry: 'Cross-country',
  ffs: 'FFS',
  ftd: 'FTD',
  atd: 'ATD',
}

const COUNT_FIELDS = [
  { field: 'dayTakeoffs', label: 'Day takeoffs' },
  { field: 'nightTakeoffs', label: 'Night takeoffs' },
  { field: 'dayLandings', label: 'Day landings' },
  { field: 'nightLandings', label: 'Night landings' },
  { field: 'holdingProcedures', label: 'Holds' },
] as const

const CONDITION_LABELS: Record<string, string> = {
  nightVfr: 'Night',
  ifr: 'IFR',
  simInstrument: 'Simulated Instrument',
  actualInstrument: 'Actual Instrument',
  crossCountry: 'Cross-Country',
  nvg: 'NVG',
}

const CLOCKS = [
  { field: 'out', label: 'Out', key: 'out' },
  { field: 'off', label: 'Off', key: 'off' },
  { field: 'on', label: 'On', key: 'on' },
  { field: 'in', label: 'In', key: 'inTime' },
] as const

/** Field diff for one existing entry. Duplicate reviews with several candidates stay on the summary. */
export function reviewFieldChanges(
  kind: string,
  candidateEntryIds: readonly string[] | null | undefined,
  current: PartnerFlightSnapshot | null | undefined,
  proposed: PartnerFlightSnapshot | null | undefined
): ReviewFieldChange[] | null {
  if (kind === 'heuristic_duplicate' && (candidateEntryIds?.length ?? 0) > 1) return null
  if (!current || !proposed) return null
  return diffPartnerFlights(current, proposed)
}

export function diffPartnerFlights(current: PartnerFlightSnapshot, proposed: PartnerFlightSnapshot): ReviewFieldChange[] {
  const changes: ReviewFieldChange[] = []
  const push = (field: string, label: string, yours: string, theirs: string) => {
    if (yours === theirs) return
    changes.push({ field, label, yours, theirs })
  }

  push('date', 'Date', textOf(current.date), textOf(proposed.date))
  push('registration', 'Tail', textOf(current.registration), textOf(proposed.registration))
  push('aircraftMakeModel', 'Type', textOf(current.aircraftMakeModel), textOf(proposed.aircraftMakeModel))
  push('aircraftCategoryClass', 'Category', textOf(current.aircraftCategoryClass), textOf(proposed.aircraftCategoryClass))
  push('flightNumber', 'Flight number', textOf(current.flightNumber), textOf(proposed.flightNumber))
  push('departure', 'From', textOf(current.departure), textOf(proposed.departure))
  push('destination', 'To', textOf(current.destination), textOf(proposed.destination))
  push('route', 'Route', textOf(current.route), textOf(proposed.route))

  for (const clock of CLOCKS) {
    push(clock.field, clock.label, clockText(current.oooi, clock.key), clockText(proposed.oooi, clock.key))
  }
  for (const key of FLIGHT_TIME_KEYS) {
    push(key, TIME_LABELS[key], hoursText(current.flightTime, key), hoursText(proposed.flightTime, key))
  }
  push('categoryClassTime', 'Category time', hoursValue(current.categoryClassTime), hoursValue(proposed.categoryClassTime))
  for (const count of COUNT_FIELDS) {
    push(count.field, count.label, countText(current.performance, count.field), countText(proposed.performance, count.field))
  }
  push('approaches', 'Approaches', approachesText(current.performance), approachesText(proposed.performance))
  push('role', 'Role', textOf(current.role), textOf(proposed.role))
  push('picName', 'PIC name', textOf(current.picName), textOf(proposed.picName))
  push('sicName', 'SIC name', textOf(current.sicName), textOf(proposed.sicName))
  push('remarks', 'Remarks', textOf(current.remarks), textOf(proposed.remarks))
  push('trainingElements', 'Training', textOf(current.trainingElements), textOf(proposed.trainingElements))
  push('trainingInstructor', 'Instructor', textOf(current.trainingInstructor), textOf(proposed.trainingInstructor))
  push('instructorCertificate', 'Certificate', textOf(current.instructorCertificate), textOf(proposed.instructorCertificate))
  push('flightConditions', 'Conditions', listText(current.flightConditions, CONDITION_LABELS), listText(proposed.flightConditions, CONDITION_LABELS))
  push('tags', 'Tags', listText(current.tags), listText(proposed.tags))
  push('logbookType', 'Logbook', logbookText(current.logbookType), logbookText(proposed.logbookType))
  push('originalEntryDate', 'Original date', instantText(current.originalEntryDate), instantText(proposed.originalEntryDate))
  return changes
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function hoursValue(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  const rounded = Math.round(value * 10) / 10
  if (rounded === 0) return ''
  return rounded.toFixed(1)
}

function hoursText(bag: unknown, key: string): string {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return ''
  return hoursValue((bag as Record<string, unknown>)[key])
}

function countText(bag: unknown, key: string): string {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return ''
  const value = (bag as Record<string, unknown>)[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  const rounded = Math.round(value)
  if (rounded === 0) return ''
  return String(rounded)
}

function clockText(oooi: PartnerOooi | null | undefined, key: 'out' | 'off' | 'on' | 'inTime'): string {
  const raw = oooi?.[key]
  const minutes = normalizeOooiOutForMatch(typeof raw === 'string' ? raw : null)
  if (minutes == null) return ''
  const hh = Math.floor(minutes / 60).toString().padStart(2, '0')
  const mm = (minutes % 60).toString().padStart(2, '0')
  return oooi?.isZulu === false ? `${hh}${mm}` : `${hh}${mm}Z`
}

function approachesText(performance: unknown): string {
  if (!performance || typeof performance !== 'object' || Array.isArray(performance)) return ''
  const record = performance as Record<string, unknown>
  const parts: string[] = []
  if (Array.isArray(record.approaches)) {
    for (const item of record.approaches) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const approach = item as Record<string, unknown>
      const type = textOf(approach.type)
      const count = typeof approach.count === 'number' && approach.count > 0 ? String(approach.count) : ''
      if (type && count) parts.push(`${type} ${count}`)
      else if (type) parts.push(type)
      else if (count) parts.push(count)
    }
  } else {
    const type = textOf(record.approachType)
    const count = typeof record.approachCount === 'number' && record.approachCount > 0 ? String(record.approachCount) : ''
    if (type && count) parts.push(`${type} ${count}`)
    else if (count) parts.push(count)
    else if (type) parts.push(type)
  }
  return [...new Set(parts)].sort((a, b) => a.localeCompare(b)).join(', ')
}

function listText(values: unknown, labels?: Record<string, string>): string {
  if (!Array.isArray(values)) return ''
  const items = values
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => labels?.[item] ?? item.trim())
  return [...new Set(items)].sort((a, b) => a.localeCompare(b)).join(', ')
}

function logbookText(value: unknown): string {
  if (value === 'simulator') return 'Simulator'
  if (value === 'flight') return 'Flight'
  return textOf(value)
}

function instantText(value: unknown): string {
  const text = textOf(value)
  if (!text) return ''
  const parsed = Date.parse(text)
  if (Number.isNaN(parsed)) return text
  return new Date(parsed).toISOString().replace('.000Z', 'Z').replace('T', ' ')
}
