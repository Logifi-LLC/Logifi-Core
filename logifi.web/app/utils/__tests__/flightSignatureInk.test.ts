import { describe, expect, it } from 'vitest'
import { flightSignatureInkObjectPath } from '../flightSignatureInk'

describe('flightSignatureInkObjectPath', () => {
  const userId = '11111111-1111-4111-8111-111111111111'
  const entryId = '22222222-2222-4222-8222-222222222222'
  const attemptId = '33333333-3333-4333-8333-333333333333'

  it('uses a unique attempt id so ink cannot overwrite a signed flight', () => {
    expect(flightSignatureInkObjectPath(userId, entryId, attemptId, 'png')).toBe(
      `${userId}/${entryId}-${attemptId}.png`
    )
    expect(flightSignatureInkObjectPath(userId, entryId, attemptId, 'png')).not.toBe(
      `${userId}/${entryId}.png`
    )
  })

  it('keeps the owner folder as the first path segment', () => {
    const path = flightSignatureInkObjectPath(userId, entryId, attemptId, 'webp')
    expect(path.startsWith(`${userId}/`)).toBe(true)
    expect(path.endsWith('.webp')).toBe(true)
  })
})
