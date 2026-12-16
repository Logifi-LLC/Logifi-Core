import { describe, expect, it } from 'vitest'
import { globeTransformStyle } from '../flightMapBasemap'
import type { StyleSpecification } from 'maplibre-gl'

describe('globeTransformStyle', () => {
  it('keeps globe projection and remaps string font stacks only', () => {
    const next = globeTransformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'place',
          type: 'symbol',
          source: 'x',
          layout: {
            'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
          },
        },
        {
          id: 'place-expr',
          type: 'symbol',
          source: 'x',
          layout: {
            'text-font': ['match', ['get', 'class'], 'city', ['Noto Sans Bold'], ['Noto Sans Regular']],
          },
        },
      ],
    } as StyleSpecification)

    expect(next.projection).toEqual({ type: 'globe' })
    const place = next.layers?.[0]?.layout as { 'text-font': string[] }
    expect(place['text-font']).toEqual(['Noto Sans Regular', 'Noto Sans Regular'])
    const expr = next.layers?.[1]?.layout as { 'text-font': unknown[] }
    expect(expr['text-font']?.[0]).toBe('match')
  })
})
