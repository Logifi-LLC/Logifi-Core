import { describe, expect, it } from 'vitest'
import {
  digifiCaptureRetentionCutoff,
  isDigifiCaptureStoragePath,
  purgeStaleDigifiCaptureSessions,
  type DigifiCaptureSessionSource,
} from '../digifiCapturePurge'

const NOW = new Date('2026-12-29T12:00:00.000Z')
const USER = '11111111-1111-4111-8111-111111111111'
const SESSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PHOTO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function validPath(ext = 'jpg') {
  return `${USER}/${SESSION}/${PHOTO}.${ext}`
}

describe('isDigifiCaptureStoragePath', () => {
  it('accepts companion capture object keys', () => {
    expect(isDigifiCaptureStoragePath(validPath())).toBe(true)
    expect(isDigifiCaptureStoragePath(validPath('webp'))).toBe(true)
  })

  it('rejects scan-style paths', () => {
    expect(isDigifiCaptureStoragePath(`${USER}/${SESSION}.jpg`)).toBe(false)
  })
})

describe('purgeStaleDigifiCaptureSessions', () => {
  it('removes storage then deletes sessions', async () => {
    const removed: string[] = []
    const deleted: string[] = []
    const cutoff = digifiCaptureRetentionCutoff(NOW).toISOString()

    const source: DigifiCaptureSessionSource = {
      async listStaleSessions(input) {
        expect(input.createdBeforeIso).toBe(cutoff)
        return {
          rows: [{ id: SESSION, created_at: '2026-12-27T00:00:00.000Z' }],
          error: null,
        }
      },
      async listPhotosForSessions(sessionIds) {
        expect(sessionIds).toEqual([SESSION])
        return {
          rows: [{ id: PHOTO, session_id: SESSION, storage_path: validPath() }],
          error: null,
        }
      },
      async removeStorage(paths) {
        removed.push(...paths)
        return { removed: paths.length, error: null }
      },
      async deleteSessions(ids) {
        deleted.push(...ids)
        return { error: null }
      },
    }

    const result = await purgeStaleDigifiCaptureSessions(source, { now: NOW, maxBatches: 1 })
    expect(result.ok).toBe(true)
    expect(result.storageRemoved).toBe(1)
    expect(result.sessionsDeleted).toBe(1)
    expect(removed).toEqual([validPath()])
    expect(deleted).toEqual([SESSION])
  })
})