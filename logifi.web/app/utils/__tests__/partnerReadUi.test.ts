import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { medicalProfileError, normalizeMedicalExpiration } from '../medicalProfileFields'
import { PARTNER_SCOPE_LABELS, partnerScopeLabel } from '../partnerScopeLabels'

describe('medical profile fields', () => {
  it('accepts an empty pair and a real class with a date', () => {
    expect(medicalProfileError('', '')).toBeNull()
    expect(medicalProfileError('Second', '2027-06-30')).toBeNull()
    expect(medicalProfileError('BasicMed', '2020-01-01')).toBeNull()
  })

  it('rejects a half-filled or invalid pair', () => {
    expect(medicalProfileError('First', '')).toBe('Enter a valid expiration date')
    expect(medicalProfileError('', '2027-06-30')).toBe('Choose a medical class')
    expect(medicalProfileError('Fourth', '2027-06-30')).toBe('Choose a medical class')
    expect(medicalProfileError('First', '2027-13-40')).toBe('Enter a valid expiration date')
    expect(normalizeMedicalExpiration('not-a-date')).toBe('')
  })
})

describe('partner scope labels', () => {
  it('names each read scope in plain words', () => {
    for (const scope of ['logbook:read', 'totals:read', 'endorsements:read', 'profile:read', 'currency:read']) {
      const label = partnerScopeLabel(scope)
      expect(label).toBe(PARTNER_SCOPE_LABELS[scope])
      expect(label).not.toBe(scope)
      expect(label.startsWith('Read ')).toBe(true)
    }
  })

  it('publishes the same read API doc the site serves', () => {
    const root = resolve(__dirname, '../../..')
    const source = readFileSync(resolve(root, 'docs/partner-read-api.md'), 'utf8')
    const published = readFileSync(resolve(root, 'public/docs/partner-read-api.md'), 'utf8')
    expect(published).toBe(source)
    expect(source).toContain('Alex Kim')
    expect(source).not.toMatch(/sk_live|service_role/i)
  })
})
