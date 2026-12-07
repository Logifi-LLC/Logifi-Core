import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../app/types/database'
import { LOG_ENTRIES_MAPPED_COLUMNS, mapSupabaseRowToLogEntry } from '../../../app/utils/logEntrySupabaseRow'
import type { LogEntry } from '../../../app/utils/logbookTypes'
import { parseTimeDisplayMode, type TimeDisplayMode } from '../../../app/utils/timeDisplay'
import type { EndorsementRow } from './readLogbook'
import type { ReadQuery } from './readQuery'

type Admin = SupabaseClient<Database>

const ENTRY_PAGE = 1000
const ENTRY_CAP = 20000
const ENDORSEMENT_CAP = 2000

const ENTRY_COLUMNS = LOG_ENTRIES_MAPPED_COLUMNS.join(',')

const PROFILE_WITH_MEDICAL =
  'id, full_name, certificate_number, preferences, cfi_number, cfi_expiration, medical_class, medical_expires_on'
const PROFILE_WITHOUT_MEDICAL =
  'id, full_name, certificate_number, preferences, cfi_number, cfi_expiration'

export type PublicProfile = {
  name: string | null
  certificates: string | null
  certificateNumber: string | null
  cfi: { number: string | null; expiresOn: string | null } | null
  medical: { class: string; expiresOn: string } | null
}

export async function loadOwnedEntries(admin: Admin, userId: string, query: ReadQuery): Promise<LogEntry[]> {
  const rows: LogEntry[] = []
  let offset = 0
  for (;;) {
    let request = admin.from('log_entries').select(ENTRY_COLUMNS).eq('user_id', userId)
    if (query.from) request = request.gte('date', query.from)
    if (query.to) request = request.lte('date', query.to)
    if (query.role) request = request.eq('role', query.role)
    const { data, error } = await request
      .order('date', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + ENTRY_PAGE - 1)
    if (error) fail('entries')
    const batch = data ?? []
    if (batch.some((row) => row.user_id !== userId)) fail('owner')
    for (const row of batch) rows.push(mapSupabaseRowToLogEntry(row))
    if (rows.length > ENTRY_CAP) fail('cap')
    if (batch.length < ENTRY_PAGE) return rows
    offset += ENTRY_PAGE
  }
}

export async function loadOwnedEndorsements(admin: Admin, userId: string): Promise<EndorsementRow[]> {
  const { data, error } = await admin
    .from('endorsements')
    .select('id, student_id, title, template_code, regulation_refs, status, rendered_body, signed_at, expires_at, import_source, created_at')
    .eq('student_id', userId)
    .order('created_at', { ascending: false })
    .limit(ENDORSEMENT_CAP + 1)
  if (error) fail('endorsements')
  const rows = data ?? []
  if (rows.length > ENDORSEMENT_CAP) fail('cap')
  if (rows.some((row) => row.student_id !== userId)) fail('owner')
  return rows.map((row) => ({
    id: row.id,
    student_id: row.student_id,
    title: row.title,
    template_code: row.template_code,
    regulation_refs: row.regulation_refs,
    status: row.status,
    rendered_body: row.rendered_body,
    signed_at: row.signed_at,
    expires_at: row.expires_at,
    import_source: row.import_source,
    created_at: row.created_at,
  }))
}

export async function loadOwnedProfile(admin: Admin, userId: string): Promise<PublicProfile | null> {
  const first = await admin.from('user_profiles').select(PROFILE_WITH_MEDICAL).eq('id', userId).maybeSingle()
  const missingMedical = Boolean(first.error && /medical_class|medical_expires_on/.test(first.error.message || ''))
  const result = missingMedical
    ? await admin.from('user_profiles').select(PROFILE_WITHOUT_MEDICAL).eq('id', userId).maybeSingle()
    : first
  if (result.error || !result.data) {
    if (result.error) fail('profile')
    return null
  }
  if (result.data.id !== userId) fail('owner')
  return toPublicProfile(result.data, missingMedical)
}

function toPublicProfile(
  row: {
    id?: string
    full_name: string | null
    certificate_number: string | null
    preferences: Record<string, unknown> | null
    cfi_number: string | null
    cfi_expiration: string | null
    medical_class?: string | null
    medical_expires_on?: string | null
  },
  medicalUnavailable: boolean
): PublicProfile {
  const certificates = preferenceText(row.preferences, 'certificates')
  const cfiNumber = textOrNull(row.cfi_number)
  const cfiExpires = dayOrNull(row.cfi_expiration)
  const medicalClass = medicalUnavailable ? null : textOrNull(row.medical_class)
  const medicalExpires = medicalUnavailable ? null : dayOrNull(row.medical_expires_on)
  return {
    name: textOrNull(row.full_name),
    certificates,
    certificateNumber: textOrNull(row.certificate_number),
    cfi: cfiNumber || cfiExpires ? { number: cfiNumber, expiresOn: cfiExpires } : null,
    medical: medicalClass && medicalExpires ? { class: medicalClass, expiresOn: medicalExpires } : null,
  }
}

export async function loadTimeDisplayMode(admin: Admin, userId: string): Promise<TimeDisplayMode> {
  try {
    const result = await admin.from('user_profiles').select('preferences').eq('id', userId).maybeSingle()
    if (result.error || !result.data) return 'auto'
    const prefs = result.data.preferences
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return 'auto'
    return parseTimeDisplayMode((prefs as Record<string, unknown>).timeDisplay)
  } catch {
    return 'auto'
  }
}

function preferenceText(preferences: Record<string, unknown> | null, key: string): string | null {
  const value = preferences?.[key]
  return typeof value === 'string' && value.trim() ? value : null
}

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function dayOrNull(value: string | null | undefined): string | null {
  if (!value) return null
  return value.slice(0, 10)
}

function fail(step: string): never {
  console.error(`partner read failed: ${step}`)
  throw new Error('partner_read')
}
