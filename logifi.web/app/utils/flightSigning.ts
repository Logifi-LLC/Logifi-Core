import type { LogEntry } from './logbookTypes'

export type SignatureRequirementEntry = Pick<LogEntry, 'flightTime'> & {
  isImported?: boolean | null
  isVoid?: boolean | null
  importSource?: string | null
}

/**
 * Dual Received time > 0 may receive an instructor signature.
 * Digifi, CSV, and paper imports never require Logifi electronic signing.
 * Partner lesson drafts (`import_source` starting with `partner:`) do, when dual > 0.
 * Callers that only pass `isImported` keep the old skip. Void amendments never require signing.
 */
export function requiresInstructorSignature(
  entry: SignatureRequirementEntry | null | undefined
): boolean {
  if (!entry?.flightTime) return false
  if (entry.isVoid === true) return false
  const dual = Number(entry.flightTime.dual ?? 0)
  if (!Number.isFinite(dual) || dual <= 0) return false
  if (entry.isImported === true && !isPartnerImport(entry.importSource)) return false
  return true
}

export function isPartnerImport(importSource: string | null | undefined): boolean {
  return typeof importSource === 'string' && importSource.startsWith('partner:')
}

/** True when electronic / QR signing must refuse this row (paper, CSV, Digifi). Partner lessons stay signable. */
export function importedEntryBlocksElectronicSign(
  isImported: boolean | null | undefined,
  importSource: string | null | undefined
): boolean {
  if (isImported !== true) return false
  return !isPartnerImport(importSource)
}

/** Shown when a partner lesson would otherwise look like ordinary imported history. */
export function partnerUnsignedDraftLabel(importSource: string | null | undefined): string | null {
  if (!isPartnerImport(importSource)) return null
  const slug = importSource!.slice('partner:'.length).trim()
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null
  const name = slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
  return `Unsigned draft from ${name}. Sign in Logifi.`
}

/**
 * Same filter as list_pending_signatures_for_instructor: pending flag, this instructor,
 * and no flight_signatures row. Import source is not part of that filter.
 */
export function matchesPendingInstructorInbox(entry: {
  signaturePending?: boolean | null
  pendingInstructorId?: string | null
  signed?: boolean | null
}, instructorId: string): boolean {
  return entry.signaturePending === true && entry.pendingInstructorId === instructorId && entry.signed !== true
}
