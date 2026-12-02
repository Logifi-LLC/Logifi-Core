import { describe, expect, it } from 'vitest'
import { partnerLoginNext } from '../partnerLoginNext'

describe('partnerLoginNext', () => {
  it('keeps the consent and authorize paths', () => {
    expect(partnerLoginNext('/partner/consent?client_id=partner_test_app&state=abc')).toBe(
      '/partner/consent?client_id=partner_test_app&state=abc'
    )
    expect(
      partnerLoginNext('/partner/consent?redirect_uri=https%3A%2F%2Fexample.com%2Fcb&state=abc')
    ).toBe('/partner/consent?redirect_uri=https://example.com/cb&state=abc')
    expect(partnerLoginNext('/api/partner/v1/authorize?state=abc')).toBe(
      '/api/partner/v1/authorize?state=abc'
    )
  })

  it('rejects other paths and open redirects', () => {
    expect(partnerLoginNext('/dashboard')).toBeNull()
    expect(partnerLoginNext('https://evil.example/partner/consent')).toBeNull()
    expect(partnerLoginNext('//evil.example')).toBeNull()
    expect(partnerLoginNext('/\\evil.example')).toBeNull()
    expect(partnerLoginNext('/partner/consent://evil.example')).toBeNull()
  })
})
