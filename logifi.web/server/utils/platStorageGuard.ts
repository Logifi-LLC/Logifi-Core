export const PLAT_OWNED_STORAGE_BUCKETS = ['logbooks', 'plat-documents'] as const

export type PlatOwnedStorageBucket = (typeof PLAT_OWNED_STORAGE_BUCKETS)[number]

export function isPlatOwnedStorageBucket(
  bucket: string | null | undefined
): bucket is PlatOwnedStorageBucket {
  return (
    typeof bucket === 'string' &&
    (PLAT_OWNED_STORAGE_BUCKETS as readonly string[]).includes(bucket)
  )
}

/** True when the stored object is in a Plat bucket under the owner's user-id prefix. */
export function platOwnedStorageTarget(
  userId: string,
  bucket: string | null | undefined,
  path: string | null | undefined
): boolean {
  if (!userId || !isPlatOwnedStorageBucket(bucket) || !path) return false
  if (path.includes('..') || path.includes('\\') || path.startsWith('/')) return false
  const prefix = `${userId}/`
  return path.startsWith(prefix) && path.length > prefix.length && !path.slice(prefix.length).startsWith('/')
}

export function resolvePlatOwnedStorageOrThrow(
  userId: string,
  bucket: string | null | undefined,
  path: string,
  fallbackBucket: PlatOwnedStorageBucket
): PlatOwnedStorageBucket {
  const resolved = bucket || fallbackBucket
  if (!platOwnedStorageTarget(userId, resolved, path)) {
    throw Object.assign(new Error('Invalid storage path'), { statusCode: 400 })
  }
  return resolved
}
