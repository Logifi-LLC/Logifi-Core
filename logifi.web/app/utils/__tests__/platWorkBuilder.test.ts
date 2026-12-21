import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const platWork = readFileSync(resolve(root, 'pages/plat-work.vue'), 'utf8')

describe('plat-work real Digifi builder', () => {
  it('mounts the real Logbook Builder toolbar, grid, and validate bar', () => {
    expect(platWork).toContain('LogbookBuilderToolbar')
    expect(platWork).toContain('LogbookBuilderGrid')
    expect(platWork).toContain('LogbookBuilderValidateBar')
    expect(platWork).toContain("provide('logbookBuilderGrid'")
    expect(platWork).toContain('useLogbookBuilderGrid')
    expect(platWork).toContain('plat-mode')
    expect(platWork).toContain('Confirm Spread & Next')
  })

  it('drops the custom Plat layout and flight grid lookalikes', () => {
    expect(platWork).not.toContain('PlatLayoutEditor')
    expect(platWork).not.toContain('PlatFlightGrid')
    expect(existsSync(resolve(root, 'components/plat/PlatLayoutEditor.vue'))).toBe(false)
    expect(existsSync(resolve(root, 'components/plat/PlatFlightGrid.vue'))).toBe(false)
  })

  it('does not auto-run Digifi when a session opens', () => {
    expect(platWork).toContain('Run Digifi')
    expect(platWork).toContain('Re-run Digifi')
    expect(platWork).toContain('coordinator.value?.select')
    expect(platWork).not.toMatch(/loadSession[\s\S]*coordinator\.value\?\.open/)
    expect(platWork).not.toContain('LogbookBuilderDigifiPanel')
    expect(platWork).not.toContain('How to use')
    expect(platWork).not.toContain('Digifi Checklist')
    expect(platWork).not.toContain('Common Mistakes')
  })
})
