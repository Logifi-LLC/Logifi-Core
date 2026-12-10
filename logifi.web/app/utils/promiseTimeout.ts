/** Bound a remote read so a stuck auth lock cannot leave a page on Loading. */
export const REMOTE_READ_TIMEOUT_MS = 8_000

/** Bound cloud-only full-backup fetches (signatures, audit trail, storage). */
export const FULL_BACKUP_REMOTE_TIMEOUT_MS = 8_000

/** Bound log-entry direct mutations and sync-queue items on flaky links. */
export const DIRECT_MUTATION_TIMEOUT_MS = 10_000
export const SYNC_QUEUE_ITEM_TIMEOUT_MS = 22_000

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = 'Operation'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer!)
  }
}
