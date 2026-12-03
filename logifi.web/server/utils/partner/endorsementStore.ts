import type { PartnerEndorsementSnapshot, StoredEndorsement } from './endorsementModel'

export class EndorsementUniqueConflict extends Error {
  constructor() {
    super('endorsement_unique')
    this.name = 'EndorsementUniqueConflict'
  }
}

export type PartnerEndorsementStore = {
  findExact(studentId: string, importSource: string, externalId: string): Promise<StoredEndorsement | null>
  insert(row: StoredEndorsement): Promise<StoredEndorsement>
  update(row: StoredEndorsement): Promise<StoredEndorsement>
}

export type EndorsementWrite = {
  snapshot: PartnerEndorsementSnapshot
  studentId: string
  instructorId: string | null
  status: 'draft' | 'pending'
  importSource: string
}
