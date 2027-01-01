import { describe, expect, it } from 'vitest'
import {
  parsePlatEstimatedPages,
  platFieldString,
  validatePlatEstimatedPagesMessage,
  validatePlatEstimatedPagesOptionalMessage,
} from '../platRequestFields'

describe('platRequestFields', () => {
  it('parsePlatEstimatedPages accepts a JS number (not a string)', () => {
    expect(parsePlatEstimatedPages(120)).toBe(120)
    expect(parsePlatEstimatedPages('120')).toBe(120)
  })

  it('rejects non-integer and out-of-range page counts', () => {
    expect(parsePlatEstimatedPages(120.5)).toBeNull()
    expect(parsePlatEstimatedPages(NaN)).toBeNull()
    expect(parsePlatEstimatedPages(0)).toBeNull()
    expect(parsePlatEstimatedPages(10_001)).toBeNull()
    expect(parsePlatEstimatedPages('')).toBeNull()
  })

  it('platFieldString coerces numbers without throwing', () => {
    expect(platFieldString(120)).toBe('120')
    expect(platFieldString(null)).toBe('')
  })

  it('validatePlatEstimatedPagesMessage handles numeric v-model values', () => {
    expect(validatePlatEstimatedPagesMessage(120)).toBe('')
    expect(validatePlatEstimatedPagesMessage(120.7)).toBe('Use a whole number of pages.')
  })

  it('validatePlatEstimatedPagesOptionalMessage allows an empty value', () => {
    expect(validatePlatEstimatedPagesOptionalMessage('')).toBe('')
    expect(validatePlatEstimatedPagesOptionalMessage('  ')).toBe('')
    expect(validatePlatEstimatedPagesOptionalMessage('12')).toBe('')
  })
})