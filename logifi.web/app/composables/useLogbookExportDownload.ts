import { ref } from 'vue'
import type { LogEntry } from '~/utils/logbookTypes'
import { supabase } from '~/lib/supabase'
import { resolveApiUrl } from '~/utils/apiFetch'
import { downloadExport } from '~/utils/logbookDownload'
import { triggerBlobDownload } from '~/utils/clientFileSave'
import {
  buildLogbookExportArtifact,
  buildLogbookExportZip,
  type LogbookExportFormatId,
} from '../../shared/logbookExport'

function resolveExportApiPath(format: LogbookExportFormatId, pilotUserId?: string): string {
  const segment = format === 'zip-all' ? 'zip-all' : format
  if (pilotUserId) {
    return `/api/admin/plat/pilots/${pilotUserId}/logbook/export/${segment}`
  }
  return `/api/logbook/export/${segment}`
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return {}
  return { Authorization: `Bearer ${token}` }
}

export function useLogbookExportDownload(options?: {
  entries?: () => LogEntry[]
  pilotUserId?: () => string | undefined
  preferServer?: () => boolean
}) {
  const busy = ref(false)
  const error = ref<string | null>(null)

  async function downloadFormat(format: LogbookExportFormatId): Promise<void> {
    busy.value = true
    error.value = null
    try {
      const localEntries = options?.entries?.()
      const useServer = options?.preferServer?.() ?? !localEntries?.length
      const pilotUserId = options?.pilotUserId?.()

      if (!useServer && localEntries) {
        if (format === 'zip-all') {
          const zip = await buildLogbookExportZip(localEntries)
          const blob = new Blob([zip.bytes], { type: zip.mimeType })
          triggerBlobDownload(blob, zip.filename)
          return
        }
        const artifact = buildLogbookExportArtifact(format, localEntries)
        if (artifact instanceof Uint8Array) return
        downloadExport(artifact)
        return
      }

      const headers = await authHeaders()
      if (!headers.Authorization) {
        error.value = 'Sign in to download exports'
        return
      }

      const path = resolveExportApiPath(format, pilotUserId)
      const response = await fetch(resolveApiUrl(path), { headers })
      if (!response.ok) {
        throw new Error(`Export failed (${response.status})`)
      }
      const buffer = await response.arrayBuffer()
      const blob = new Blob([buffer], {
        type: response.headers.get('content-type') ?? 'application/octet-stream',
      })
      const disposition = response.headers.get('content-disposition') ?? ''
      const match = /filename="([^"]+)"/.exec(disposition)
      const filename = match?.[1] ?? `logifi-export-${format}`
      triggerBlobDownload(blob, filename)
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Export failed'
    } finally {
      busy.value = false
    }
  }

  return { busy, error, downloadFormat }
}