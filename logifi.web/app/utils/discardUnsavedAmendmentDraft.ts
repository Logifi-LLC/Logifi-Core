import type { LogEntry } from './logbookTypes'

export function withoutUnsavedAmendmentDraft(
  entries: readonly LogEntry[],
  draftId: string,
  amendsEntryId?: string | null,
  hasDataHash?: boolean
): LogEntry[] {
  const draft = entries.find((entry) => entry.id === draftId)
  const amends = amendsEntryId !== undefined ? amendsEntryId : draft?.amendsEntryId
  const hashed = hasDataHash !== undefined ? hasDataHash : Boolean(draft?.dataHash)
  if (!amends || hashed) return [...entries]
  return entries.filter((entry) => entry.id !== draftId)
}
