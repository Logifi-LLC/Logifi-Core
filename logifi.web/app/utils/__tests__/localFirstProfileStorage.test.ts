import { describe, expect, it } from 'vitest'
import {
  markLocalFirstClean,
  markLocalFirstDirty,
  parseLocalFirstEnvelope,
  serializeLocalFirstEnvelope,
} from '../localFirstProfileStorage'

describe('localFirstProfileStorage', () => {
  it('migrates legacy JSON without envelope metadata', () => {
    const env = parseLocalFirstEnvelope(JSON.stringify({ name: 'Pat' }), (legacy) => legacy as { name: string })
    expect(env?.data).toEqual({ name: 'Pat' })
    expect(env?.dirty).toBe(false)
  })

  it('round-trips dirty envelopes', () => {
    const dirty = markLocalFirstDirty({ name: 'Pat' })
    const raw = serializeLocalFirstEnvelope(dirty)
    const parsed = parseLocalFirstEnvelope(raw, () => ({ name: '' }))
    expect(parsed?.dirty).toBe(true)
    expect(parsed?.localUpdatedAt).toBeTruthy()
    expect(parsed?.data).toEqual({ name: 'Pat' })

    const clean = markLocalFirstClean({ name: 'Pat' }, parsed)
    expect(clean.dirty).toBe(false)
    expect(clean.localUpdatedAt).toBe(parsed?.localUpdatedAt)
  })
})