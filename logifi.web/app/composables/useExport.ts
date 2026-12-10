import { supabase } from '~/lib/supabase'
import type { Database } from '~/types/database'
import type { LogEntry } from '~/utils/logbookTypes'
import { absorbQualificationTags } from '~/utils/qualificationTags'
import { FULL_BACKUP_REMOTE_TIMEOUT_MS, withTimeout } from '~/utils/promiseTimeout'

type AuditLog = Database['public']['Tables']['audit_logs']['Row']

export interface ExportOptions {
  includeMetadata?: boolean
  includeHashes?: boolean
  includeAuditTrail?: boolean
}

export type ExportScopeType = 'all' | 'month' | 'dateRange' | 'aircraft'

export interface ExportScopeOptions {
  month?: { year: number; month: number }
  dateStart?: string
  dateEnd?: string
  selectedAircraft?: string[]
}

/**
 * Returns a filename segment for the given scope (e.g. '-2025-03' for month, '-N123AB' for single aircraft).
 * Use with base name like `logifi-logbook-${date}${segment}.csv`.
 */
export function getExportFilenameSegment(
  scope: ExportScopeType,
  options?: ExportScopeOptions
): string {
  if (scope === 'all') return ''
  if (scope === 'month' && options?.month) {
    const { year, month } = options.month
    return `-${year}-${String(month).padStart(2, '0')}`
  }
  if (scope === 'dateRange' && options?.dateStart && options?.dateEnd) {
    return `-${options.dateStart}-to-${options.dateEnd}`
  }
  if (scope === 'aircraft' && options?.selectedAircraft?.length) {
    const regs = options.selectedAircraft
    return regs.length === 1 ? `-${regs[0]}` : '-filtered'
  }
  return ''
}

/**
 * Composable for export functionality
 * Handles fetching audit trail data and preparing entries for export
 */
export const useExport = () => {
  /**
   * Batch fetch audit logs for multiple entries
   * @param entryIds Array of entry IDs to fetch audit logs for
   * @returns Map of entry ID to audit logs array
   */
  const fetchAuditTrailForEntries = async (
    entryIds: string[]
  ): Promise<{ auditLogMap: Map<string, AuditLog[]>; failed: boolean }> => {
    if (entryIds.length === 0) {
      return { auditLogMap: new Map(), failed: false }
    }

    try {
      const { data, error } = await withTimeout(
        supabase
          .from('audit_logs')
          .select('*')
          .in('entry_id', entryIds)
          .order('timestamp', { ascending: false }),
        FULL_BACKUP_REMOTE_TIMEOUT_MS,
        'Audit trail'
      )

      if (error) {
        console.error('Error fetching audit trail:', error)
        return { auditLogMap: new Map(), failed: true }
      }

      const auditLogMap = new Map<string, AuditLog[]>()
      ;(data || []).forEach((log) => {
        const entryId = log.entry_id
        if (!auditLogMap.has(entryId)) {
          auditLogMap.set(entryId, [])
        }
        auditLogMap.get(entryId)!.push(log)
      })

      return { auditLogMap, failed: false }
    } catch (err) {
      console.error('Error fetching audit trail for entries:', err)
      return { auditLogMap: new Map(), failed: true }
    }
  }

  /**
   * Prepare a single entry for export with audit trail
   * @param entry The log entry to prepare
   * @param auditLogs Optional audit logs for this entry
   * @returns Enriched entry object
   */
  const prepareEntryForExport = (
    entry: LogEntry,
    auditLogs?: AuditLog[]
  ): any => {
    const folded = absorbQualificationTags(entry)
    const exportEntry: any = {
      id: entry.id,
      date: entry.date,
      role: entry.role,
      aircraftCategoryClass: entry.aircraftCategoryClass,
      categoryClassTime: entry.categoryClassTime,
      aircraftMakeModel: entry.aircraftMakeModel,
      registration: entry.registration,
      flightNumber: entry.flightNumber,
      departure: entry.departure,
      destination: entry.destination,
      route: entry.route,
      trainingElements: entry.trainingElements,
      trainingInstructor: entry.trainingInstructor,
      instructorCertificate: entry.instructorCertificate,
      picName: entry.picName ?? null,
      sicName: entry.sicName ?? null,
      flightConditions: entry.flightConditions,
      remarks: entry.remarks,
      tags: folded.tags ?? [],
      logbookType: entry.logbookType ?? 'flight',
      flightTime: entry.flightTime,
      performance: entry.performance,
      oooi: entry.oooi,
      meters: entry.meters,
      isTurbine: folded.isTurbine ?? null,
      isComplex: folded.isComplex ?? null,
      flagged: entry.flagged,
      isVoid: entry.isVoid ?? false,
      amendsEntryId: entry.amendsEntryId ?? null,
      signaturePending: entry.signaturePending ?? false,
      pendingInstructorId: entry.pendingInstructorId ?? null,
    }

    // Add metadata if available
    if (
      entry.isImported !== undefined ||
      entry.importSource ||
      entry.importBatchId ||
      entry.originalEntryDate ||
      entry.importMetadata
    ) {
      exportEntry.metadata = {
        isImported: entry.isImported || false,
        importSource: entry.importSource || null,
        importBatchId: entry.importBatchId || null,
        originalEntryDate: entry.originalEntryDate || null,
        importMetadata: entry.importMetadata || null
      }
    }

    // Add integrity fields if available
    if (
      entry.version !== undefined ||
      entry.dataHash ||
      entry.createdAt ||
      entry.updatedAt
    ) {
      exportEntry.integrity = {
        version: entry.version || null,
        dataHash: entry.dataHash || null,
        createdAt: entry.createdAt || null,
        updatedAt: entry.updatedAt || null
      }
    }

    // Add audit trail if provided
    if (auditLogs && auditLogs.length > 0) {
      exportEntry.auditTrail = auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        timestamp: log.timestamp,
        user_id: log.user_id,
        changed_fields: log.changed_fields,
        old_data: log.old_data,
        new_data: log.new_data,
        is_compliance_event: log.is_compliance_event
      }))
    } else {
      exportEntry.auditTrail = []
    }

    return exportEntry
  }

  /**
   * Batch prepare entries for export with audit trail
   * @param entries Array of entries to prepare
   * @param includeAuditTrail Whether to fetch and include audit trail
   * @returns Array of prepared entries
   */
  const prepareEntriesForExport = async (
    entries: LogEntry[],
    includeAuditTrail: boolean = true
  ): Promise<{ entries: any[]; auditTrailSkipped: boolean }> => {
    let auditLogMap = new Map<string, AuditLog[]>()
    let auditTrailSkipped = false

    if (includeAuditTrail && entries.length > 0) {
      const entryIds = entries.map((e) => e.id)
      const result = await fetchAuditTrailForEntries(entryIds)
      auditLogMap = result.auditLogMap
      auditTrailSkipped = result.failed
    }

    const prepared = entries.map((entry) => {
      const auditLogs = auditLogMap.get(entry.id)
      return prepareEntryForExport(entry, auditLogs)
    })
    return { entries: prepared, auditTrailSkipped }
  }

  return {
    fetchAuditTrailForEntries,
    prepareEntryForExport,
    prepareEntriesForExport,
    getExportFilenameSegment
  }
}

