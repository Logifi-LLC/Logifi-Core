import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../app/types/database'
import { sameSnapshot, type PartnerFlightSnapshot, type PartnerOooi } from './flightModel'
import {
  PartnerHashUnreadError,
  PartnerPilotEditedError,
  PartnerUniqueConflict,
  type HashBasis,
  type PartnerFlightStore,
  type StoredFlight,
} from './flightStore'

type Admin = SupabaseClient<Database>
type EntryInsert = Database['public']['Tables']['log_entries']['Insert']

const ENTRY_COLUMNS = [
  'id',
  'user_id',
  'date',
  'role',
  'aircraft_category_class',
  'category_class_time',
  'aircraft_make_model',
  'registration',
  'flight_number',
  'departure',
  'destination',
  'route',
  'training_elements',
  'training_instructor',
  'instructor_certificate',
  'pic_name',
  'sic_name',
  'flight_conditions',
  'tags',
  'remarks',
  'flight_time',
  'performance',
  'oooi',
  'meters',
  'original_entry_date',
  'import_source',
  'fcv_flight_id',
  'import_batch_id',
  'import_metadata',
  'data_hash',
  'version',
  'signature_pending',
  'pending_instructor_id',
  'is_void',
].join(', ')

export function createSupabaseFlightStore(admin: Admin): PartnerFlightStore {
  return {
    async hashBasis(fields) {
      return hashWithDatabase(admin, fields)
    },
    async findById(userId, entryId) {
      const { data, error } = await admin
        .from('log_entries')
        .select(ENTRY_COLUMNS)
        .eq('user_id', userId)
        .eq('id', entryId)
        .maybeSingle()
      if (error) fail('findById')
      if (!data) return null
      const row = data as unknown as EntryRow
      const signed = await signedIds(admin, [row.id])
      return toStored(row, signed.has(row.id))
    },
    async findDeletedExternal(userId, importSource, externalId) {
      const { data, error } = await (
        admin as unknown as {
          from: (table: string) => {
            select: (cols: string) => {
              eq: (col: string, val: string) => {
                eq: (col: string, val: string) => {
                  eq: (col: string, val: string) => {
                    maybeSingle: () => Promise<{ data: { entry_id: string } | null; error: { message?: string } | null }>
                  }
                }
              }
            }
          }
        }
      )
        .from('partner_deleted_externals')
        .select('entry_id')
        .eq('user_id', userId)
        .eq('import_source', importSource)
        .eq('external_id', externalId)
        .maybeSingle()
      if (error) fail('findDeletedExternal')
      return data?.entry_id ? { entryId: data.entry_id } : null
    },
    async findExact(userId, importSource, externalId) {
      const { data, error } = await admin
        .from('log_entries')
        .select(ENTRY_COLUMNS)
        .eq('user_id', userId)
        .eq('import_source', importSource)
        .eq('fcv_flight_id', externalId)
        .maybeSingle()
      if (error) fail('findExact')
      if (!data) return null
      const row = data as unknown as EntryRow
      const signed = await signedIds(admin, [row.id])
      return toStored(row, signed.has(row.id))
    },
    async listOnDate(userId, date) {
      const { data, error } = await admin
        .from('log_entries')
        .select(ENTRY_COLUMNS)
        .eq('user_id', userId)
        .eq('date', date)
        .limit(200)
      if (error) fail('listOnDate')
      const rows = (data ?? []) as unknown as EntryRow[]
      const signed = await signedIds(admin, rows.map((row) => row.id))
      return rows.map((row) => toStored(row, signed.has(row.id)))
    },
    async insert(flight) {
      return commitPartnerEntry(admin, 'insert', flight)
    },
    async update(flight) {
      return commitPartnerEntry(admin, 'update', flight)
    },
    async keepMineState(userId, partnerAppId, externalId, payload) {
      const { data, error } = await admin
        .from('partner_review_items')
        .select('proposed_payload')
        .eq('user_id', userId)
        .eq('partner_app_id', partnerAppId)
        .eq('external_id', externalId)
        .eq('status', 'keep_mine')
      if (error) fail('keepMine')
      const rows = data ?? []
      if (rows.length === 0) return 'none'
      return rows.some((row) => sameSnapshot(row.proposed_payload as PartnerFlightSnapshot, payload)) ? 'same' : 'different'
    },
    async findLatestReview(userId, partnerAppId, externalId) {
      const { data, error } = await admin
        .from('partner_review_items')
        .select('id, status')
        .eq('user_id', userId)
        .eq('partner_app_id', partnerAppId)
        .eq('external_id', externalId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) fail('review')
      return data ? { id: data.id, status: data.status } : null
    },
    async savePendingReview(input) {
      const { data: existing, error: readError } = await admin
        .from('partner_review_items')
        .select('id')
        .eq('user_id', input.userId)
        .eq('partner_app_id', input.partnerAppId)
        .eq('external_id', input.externalId)
        .eq('kind', input.kind)
        .eq('status', 'pending')
        .maybeSingle()
      if (readError) fail('reviewRead')
      if (existing) {
        const { error } = await admin
          .from('partner_review_items')
          .update({
            proposed_payload: input.proposedPayload as Record<string, any>,
            existing_entry_id: input.existingEntryId,
            candidate_entry_ids: input.candidateEntryIds,
            connection_id: input.connectionId,
          })
          .eq('id', existing.id)
          .eq('user_id', input.userId)
        if (error) fail('reviewUpdate')
        return existing.id
      }
      const { data, error } = await admin
        .from('partner_review_items')
        .insert({
          user_id: input.userId,
          partner_app_id: input.partnerAppId,
          connection_id: input.connectionId,
          kind: input.kind,
          external_id: input.externalId,
          existing_entry_id: input.existingEntryId,
          candidate_entry_ids: input.candidateEntryIds,
          proposed_payload: input.proposedPayload as Record<string, any>,
          status: 'pending',
        })
        .select('id')
        .single()
      if (error) {
        if (error.code === '23505') {
          const { data: raced } = await admin
            .from('partner_review_items')
            .select('id')
            .eq('user_id', input.userId)
            .eq('partner_app_id', input.partnerAppId)
            .eq('external_id', input.externalId)
            .eq('kind', input.kind)
            .eq('status', 'pending')
            .maybeSingle()
          if (raced) return raced.id
        }
        fail('reviewInsert')
      }
      return data?.id ?? fail('reviewInsert')
    },
    async ensureBatch(userId, partnerAppId, source, utcDate, externalId) {
      const start = `${utcDate}T00:00:00.000Z`
      const end = new Date(Date.parse(start) + 24 * 60 * 60 * 1000).toISOString()
      const { data, error } = await admin
        .from('import_batches')
        .select('id, import_metadata')
        .eq('user_id', userId)
        .eq('source_type', source)
        .gte('imported_at', start)
        .lt('imported_at', end)
        .limit(20)
      if (error) fail('batchRead')
      const match = (data ?? []).find((row) => {
        const meta = row.import_metadata as { partner_app_id?: string } | null
        return meta?.partner_app_id === partnerAppId
      })
      if (match) {
        const meta = (match.import_metadata ?? {}) as { external_ids?: string[] }
        const ids = Array.isArray(meta.external_ids) ? meta.external_ids : []
        if (!ids.includes(externalId)) {
          await admin
            .from('import_batches')
            .update({
              import_metadata: { ...meta, partner_app_id: partnerAppId, utc_date: utcDate, external_ids: [...ids, externalId] },
              total_entries: ids.length + 1,
            })
            .eq('id', match.id)
            .eq('user_id', userId)
        }
        return match.id
      }
      const { data: created, error: insertError } = await admin
        .from('import_batches')
        .insert({
          user_id: userId,
          source_type: source,
          total_entries: 1,
          successful_imports: 1,
          import_metadata: { partner_app_id: partnerAppId, utc_date: utcDate, external_ids: [externalId] },
        })
        .select('id')
        .single()
      if (insertError || !created) fail('batchInsert')
      return created?.id ?? null
    },
  }
}

async function hashWithDatabase(admin: Admin, fields: HashBasis): Promise<string> {
  const untyped = admin as unknown as {
    rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>
  }
  const text = await untyped.rpc('build_entry_hash_text', {
    p_date: fields.date,
    p_aircraft_make_model: fields.aircraftMakeModel,
    p_registration: fields.registration,
    p_flight_time: fields.flightTime,
    p_performance: fields.performance,
    p_version: fields.version,
    p_meters: fields.meters,
  })
  if (text.error || typeof text.data !== 'string') fail('hashText')
  const hash = await untyped.rpc('compute_entry_hash_from_text', { hash_text: text.data })
  if (hash.error || typeof hash.data !== 'string') fail('hash')
  return hash.data as string
}

async function signedIds(admin: Admin, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const { data, error } = await admin.from('flight_signatures').select('log_entry_id').in('log_entry_id', ids)
  if (error) fail('signatures')
  return new Set((data ?? []).map((row) => row.log_entry_id))
}

function toStored(row: EntryRow, signed: boolean): StoredFlight {
  return {
    id: row.id,
    userId: row.user_id,
    importSource: row.import_source,
    fcvFlightId: row.fcv_flight_id,
    importBatchId: row.import_batch_id,
    importMetadata: row.import_metadata,
    dataHash: row.data_hash || '',
    version: row.version,
    signed,
    isVoid: row.is_void === true,
    signaturePending: row.signature_pending === true,
    pendingInstructorId: row.pending_instructor_id,
    meters: row.meters,
    snapshot: snapshotFromRow(row),
  }
}

function toInsert(flight: StoredFlight): EntryInsert & { logbook_type: string } {
  const snapshot = flight.snapshot
  return {
    id: flight.id,
    user_id: flight.userId,
    date: snapshot.date,
    role: snapshot.role,
    aircraft_category_class: snapshot.aircraftCategoryClass,
    category_class_time: snapshot.categoryClassTime,
    aircraft_make_model: snapshot.aircraftMakeModel,
    registration: snapshot.registration,
    flight_number: snapshot.flightNumber,
    departure: snapshot.departure,
    destination: snapshot.destination,
    route: snapshot.route,
    training_elements: snapshot.trainingElements,
    training_instructor: snapshot.trainingInstructor,
    instructor_certificate: snapshot.instructorCertificate,
    pic_name: snapshot.picName,
    sic_name: snapshot.sicName,
    flight_conditions: snapshot.flightConditions,
    tags: snapshot.tags,
    remarks: snapshot.remarks,
    flight_time: snapshot.flightTime,
    performance: snapshot.performance as Record<string, any>,
    oooi: snapshot.oooi
      ? {
          out: snapshot.oooi.out,
          off: snapshot.oooi.off,
          on: snapshot.oooi.on,
          in: snapshot.oooi.inTime,
          isZulu: snapshot.oooi.isZulu,
        }
      : null,
    meters: flight.meters,
    original_entry_date: snapshot.originalEntryDate,
    import_source: flight.importSource,
    fcv_flight_id: flight.fcvFlightId,
    import_batch_id: flight.importBatchId,
    import_metadata: flight.importMetadata,
    is_imported: true,
    signature_pending: flight.signaturePending,
    pending_instructor_id: flight.pendingInstructorId,
    is_void: flight.isVoid,
    flagged: false,
    logbook_type: snapshot.logbookType,
  }
}

function snapshotFromRow(row: EntryRow): PartnerFlightSnapshot {
  const oooi = oooiFromDb(row.oooi)
  return {
    externalId: row.fcv_flight_id || '',
    date: String(row.date).slice(0, 10),
    role: row.role,
    aircraftCategoryClass: row.aircraft_category_class,
    categoryClassTime: row.category_class_time,
    aircraftMakeModel: row.aircraft_make_model,
    registration: row.registration,
    flightNumber: row.flight_number,
    departure: row.departure,
    destination: row.destination,
    route: row.route || '',
    trainingElements: row.training_elements,
    trainingInstructor: row.training_instructor,
    instructorCertificate: row.instructor_certificate,
    picName: row.pic_name,
    sicName: row.sic_name,
    flightConditions: row.flight_conditions ?? [],
    tags: row.tags ?? [],
    remarks: row.remarks,
    flightTime: numbersOnly(row.flight_time),
    performance: row.performance ?? {},
    oooi,
    logbookType: 'flight',
    originalEntryDate: row.original_entry_date,
  }
}

function oooiFromDb(value: Record<string, unknown> | null): PartnerOooi | null {
  if (!value) return null
  return {
    out: stringOrNull(value.out),
    off: stringOrNull(value.off),
    on: stringOrNull(value.on),
    inTime: stringOrNull(value.in),
    isZulu: value.isZulu !== false,
  }
}

function numbersOnly(value: Record<string, unknown> | null): Record<string, number> {
  const hours: Record<string, number> = {}
  if (!value) return hours
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'number' && Number.isFinite(item)) hours[key] = item
  }
  return hours
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}

type EntryRow = {
  id: string
  user_id: string
  date: string
  role: string
  aircraft_category_class: string
  category_class_time: number | null
  aircraft_make_model: string
  registration: string
  flight_number: string | null
  departure: string
  destination: string
  route: string | null
  training_elements: string | null
  training_instructor: string | null
  instructor_certificate: string | null
  pic_name: string | null
  sic_name: string | null
  flight_conditions: string[] | null
  tags: string[] | null
  remarks: string | null
  flight_time: Record<string, unknown> | null
  performance: Record<string, unknown> | null
  oooi: Record<string, unknown> | null
  meters: Record<string, unknown> | null
  original_entry_date: string | null
  import_source: string | null
  fcv_flight_id: string | null
  import_batch_id: string | null
  import_metadata: Record<string, unknown> | null
  data_hash: string | null
  version: number
  signature_pending: boolean
  pending_instructor_id: string | null
  is_void: boolean
}

export async function loadActiveRoster(admin: Admin, userId: string) {
  const { data, error } = await admin
    .from('instructor_student_relationships')
    .select('instructor_id')
    .eq('student_id', userId)
    .eq('status', 'ACTIVE')
  if (error) fail('roster')
  const ids = (data ?? []).map((row) => row.instructor_id)
  if (ids.length === 0) return []
  const { data: profiles, error: profileError } = await admin.from('user_profiles').select('id, cfi_number').in('id', ids)
  if (profileError) fail('rosterProfile')
  const rows = []
  for (const instructorId of ids) {
    const { data: user, error: userError } = await admin.auth.admin.getUserById(instructorId)
    if (userError) fail('rosterUser')
    rows.push({
      instructorId,
      email: user.user?.email ?? null,
      cfiNumber: profiles?.find((profile) => profile.id === instructorId)?.cfi_number ?? null,
    })
  }
  return rows
}

export function isPartnerUniqueViolation(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false
  if (error.code === '23505') return true
  const message = error.message ?? ''
  return message.includes('23505') || /duplicate key|unique constraint/i.test(message)
}

export function isPartnerPilotEdited(error: { message?: string | null } | null): boolean {
  return (error?.message ?? '').includes('partner_pilot_edited')
}

type CommitRow = {
  id?: string
  data_hash?: string | null
  version?: number
  import_metadata?: Record<string, unknown> | null
}

async function commitPartnerEntry(admin: Admin, mode: 'insert' | 'update', flight: StoredFlight): Promise<StoredFlight> {
  const untyped = admin as unknown as {
    rpc(
      name: string,
      args: Record<string, unknown>
    ): Promise<{ data: unknown; error: { message?: string; code?: string } | null }>
  }
  const { data, error } = await untyped.rpc('partner_commit_log_entry', {
    p_mode: mode,
    p_row: {
      ...toInsert(flight),
      ...(mode === 'update' && flight.expectedVersion != null ? { expected_version: flight.expectedVersion } : {}),
    },
  })
  if (error) {
    if (isPartnerUniqueViolation(error)) throw new PartnerUniqueConflict()
    if (isPartnerPilotEdited(error)) throw new PartnerPilotEditedError()
    // Tombstone insert: retry applyPartnerFlight so findDeletedExternal returns needs_review.
    if ((error.message ?? '').includes('partner_deleted')) throw new PartnerUniqueConflict()
    throw new PartnerHashUnreadError()
  }
  const recorded = recordedHash(firstCommitRow(data))
  if (!recorded) throw new PartnerHashUnreadError()
  return {
    ...flight,
    id: recorded.id,
    dataHash: recorded.hash,
    version: recorded.version,
    importMetadata: recorded.metadata,
  }
}

function firstCommitRow(data: unknown): CommitRow | null {
  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row !== 'object') return null
  return row as CommitRow
}

function recordedHash(row: CommitRow | null): { id: string; hash: string; version: number; metadata: Record<string, unknown> } | null {
  const hash = row?.data_hash
  const id = typeof row?.id === 'string' ? row.id : ''
  const metadata = row?.import_metadata && typeof row.import_metadata === 'object' ? row.import_metadata : null
  const baseline = metadata && typeof metadata.last_partner_data_hash === 'string' ? metadata.last_partner_data_hash : ''
  if (!id || !hash || baseline !== hash) return null
  return { id, hash, version: row?.version ?? 1, metadata }
}

function fail(step: string): never {
  console.error(`partner flight store failed: ${step}`)
  throw new Error('partner_flight_store')
}
