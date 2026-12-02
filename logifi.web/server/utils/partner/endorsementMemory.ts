import type { StoredEndorsement } from './endorsementModel'
import { EndorsementUniqueConflict, type PartnerEndorsementStore } from './endorsementStore'

export function createMemoryEndorsementStore() {
  const rows: StoredEndorsement[] = []
  const flags = { missExactOnce: false }

  const store: PartnerEndorsementStore = {
    async findExact(studentId, importSource, externalId) {
      if (flags.missExactOnce) {
        flags.missExactOnce = false
        return null
      }
      return (
        rows.find(
          (row) =>
            row.studentId === studentId && row.importSource === importSource && row.importExternalId === externalId
        ) ?? null
      )
    },
    async insert(row) {
      const clash = rows.some(
        (item) =>
          item.studentId === row.studentId &&
          item.importSource === row.importSource &&
          item.importExternalId === row.importExternalId
      )
      if (clash) throw new EndorsementUniqueConflict()
      if (row.status === 'signed' || row.signatureHash || row.isImported) throw new Error('unsigned_only')
      rows.push(row)
      return row
    },
    async update(row) {
      const index = rows.findIndex((item) => item.id === row.id)
      if (index < 0) throw new Error('missing')
      if (row.status === 'signed' || row.signatureHash || row.isImported) throw new Error('unsigned_only')
      rows[index] = row
      return row
    },
  }

  return { store, rows, flags }
}
