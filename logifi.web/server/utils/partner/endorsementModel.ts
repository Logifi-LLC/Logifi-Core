export type PartnerEndorsementSnapshot = {
  externalId: string
  templateCode: string
  title: string
  renderedBody: string
  regulationRefs: string
  bodyTemplate: string
  fieldValues: Record<string, string>
  expiresAt: string | null
}

export type PartnerEndorsementInput = {
  snapshot: PartnerEndorsementSnapshot
  instructorEmail: string | null
  instructorCfiNumber: string | null
}

export type StoredEndorsement = {
  id: string
  studentId: string
  instructorId: string | null
  status: 'draft' | 'pending' | 'signed' | 'cancelled' | 'imported'
  signatureHash: string | null
  isImported: boolean
  importSource: string
  importExternalId: string
  snapshot: PartnerEndorsementSnapshot
}
