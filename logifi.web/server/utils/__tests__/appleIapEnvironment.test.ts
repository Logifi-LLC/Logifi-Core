import { describe, expect, it } from 'vitest'
import { resolveAppleIapEnvironment } from '../appleIapVerification'

describe('resolveAppleIapEnvironment', () => {
  it('accepts production and sandbox case-insensitively', () => {
    expect(resolveAppleIapEnvironment('production')).toBe('production')
    expect(resolveAppleIapEnvironment('PRODUCTION')).toBe('production')
    expect(resolveAppleIapEnvironment('sandbox')).toBe('sandbox')
    expect(resolveAppleIapEnvironment('Sandbox')).toBe('sandbox')
  })

  it('fails closed when unset or unrecognized', () => {
    expect(() => resolveAppleIapEnvironment(undefined)).toThrow(/APPLE_IAP_ENVIRONMENT/)
    expect(() => resolveAppleIapEnvironment('')).toThrow(/APPLE_IAP_ENVIRONMENT/)
    expect(() => resolveAppleIapEnvironment('prod')).toThrow(/APPLE_IAP_ENVIRONMENT/)
    expect(() => resolveAppleIapEnvironment('live')).toThrow(/APPLE_IAP_ENVIRONMENT/)
  })
})
