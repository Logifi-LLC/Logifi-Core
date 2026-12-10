export type LocalFirstEnvelope<T> = {
  v: 1
  data: T
  dirty: boolean
  localUpdatedAt: string | null
}

export function parseLocalFirstEnvelope<T>(
  raw: string | null,
  migrateLegacy: (legacy: unknown) => T
): LocalFirstEnvelope<T> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && (parsed as { v?: number }).v === 1) {
      const env = parsed as LocalFirstEnvelope<T>
      return {
        v: 1,
        data: env.data,
        dirty: env.dirty === true,
        localUpdatedAt:
          typeof env.localUpdatedAt === 'string' ? env.localUpdatedAt : null,
      }
    }
    return {
      v: 1,
      data: migrateLegacy(parsed),
      dirty: false,
      localUpdatedAt: null,
    }
  } catch {
    return null
  }
}

export function serializeLocalFirstEnvelope<T>(env: LocalFirstEnvelope<T>): string {
  return JSON.stringify(env)
}

export function markLocalFirstDirty<T>(
  data: T,
  previous?: LocalFirstEnvelope<T> | null
): LocalFirstEnvelope<T> {
  return {
    v: 1,
    data,
    dirty: true,
    localUpdatedAt: new Date().toISOString(),
  }
}

export function markLocalFirstClean<T>(
  data: T,
  previous?: LocalFirstEnvelope<T> | null
): LocalFirstEnvelope<T> {
  return {
    v: 1,
    data,
    dirty: false,
    localUpdatedAt: previous?.localUpdatedAt ?? null,
  }
}