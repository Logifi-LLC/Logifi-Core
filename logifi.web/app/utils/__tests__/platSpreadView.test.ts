import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  defaultPlatSpreadViewMode,
  platSpreadViewImageClass,
  platSpreadViewShortcut,
} from '../platSpreadView'

const source = readFileSync(resolve(__dirname, '../../pages/plat-spread-view.vue'), 'utf8')

describe('plat spread view fit and switching', () => {
  it('defaults to Both on wide screens and Left on narrower screens', () => {
    expect(defaultPlatSpreadViewMode(1440, true)).toBe('both')
    expect(defaultPlatSpreadViewMode(1024, true)).toBe('both')
    expect(defaultPlatSpreadViewMode(768, true)).toBe('left')
    expect(defaultPlatSpreadViewMode(390, true)).toBe('left')
    expect(defaultPlatSpreadViewMode(1440, false)).toBe('left')
  })

  it('uses fit-to-screen classes by default and full-width classes for Fit width', () => {
    expect(platSpreadViewImageClass('fit')).toContain('max-w-full')
    expect(platSpreadViewImageClass('fit')).toContain('max-h-full')
    expect(platSpreadViewImageClass('fit')).toContain('object-contain')
    expect(platSpreadViewImageClass('width')).toContain('w-full')
  })

  it('maps keyboard shortcuts for view, fit, rotate, and zoom', () => {
    expect(platSpreadViewShortcut('1')).toEqual({ type: 'view', mode: 'left' })
    expect(platSpreadViewShortcut('2')).toEqual({ type: 'view', mode: 'right' })
    expect(platSpreadViewShortcut('b')).toEqual({ type: 'view', mode: 'both' })
    expect(platSpreadViewShortcut('B')).toEqual({ type: 'view', mode: 'both' })
    expect(platSpreadViewShortcut('f')).toEqual({ type: 'fit' })
    expect(platSpreadViewShortcut('r')).toEqual({ type: 'rotate' })
    expect(platSpreadViewShortcut('+')).toEqual({ type: 'zoom', delta: 0.25 })
    expect(platSpreadViewShortcut('-')).toEqual({ type: 'zoom', delta: -0.25 })
  })

  it('rebuilds the page as a full-viewport viewer with Left Right Both controls', () => {
    expect(source).toContain('h-screen w-screen')
    expect(source).toContain('overflow-hidden')
    expect(source).not.toContain('max-w-7xl')
    expect(source).toContain('Left')
    expect(source).toContain('Right')
    expect(source).toContain('Both')
    expect(source).toContain('Fit width')
    expect(source).toContain('calc(100vh - 48px)')
  })
})
