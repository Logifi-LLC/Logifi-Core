import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MARKETING_SHELL_BODIES } from '../marketingShellBodies'
import { PLAT_PAGE_FAQ } from '../platPageFaq'
import { MARKETING_SHELL_SEO, platPageStructuredData } from '../publicSeo'

const page = readFileSync(resolve(__dirname, '../../app/pages/plat/index.vue'), 'utf8')

describe('/plat handoff copy', () => {
  it('describes Plat Portal upload and spread pricing', () => {
    const faq = PLAT_PAGE_FAQ.map((item) => `${item.question} ${item.answer}`).join('\n')
    const shell = MARKETING_SHELL_BODIES['/plat']
    const description = MARKETING_SHELL_SEO['/plat'].description
    const offer = platPageStructuredData('/plat') as {
      '@graph': Array<{ offers?: { description?: string } }>
    }
    const offerDescription = offer['@graph'][0]?.offers?.description ?? ''

    for (const text of [page, faq, shell, description, offerDescription]) {
      expect(text.toLowerCase()).not.toContain('photocop')
      expect(text.toLowerCase()).not.toContain('mail in your')
      expect(text.toLowerCase()).not.toContain('hand off your')
      expect(text).not.toMatch(/[—–]/)
    }

    expect(page).toContain('$2.50 / spread')
    expect(page).toContain('Left and Right together')
    expect(page).toContain('Upload photos from your phone or computer in the Plat Portal.')
    expect(page).toContain('digitized and verified')
    expect(page).toContain('Prefer email?')
    expect(page).toContain('info@logifi.io')
    expect(faq).toContain('Plat Portal')
    expect(faq).toContain('digitized and verified')
    expect(shell).toContain('$2.50 / spread')
    expect(shell).toContain('Plat Portal')
    expect(description).toContain('$2.50 / spread')
    expect(description).toContain('Plat Portal')
    expect(offerDescription).toContain('Left and Right together')
  })
})
