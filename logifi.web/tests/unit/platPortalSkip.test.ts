import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const portal = readFileSync(resolve(__dirname, '../../app/pages/plat-portal.vue'), 'utf8')
const estimate = readFileSync(
  resolve(__dirname, '../../app/components/plat/PlatPortalEstimateField.vue'),
  'utf8'
)

describe('Plat portal page-estimate skip', () => {
  it('reads the persisted dismissal and stays on the portal', () => {
    expect(portal).toContain('pageEstimatePromptDismissed')
    expect(portal).toContain('dismissPageEstimatePrompt')
    expect(portal).not.toMatch(/navigateTo|router\.push/)
    expect(estimate).toContain('dismissed')
  })
})
