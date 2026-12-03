export const PARTNER_BODY_LIMIT = 256 * 1024

export type PartnerOooi = {
  out: string | null
  off: string | null
  on: string | null
  inTime: string | null
  isZulu: boolean
}

export type PartnerFlightSnapshot = {
  externalId: string
  date: string
  role: string
  aircraftCategoryClass: string
  categoryClassTime: number | null
  aircraftMakeModel: string
  registration: string
  flightNumber: string | null
  departure: string
  destination: string
  route: string
  trainingElements: string | null
  trainingInstructor: string | null
  instructorCertificate: string | null
  picName: string | null
  sicName: string | null
  flightConditions: string[]
  tags: string[]
  remarks: string | null
  flightTime: Record<string, number>
  performance: Record<string, unknown>
  oooi: PartnerOooi | null
  logbookType: 'flight' | 'simulator'
  originalEntryDate: string | null
}

export type PartnerFlightInput = {
  snapshot: PartnerFlightSnapshot
  instructorEmail: string | null
  instructorCfiNumber: string | null
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`
}

export function sameSnapshot(left: PartnerFlightSnapshot, right: PartnerFlightSnapshot): boolean {
  return stableStringify(left) === stableStringify(right)
}

const FLIGHT_TIME_KEYS = [
  'total',
  'pic',
  'sic',
  'dual',
  'solo',
  'night',
  'nvg',
  'actualInstrument',
  'simulatedInstrument',
  'dualGiven',
  'crossCountry',
  'ffs',
  'ftd',
  'atd',
] as const

export function hashBasis(snapshot: PartnerFlightSnapshot, meters: Record<string, unknown> | null, version: number) {
  return {
    date: snapshot.date,
    aircraftMakeModel: snapshot.aircraftMakeModel,
    registration: snapshot.registration,
    flightTime: snapshot.flightTime,
    performance: snapshot.performance,
    meters,
    version,
  }
}
export { FLIGHT_TIME_KEYS }
