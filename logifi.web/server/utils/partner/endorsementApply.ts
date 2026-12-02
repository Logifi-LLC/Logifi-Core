import { randomUUID } from 'node:crypto'
import type { PartnerEndorsementInput } from './endorsementModel'
import { EndorsementUniqueConflict, type PartnerEndorsementStore, type StoredEndorsement } from './endorsementStore'
import { resolveInstructorId, type InstructorRosterRow } from './instructorHint'

export type EndorsementWriteContext = {
  userId: string
  slug: string
}

export type EndorsementWriteResult =
  | { status: 'created'; endorsementId: string; externalId: string; httpStatus: 201 }
  | { status: 'updated'; endorsementId: string; externalId: string; httpStatus: 200 }
  | {
      status: 'locked'
      reason: 'signed' | 'cancelled'
      endorsementId: string
      externalId: string
      httpStatus: 409
    }

export async function applyPartnerEndorsement(
  store: PartnerEndorsementStore,
  context: EndorsementWriteContext,
  input: PartnerEndorsementInput,
  roster: InstructorRosterRow[],
  attempt = 0
): Promise<EndorsementWriteResult> {
  const source = `partner:${context.slug}`
  try {
    const existing = await store.findExact(context.userId, source, input.snapshot.externalId)
    if (existing && existing.status !== 'draft' && existing.status !== 'pending') {
      return {
        status: 'locked',
        reason: existing.status === 'signed' ? 'signed' : 'cancelled',
        endorsementId: existing.id,
        externalId: input.snapshot.externalId,
        httpStatus: 409,
      }
    }
    const instructorId = assignedInstructor(context.userId, roster, input, existing)
    const row: StoredEndorsement = {
      id: existing?.id ?? randomUUID(),
      studentId: context.userId,
      instructorId,
      status: instructorId ? 'pending' : 'draft',
      signatureHash: null,
      isImported: false,
      importSource: source,
      importExternalId: input.snapshot.externalId,
      snapshot: input.snapshot,
    }
    const saved = existing ? await store.update(row) : await store.insert(row)
    return {
      status: existing ? 'updated' : 'created',
      endorsementId: saved.id,
      externalId: input.snapshot.externalId,
      httpStatus: existing ? 200 : 201,
    }
  } catch (error) {
    if (error instanceof EndorsementUniqueConflict && attempt < 1) {
      return applyPartnerEndorsement(store, context, input, roster, attempt + 1)
    }
    throw error
  }
}

function assignedInstructor(
  studentId: string,
  roster: InstructorRosterRow[],
  input: PartnerEndorsementInput,
  existing: StoredEndorsement | null
): string | null {
  if (!hintPresent(input)) return existing?.instructorId ?? null
  const resolved = resolveInstructorId(roster, {
    email: input.instructorEmail,
    cfiNumber: input.instructorCfiNumber,
  })
  if (!resolved || resolved === studentId) return existing?.instructorId ?? null
  return resolved
}

function hintPresent(input: PartnerEndorsementInput): boolean {
  return Boolean(input.instructorEmail || input.instructorCfiNumber)
}

/** sign_endorsement rejects is_imported or status imported. Partner drafts must stay signable. */
export function endorsementDraftIsSignable(row: Pick<StoredEndorsement, 'isImported' | 'status' | 'signatureHash'>): boolean {
  return row.isImported === false && row.signatureHash == null && (row.status === 'draft' || row.status === 'pending')
}
