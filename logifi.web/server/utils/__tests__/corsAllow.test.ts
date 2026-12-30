import { describe, expect, it } from 'vitest'
import {
  isCapacitorApiOrigin,
  isPartnerApiPath,
  resolveCorsAllowHeaders,
  resolveCorsAllowMethods,
} from '../corsAllow'

describe('isCapacitorApiOrigin', () => {
  it('allows Capacitor WebView origins', () => {
    expect(isCapacitorApiOrigin('https://localhost')).toBe(true)
    expect(isCapacitorApiOrigin('http://localhost')).toBe(true)
    expect(isCapacitorApiOrigin('capacitor://localhost')).toBe(true)
    expect(isCapacitorApiOrigin('ionic://localhost')).toBe(true)
  })

  it('rejects missing or web origins', () => {
    expect(isCapacitorApiOrigin(undefined)).toBe(false)
    expect(isCapacitorApiOrigin('https://www.logifi.io')).toBe(false)
    expect(isCapacitorApiOrigin('https://dev.logifi.io')).toBe(false)
  })
})

describe('isPartnerApiPath', () => {
  it('matches the partner API and nothing else', () => {
    expect(isPartnerApiPath('/api/partner/v1/token')).toBe(true)
    expect(isPartnerApiPath('/api/partner')).toBe(true)
    expect(isPartnerApiPath('/api/fcv/import')).toBe(false)
    expect(isPartnerApiPath('/api/partners')).toBe(false)
  })
})

describe('resolveCorsAllowMethods', () => {
  it('allows Plat portal PATCH and DELETE from Capacitor', () => {
    expect(resolveCorsAllowMethods()).toContain('PATCH')
    expect(resolveCorsAllowMethods()).toContain('DELETE')
    expect(resolveCorsAllowMethods()).toContain('GET')
    expect(resolveCorsAllowMethods()).toContain('POST')
    expect(resolveCorsAllowMethods()).toContain('OPTIONS')
  })
})

describe('resolveCorsAllowHeaders', () => {
  it('always allows Authorization, Content-Type, and Accept', () => {
    expect(resolveCorsAllowHeaders()).toBe('authorization, content-type, accept')
  })

  it('echoes Safari preflight headers so Accept does not fail CORS', () => {
    expect(resolveCorsAllowHeaders('accept, authorization, content-type')).toBe(
      'authorization, content-type, accept'
    )
  })

  it('unions extra requested headers onto the defaults', () => {
    expect(resolveCorsAllowHeaders('X-Requested-With')).toBe(
      'authorization, content-type, accept, x-requested-with'
    )
  })
})
