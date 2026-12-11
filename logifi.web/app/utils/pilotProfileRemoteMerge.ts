/** Fields synced between local pilot profile prefs and user_profiles (cloud). */
export type PilotProfileCloudFields = {
  name: string
  callsign: string
  homeBase: string
  certificates: string
  flightGoals: string
  notes: string
  enableMilitaryFields: boolean
  defaultFlightRole: '' | 'PIC' | 'SIC'
  timeDisplay: 'auto' | 'clock' | 'decimal'
  role: 'STUDENT' | 'INSTRUCTOR' | 'DUAL'
  cfiNumber: string
  cfiExpiration: string
  dateOfBirth: string
  placeOfBirth: string
  residentialAddress: string
  residentialCity: string
  residentialState: string
  residentialZip: string
  mailingAddress: string
  mailingCity: string
  mailingState: string
  mailingZip: string
  certificateNumber: string
  medicalClass: string
  medicalExpiresOn: string
}

function isNonemptyString(value: string | null | undefined): boolean {
  return value != null && String(value).trim() !== ''
}

/**
 * During cloud reconcile, fill local fields that still match app defaults with cloud values.
 * Avoids blank/stale local copies wiping good cloud data; intentional edits (non-default local) are kept.
 */
export function fillLocalPilotProfileFromRemoteWhereStillDefault<T extends PilotProfileCloudFields>(
  local: T,
  remote: Partial<PilotProfileCloudFields>,
  defaults: PilotProfileCloudFields
): boolean {
  let changed = false
  const stringKeys: (keyof PilotProfileCloudFields)[] = [
    'name',
    'callsign',
    'homeBase',
    'certificates',
    'flightGoals',
    'notes',
    'cfiNumber',
    'cfiExpiration',
    'dateOfBirth',
    'placeOfBirth',
    'residentialAddress',
    'residentialCity',
    'residentialState',
    'residentialZip',
    'mailingAddress',
    'mailingCity',
    'mailingState',
    'mailingZip',
    'certificateNumber',
    'medicalClass',
    'medicalExpiresOn',
  ]

  for (const key of stringKeys) {
    const localVal = local[key] as string
    const remoteVal = remote[key]
    if (localVal === defaults[key] && isNonemptyString(remoteVal)) {
      ;(local as PilotProfileCloudFields)[key] = String(remoteVal).trim() as never
      changed = true
    }
  }

  if (local.role === defaults.role && (remote.role === 'INSTRUCTOR' || remote.role === 'DUAL')) {
    local.role = remote.role
    changed = true
  }

  if (
    local.defaultFlightRole === defaults.defaultFlightRole &&
    (remote.defaultFlightRole === 'PIC' || remote.defaultFlightRole === 'SIC')
  ) {
    local.defaultFlightRole = remote.defaultFlightRole
    changed = true
  }

  if (
    local.enableMilitaryFields === defaults.enableMilitaryFields &&
    remote.enableMilitaryFields === true
  ) {
    local.enableMilitaryFields = true
    changed = true
  }

  if (
    local.timeDisplay === defaults.timeDisplay &&
    remote.timeDisplay != null &&
    remote.timeDisplay !== defaults.timeDisplay
  ) {
    local.timeDisplay = remote.timeDisplay
    changed = true
  }

  return changed
}