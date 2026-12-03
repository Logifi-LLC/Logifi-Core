import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../app/types/database'
import type { PartnerEndorsementSnapshot, StoredEndorsement } from './endorsementModel'
import { EndorsementUniqueConflict, type PartnerEndorsementStore } from './endorsementStore'

type Admin = SupabaseClient<Database>
type Insert = Database['public']['Tables']['endorsements']['Insert']

const COLUMNS = [
  'id',
  'student_id',
  'instructor_id',
  'template_code',
  'regulation_refs',
  'title',
  'body_template',
  'field_values',
  'rendered_body',
  'status',
  'expires_at',
  'signature_hash',
  'is_imported',
  'import_source',
  'import_external_id',
].join(', ')

export function createSupabaseEndorsementStore(admin: Admin): PartnerEndorsementStore {
  return {
    async findExact(studentId, importSource, externalId) {
      const { data, error } = await admin
        .from('endorsements')
        .select(COLUMNS)
        .eq('student_id', studentId)
        .eq('import_source', importSource)
        .eq('import_external_id', externalId)
        .maybeSingle()
      if (error) fail('find')
      return data ? toStored(data as unknown as EndorsementRow) : null
    },
    async insert(row) {
      assertUnsigned(row)
      const { data, error } = await admin.from('endorsements').insert(toRow(row)).select('id').single()
      if (error) {
        if (error.code === '23505') throw new EndorsementUniqueConflict()
        fail('insert')
      }
      return { ...row, id: data?.id ?? row.id }
    },
    async update(row) {
      assertUnsigned(row)
      const { id: _id, student_id: _student, ...rest } = toRow(row)
      const { error } = await admin.from('endorsements').update(rest).eq('id', row.id).eq('student_id', row.studentId)
      if (error) fail('update')
      return row
    },
  }
}

function assertUnsigned(row: StoredEndorsement) {
  if (row.status !== 'draft' && row.status !== 'pending') fail('status')
  if (row.signatureHash || row.isImported) fail('signature')
}

function toRow(row: StoredEndorsement): Insert {
  return {
    id: row.id,
    student_id: row.studentId,
    instructor_id: row.instructorId,
    template_code: row.snapshot.templateCode,
    regulation_refs: row.snapshot.regulationRefs,
    title: row.snapshot.title,
    body_template: row.snapshot.bodyTemplate,
    field_values: row.snapshot.fieldValues,
    rendered_body: row.snapshot.renderedBody,
    status: row.status === 'pending' ? 'pending' : 'draft',
    expires_at: row.snapshot.expiresAt,
    signed_at: null,
    signature_hash: null,
    is_imported: false,
    import_source: row.importSource,
    import_external_id: row.importExternalId,
  }
}

function toStored(row: EndorsementRow): StoredEndorsement {
  return {
    id: row.id,
    studentId: row.student_id,
    instructorId: row.instructor_id,
    status: row.status,
    signatureHash: row.signature_hash,
    isImported: row.is_imported === true,
    importSource: row.import_source || '',
    importExternalId: row.import_external_id || '',
    snapshot: snapshotFrom(row),
  }
}

function snapshotFrom(row: EndorsementRow): PartnerEndorsementSnapshot {
  return {
    externalId: row.import_external_id || '',
    templateCode: row.template_code,
    title: row.title,
    renderedBody: row.rendered_body,
    regulationRefs: row.regulation_refs,
    bodyTemplate: row.body_template,
    fieldValues: row.field_values ?? {},
    expiresAt: row.expires_at,
  }
}

type EndorsementRow = {
  id: string
  student_id: string
  instructor_id: string | null
  template_code: string
  regulation_refs: string
  title: string
  body_template: string
  field_values: Record<string, string> | null
  rendered_body: string
  status: StoredEndorsement['status']
  expires_at: string | null
  signature_hash: string | null
  is_imported: boolean
  import_source: string | null
  import_external_id: string | null
}

function fail(step: string): never {
  console.error(`partner endorsement store failed: ${step}`)
  throw new Error('partner_endorsement_store')
}
