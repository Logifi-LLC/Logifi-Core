import { describe, expect, it } from 'vitest'
import { nearestScreenCandidate } from '../flightMapPick'

describe('nearestScreenCandidate', () => {
  it('picks the closest line, not the first or last drawn', () => {
    const lines = [
      { key: 'far', parts: [[[0, 0], [100, 0]]] },
      { key: 'near', parts: [[[0, 20], [100, 20]]] },
      { key: 'other', parts: [[[0, 60], [100, 60]]] },
    ] as Parameters<typeof nearestScreenCandidate>[1]
    expect(nearestScreenCandidate([50, 15], lines)).toBe('near')
    expect(nearestScreenCandidate([50, 5], lines)).toBe('far')
  })

  it('measures to the segment, not its vertices or the gap between split parts', () => {
    const lines = [
      { key: 'split', parts: [[[0, 0], [10, 0]], [[90, 0], [100, 0]]] },
      { key: 'long', parts: [[[0, 12], [100, 12]]] },
    ] as Parameters<typeof nearestScreenCandidate>[1]
    expect(nearestScreenCandidate([50, 0], lines)).toBe('long')
  })

  it('handles single dots and no candidates', () => {
    expect(
      nearestScreenCandidate([10, 10], [
        { key: 'a', parts: [[[0, 0]]] },
        { key: 'b', parts: [[[12, 10]]] },
      ])
    ).toBe('b')
    expect(nearestScreenCandidate([0, 0], [])).toBeNull()
  })
})
