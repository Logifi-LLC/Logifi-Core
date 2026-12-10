import type { LogEntry } from '~/utils/logbookTypes'
import {
  buildFullBackupZipFilename,
  buildLogbookJsonBackupFilename,
  buildLogbookJsonBackupString,
} from '~/utils/logbookJsonBackup'
import { buildFullBackupZip } from '~/utils/fullBackupZip'
import type { FullBackupProgress } from '~/utils/fullBackupTypes'
import { saveBackupDownload } from '~/utils/saveBackupDownload'
import { useExport } from '~/composables/useExport'
import { supabase } from '~/lib/supabase'
import { sanitizeBackupEndorsement } from '~/utils/logbookBackupRecords'
import { flightSignatureFromRow, asReadOnlyBackupSignature } from '~/utils/flightSignatureDisplay'
import {
  getAllEndorsementsForUser,
  toPublicEndorsementRow,
} from '~/utils/endorsementIndexedDB'
import { initIndexedDB } from '~/utils/indexedDB'
import { FULL_BACKUP_REMOTE_TIMEOUT_MS, withTimeout } from '~/utils/promiseTimeout'
import type { FullBackupCloudSection } from '~/utils/logbookBackupWarnings'

export type FullBackupPrepareResult = {
  json: string
  skippedCloudSections: FullBackupCloudSection[]
}

export function useLogbookFullBackup() {
  const { prepareEntriesForExport } = useExport()

  async function loadLocalBackupEndorsements(userId: string) {
    await initIndexedDB()
    const rows = await getAllEndorsementsForUser(userId)
    return rows
      .filter((row) => row.status !== 'cancelled')
      .map((row) => sanitizeBackupEndorsement(toPublicEndorsementRow(row)))
      .filter((row): row is NonNullable<typeof row> => row !== null)
  }

  async function fetchRemoteBackupEndorsements() {
    const { data: endorsementRows, error: endorsementError } = await withTimeout(
      supabase
        .from('endorsements')
        .select(
          'id, student_id, instructor_id, template_code, title, rendered_body, status, signed_at, cfi_number, cfi_expiration, instructor_full_name, is_imported'
        )
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false }),
      FULL_BACKUP_REMOTE_TIMEOUT_MS,
      'Backup endorsements'
    )

    if (endorsementError) {
      throw endorsementError
    }

    const endorsements: ReturnType<typeof sanitizeBackupEndorsement>[] = []
    for (const row of endorsementRows ?? []) {
      const sanitized = sanitizeBackupEndorsement(row)
      if (sanitized) endorsements.push(sanitized)
    }
    return endorsements
  }

  async function fetchOwnerBackupExtras(
    entries: LogEntry[],
    userId: string,
    options: { offline: boolean }
  ): Promise<{
    endorsements: ReturnType<typeof sanitizeBackupEndorsement>[]
    flightSignatures: ReturnType<typeof asReadOnlyBackupSignature>[]
    skippedCloudSections: FullBackupCloudSection[]
  }> {
    const skippedCloudSections: FullBackupCloudSection[] = []
    let endorsements: ReturnType<typeof sanitizeBackupEndorsement>[] = []

    if (options.offline) {
      endorsements = await loadLocalBackupEndorsements(userId)
      skippedCloudSections.push('flight_signatures')
    } else {
      try {
        endorsements = await fetchRemoteBackupEndorsements()
      } catch (err) {
        console.warn('[backup] endorsements fetch failed:', err)
        skippedCloudSections.push('endorsements')
        try {
          endorsements = await loadLocalBackupEndorsements(userId)
        } catch {
          endorsements = []
        }
      }
    }

    const flightSignatures: ReturnType<typeof asReadOnlyBackupSignature>[] = []

    if (!options.offline) {
      const ids = entries.map((entry) => entry.id).filter(Boolean)
      const CHUNK = 100
      let signatureFetchFailed = false
      try {
        for (let i = 0; i < ids.length; i += CHUNK) {
          const chunk = ids.slice(i, i + CHUNK)
          const { data: signatureRows, error: signatureError } = await withTimeout(
            supabase
              .from('flight_signatures')
              .select(
                'log_entry_id, signer_name, guest_name, signer_certificate_number, guest_certificate_number, signer_certificate_expiration, signed_at, drawn_signature_url, sign_method'
              )
              .in('log_entry_id', chunk),
            FULL_BACKUP_REMOTE_TIMEOUT_MS,
            'Backup flight signatures'
          )
          if (signatureError) {
            signatureFetchFailed = true
            break
          }
          for (const row of signatureRows ?? []) {
            flightSignatures.push(
              asReadOnlyBackupSignature(flightSignatureFromRow(row))
            )
          }
        }
      } catch (err) {
        console.warn('[backup] flight_signatures fetch failed:', err)
        signatureFetchFailed = true
      }
      if (signatureFetchFailed) {
        skippedCloudSections.push('flight_signatures')
      }
    }

    return {
      endorsements: endorsements.filter(
        (row): row is NonNullable<typeof row> => row !== null
      ),
      flightSignatures,
      skippedCloudSections,
    }
  }

  async function prepareJsonString(
    entries: LogEntry[],
    pilotProfile: Record<string, unknown> | null,
    options: { userId: string; offline: boolean; includeAuditTrail?: boolean }
  ): Promise<FullBackupPrepareResult> {
    const includeAuditTrail = options.includeAuditTrail !== false
    const { entries: preparedEntries, auditTrailSkipped } = await prepareEntriesForExport(
      entries,
      includeAuditTrail && !options.offline
    )
    const extras = await fetchOwnerBackupExtras(entries, options.userId, {
      offline: options.offline,
    })
    const skippedCloudSections = [
      ...extras.skippedCloudSections,
      ...(auditTrailSkipped ? (['audit_trail'] as const) : []),
      ...(options.offline ? (['audit_trail'] as const) : []),
    ]
    const json = buildLogbookJsonBackupString({
      preparedEntries,
      pilotProfile,
      endorsements: extras.endorsements,
      flightSignatures: extras.flightSignatures,
    })
    return { json, skippedCloudSections: [...new Set(skippedCloudSections)] }
  }

  async function downloadJsonBackup(args: {
    userId: string
    entries: LogEntry[]
    pilotProfile: Record<string, unknown> | null
    filenameSegment?: string
    offline: boolean
  }): Promise<FullBackupCloudSection[]> {
    const baseDate = new Date().toISOString().split('T')[0] ?? ''
    const { json, skippedCloudSections } = await prepareJsonString(
      args.entries,
      args.pilotProfile,
      { userId: args.userId, offline: args.offline, includeAuditTrail: true }
    )
    const filename = buildLogbookJsonBackupFilename(baseDate, args.filenameSegment ?? '')
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' })
    await saveBackupDownload(blob, filename)
    return skippedCloudSections
  }

  async function downloadFullBackupZip(args: {
    userId: string
    entries: LogEntry[]
    pilotProfile: Record<string, unknown> | null
    filenameSegment?: string
    offline: boolean
    onProgress?: (progress: FullBackupProgress) => void
  }): Promise<FullBackupCloudSection[]> {
    const exportedAt = new Date().toISOString()
    const baseDate = exportedAt.split('T')[0] ?? ''
    const { json, skippedCloudSections } = await prepareJsonString(
      args.entries,
      args.pilotProfile,
      { userId: args.userId, offline: args.offline, includeAuditTrail: true }
    )

    const zipResult = await buildFullBackupZip({
      userId: args.userId,
      logbookJson: json,
      entryCount: args.entries.length,
      exportedAt,
      includeStorageFiles: !args.offline,
      onProgress: args.onProgress,
    })

    const allSkipped = [
      ...skippedCloudSections,
      ...(zipResult.storageSkipped ? (['storage_attachments'] as const) : []),
    ]

    args.onProgress?.({ phase: 'saving', message: 'Saving ZIP…' })
    const filename = buildFullBackupZipFilename(baseDate, args.filenameSegment ?? '')
    const blob = new Blob([zipBytesFrom(zipResult)], { type: 'application/zip' })
    await saveBackupDownload(blob, filename)
    return [...new Set(allSkipped)]
  }

  return {
    downloadJsonBackup,
    downloadFullBackupZip,
    prepareJsonString,
  }
}

function zipBytesFrom(result: { zipBytes: Uint8Array }): BlobPart {
  return result.zipBytes.buffer.slice(
    result.zipBytes.byteOffset,
    result.zipBytes.byteOffset + result.zipBytes.byteLength
  ) as BlobPart
}