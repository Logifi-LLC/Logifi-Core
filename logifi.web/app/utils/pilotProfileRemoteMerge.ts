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

const CLOUD_FIELD_KEYS = Object.keys({
  name: '',
  callsign: '',
  homeBase: '',
  certificates: '',
  flightGoals: '',
  notes: '',
  enableMilitaryFields: false,
  defaultFlightRole: '',
  timeDisplay: 'auto',
  role: 'STUDENT',
  cfiNumber: '',
  cfiExpiration: '',
  dateOfBirth: '',
  placeOfBirth: '',
  residentialAddress: '',
  residentialCity: '',
  residentialState: '',
  residentialZip: '',
  mailingAddress: '',
  mailingCity: '',
  mailingState: '',
  mailingZip: '',
  certificateNumber: '',
  medicalClass: '',
  medicalExpiresOn: '',
}) as (keyof PilotProfileCloudFields)[]

function isNonemptyString(value: string | null | undefined): boolean {
  return value != null && String(value).trim() !== ''
}

/** Non-default field values the user has intentionally set on this device. */
export function pilotProfileLocalEdits<T extends PilotProfileCloudFields>(
  local: T,
  defaults: PilotProfileCloudFields
): Partial<PilotProfileCloudFields> {
  const edits: Partial<PilotProfileCloudFields> = {}
  for (const key of CLOUD_FIELD_KEYS) {
    if (local[key] !== defaults[key]) {
      edits[key] = local[key] as never
    }
  }
  return edits
}

export function applyPilotProfileLocalEdits<T extends PilotProfileCloudFields>(
  local: T,
  edits: Partial<PilotProfileCloudFields>,
  defaults: PilotProfileCloudFields
): void {
  for (const key of CLOUD_FIELD_KEYS) {
    const val = edits[key]
    if (val !== undefined && val !== defaults[key]) {
      ;(local as PilotProfileCloudFields)[key] = val as never
    }
  }
}

/**
 * Apply cloud row onto local while keeping real local edits (non-default values).
 * Fills remaining default-empty local fields from cloud.
 */
export function mergePilotProfileFromRemoteIntoLocal<T extends PilotProfileCloudFields>(
  local: T,
  remote: Partial<PilotProfileCloudFields>,
  defaults: PilotProfileCloudFields
): boolean {
  const edits = pilotProfileLocalEdits(local, defaults)
  Object.assign(local, defaults, remote)
  applyPilotProfileLocalEdits(local, edits, defaults)
  return fillLocalPilotProfileFromRemoteWhereStillDefault(local, remote, defaults)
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

/** Merge JSON preferences for upsert: keep unknown cloud keys; overlay managed local fields. */
export function mergePilotProfilePreferencesForUpsert(
  remotePreferences: Record<string, unknown> | null | undefined,
  localPreferences: Record<string, unknown>
): Record<string, unknown> {
  const base =
    remotePreferences && typeof remotePreferences === 'object' && !Array.isArray(remotePreferences)
      ? { ...remotePreferences }
      : {}
  return { ...base, ...localPreferences }
}

export type PilotProfileReconcileResult = {
  /** Local fields changed during reconcile */
  changed: boolean
  /** Push local (merged) state to Supabase */
  shouldFlush: boolean
  /** Mark envelope clean after reconcile without flush */
  markClean: boolean
}

/**
 * Reconcile local pilot profile with cloud row.
 * Used when local may be dirty or locally newer; remote newer with a clean envelope.
 */
export function reconcilePilotProfileWithRemote<T extends PilotProfileCloudFields>(
  local: T,
  remote: Partial<PilotProfileCloudFields>,
  defaults: PilotProfileCloudFields,
  opts: { dirty: boolean; localUpdatedAt: number; remoteUpdatedAt: number }
): PilotProfileReconcileResult {
  const localWinsOnClock = opts.localUpdatedAt > opts.remoteUpdatedAt && opts.localUpdatedAt > 0

  if (opts.dirty) {
    const changed = fillLocalPilotProfileFromRemoteWhereStillDefault(local, remote, defaults)
    return { changed, shouldFlush: true, markClean: false }
  }

  if (localWinsOnClock) {
    const changed = mergePilotProfileFromRemoteIntoLocal(local, remote, defaults)
    return { changed, shouldFlush: false, markClean: true }
  }

  const changed = mergePilotProfileFromRemoteIntoLocal(local, remote, defaults)
  return { changed, shouldFlush: false, markClean: true }
}