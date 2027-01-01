import { describe, expect, it } from 'vitest'
import {
  platAdminJobUrlForId,
  platPublicSiteOrigin,
  platPortalPublicUrl,
} from '../platSiteOrigin'

describe('platPublicSiteOrigin', () => {
  it('falls back to configured site URL for internal hosts', () => {
    expect(platPublicSiteOrigin('https://nuxt-preview.vercel.app')).toBe(
      'https://nuxt-preview.vercel.app'
    )
    expect(platPublicSiteOrigin('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000')
    expect(platPublicSiteOrigin('https://cursor-agent.internal')).toBe(
      (process.env.NUXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || 'https://www.logifi.io')
    )
  })
})

describe('platAdminJobUrlForId', () => {
  it('includes tab=ops and platJob', () => {
    const url = platAdminJobUrlForId('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
    expect(url).toContain('/admin?')
    expect(url).toContain('tab=ops')
    expect(url).toContain('platJob=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
  })
})

describe('platPortalPublicUrl', () => {
  it('ends with plat-portal', () => {
    expect(platPortalPublicUrl()).toMatch(/\/plat-portal$/)
  })
})