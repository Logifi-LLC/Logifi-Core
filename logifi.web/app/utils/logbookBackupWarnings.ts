export type FullBackupCloudSection =
  | 'endorsements'
  | 'flight_signatures'
  | 'audit_trail'
  | 'storage_attachments'

const SECTION_LABELS: Record<FullBackupCloudSection, string> = {
  endorsements: 'endorsements',
  flight_signatures: 'signatures',
  audit_trail: 'audit trail',
  storage_attachments: 'attachments',
}

export function formatFullBackupSkippedSections(sections: readonly FullBackupCloudSection[]): string {
  const unique = [...new Set(sections)]
  return unique.map((key) => SECTION_LABELS[key]).join(', ')
}

export function fullBackupSavedToast(input: {
  skippedCloudSections: readonly FullBackupCloudSection[]
  offline: boolean
}): { message: string; type: 'success' | 'warning' } {
  if (input.skippedCloudSections.length === 0) {
    return { message: 'Full backup saved', type: 'success' }
  }
  const items = formatFullBackupSkippedSections(input.skippedCloudSections)
  if (input.offline) {
    return {
      message: `Local backup saved. Offline, so cloud-only items (${items}) were not included.`,
      type: 'warning',
    }
  }
  return {
    message: `Local backup saved. Some cloud-only items (${items}) could not be downloaded.`,
    type: 'warning',
  }
}

export function jsonBackupSavedToast(input: {
  skippedCloudSections: readonly FullBackupCloudSection[]
  offline: boolean
}): { message: string; type: 'success' | 'warning' } {
  if (input.skippedCloudSections.length === 0) {
    return { message: 'JSON backup saved', type: 'success' }
  }
  const items = formatFullBackupSkippedSections(input.skippedCloudSections)
  if (input.offline) {
    return {
      message: `Local JSON backup saved. Offline, so cloud-only items (${items}) were not included.`,
      type: 'warning',
    }
  }
  return {
    message: `Local JSON backup saved. Some cloud-only items (${items}) could not be downloaded.`,
    type: 'warning',
  }
}