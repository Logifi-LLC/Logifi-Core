import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MARKETING_PAGE_SOURCES } from '../marketingPagesContent'
import {
  blockPlainLines,
  escapeHtml,
  getMarketingPage,
  MARKETING_ARTICLE_DATE,
  MARKETING_COPY_PAGES,
  parseBlocks,
  patchMarketingBody,
  patchMarketingHead,
  patchNotFoundBody,
  patchNotFoundHead,
  patchShellMarketingHead,
  renderCrawlableHtml,
  safeLink,
  type Block,
} from '../marketingPages'
import { MARKETING_SHELL_BODIES } from '../marketingShellBodies'
import {
  DIGIFI_PLAT_COMPARISON_MARKER,
  DIGIFI_PLAT_COMPARISON_ROWS,
} from '../digifiPlatComparisonCopy'
import { rateDollarsForMethod } from '../../app/utils/creditsPricing'
import { canonicalHrefForPath, MARKETING_SHELL_SEO, PUBLIC_MARKETING_PATHS } from '../publicSeo'

const root = path.resolve(process.cwd())

function markdownPlainLines(markdown: string): string[] {
  const comparisonLines = DIGIFI_PLAT_COMPARISON_ROWS.map(
    (row) => `${row.label}: Digifi ${row.digifi}. Plat ${row.plat}.`,
  )
  return markdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => {
      if (line.trim() === DIGIFI_PLAT_COMPARISON_MARKER) return comparisonLines
      return [
        line
          .replace(/^#{1,3}\s+/, '')
          .replace(/^-\s+/, '')
          .replace(/^\d+\.\s+/, '')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .trim(),
      ]
    })
    .filter(Boolean)
}

function answerFromBlocks(blocks: Block[], name: string): string {
  const parts: string[] = []
  let on = false
  for (const block of blocks) {
    if (block.type === 'h2') {
      if (on) break
      on = block.text === name
      continue
    }
    if (!on || block.type === 'h1') continue
    if (block.type === 'p') parts.push(block.inlines.map((part) => part.text).join(''))
    else for (const item of block.items) parts.push(item.map((part) => part.text).join(''))
  }
  return parts.join(' ')
}

function htmlText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
}

const SHELL_HEAD = [
  '<title>Logifi | Free digital pilot logbook</title>',
  '<meta name="description" content="Built by a pilot. Scan paper logbook pages, import your schedule, and track totals and currency for free.">',
  '<meta property="og:type" content="website">',
  '<meta property="og:title" content="Logifi | Free digital pilot logbook">',
  '<meta property="og:description" content="Built by a pilot. Scan paper logbook pages, import your schedule, and track totals and currency for free.">',
  '<meta name="twitter:title" content="Logifi | Free digital pilot logbook">',
  '<meta name="twitter:description" content="Built by a pilot. Scan paper logbook pages, import your schedule, and track totals and currency for free.">',
].join('')

describe('marketing copy pages', () => {
  it('keeps the published wording and drops draft notes', () => {
    expect(MARKETING_COPY_PAGES.map((page) => page.path)).toEqual([
      '/faq',
      '/how-to-digitize-a-paper-pilot-logbook',
      '/import-foreflight-logten-logbook',
      '/airline-pilot-logbook-app',
      '/free-pilot-logbook-app',
      '/foreflight-logten-myflightbook-alternatives',
      '/faa-currency-tracking',
      '/republic-flica-schedule-import',
      '/paper-logbook-conversion',
    ])
    for (const source of MARKETING_PAGE_SOURCES) {
      const page = getMarketingPage(source.path)
      expect(page).not.toBeNull()
      expect(blockPlainLines(parseBlocks(source.markdown))).toEqual(markdownPlainLines(source.markdown))
      const published = `${source.title}\n${source.description}\n${source.markdown}`
      expect(published).not.toContain('Reviewer notes')
      expect(published).not.toContain('Draft for review')
      expect(published).not.toContain('for this draft')
      expect(published).not.toContain('Suggested title tag')
      expect(published).not.toContain('70%')
      expect(published.toLowerCase()).not.toContain('self-host')
      expect(published.toLowerCase()).not.toContain('you own your data')
      expect(published.toLowerCase()).not.toContain('who owns my logbook')
      expect(published.toLowerCase()).not.toContain('you own your logbook data')
      expect(PUBLIC_MARKETING_PATHS).toContain(source.path)
      expect(canonicalHrefForPath(source.path)).toBe(page?.canonical)
    }
  })

  it('builds FAQPage JSON-LD from the same answers as the page', () => {
    const faq = getMarketingPage('/faq')
    expect(faq?.kind).toBe('faq')
    const entity = faq?.jsonLd.mainEntity
    expect(Array.isArray(entity)).toBe(true)
    const questions = entity as Array<{ name: string; acceptedAnswer: { text: string } }>
    expect(questions).toHaveLength(12)
    expect(questions.map((question) => question.name)).toEqual(
      faq?.blocks.filter((block) => block.type === 'h2').map((block) => block.text),
    )
    for (const question of questions) {
      expect(question.acceptedAnswer.text).toBe(answerFromBlocks(faq?.blocks ?? [], question.name))
      expect(question.acceptedAnswer.text).not.toContain('---')
    }
    const digifi = questions.find((question) => question.name === 'What is Digifi?')
    expect(digifi?.acceptedAnswer.text).toContain('gets to know your logbook')
    expect(digifi?.acceptedAnswer.text).toContain('10 free pages')
    expect(digifi?.acceptedAnswer.text).not.toContain('70%')
    const help = questions.find((question) => question.name === 'How do I get help?')
    expect(help?.acceptedAnswer.text.endsWith('export.')).toBe(true)
    expect(faq?.jsonLd).not.toHaveProperty('datePublished')
    expect(JSON.stringify(faq?.jsonLd)).not.toContain('Derek Farmer')
  })

  it('adds Article JSON-LD with author and dateModified on guide pages', () => {
    for (const page of MARKETING_COPY_PAGES.filter((item) => item.kind === 'article')) {
      const headline = page.blocks.find((block) => block.type === 'h1')
      if (page.path === '/how-to-digitize-a-paper-pilot-logbook') {
        const graph = page.jsonLd['@graph'] as Array<Record<string, unknown>>
        expect(graph.map((node) => node['@type'])).toEqual(['Article', 'HowTo'])
        const article = graph[0]
        expect(article).toMatchObject({
          headline: headline && headline.type === 'h1' ? headline.text : '',
          author: { '@type': 'Person', name: 'Derek Farmer' },
          dateModified: '2026-12-11',
        })
        continue
      }
      expect(page.jsonLd).toMatchObject({
        '@type': 'Article',
        headline: headline && headline.type === 'h1' ? headline.text : '',
        description: page.description,
        datePublished: MARKETING_ARTICLE_DATE,
        author: { '@type': 'Person', name: 'Derek Farmer' },
        publisher: { '@type': 'Organization', name: 'Logifi' },
      })
      expect(page.jsonLd).toHaveProperty('dateModified')
      expect(page.jsonLd).not.toHaveProperty('aggregateRating')
    }
    expect(MARKETING_ARTICLE_DATE).toBe('2026-11-21')
  })

  it('builds FAQPage JSON-LD from the paper conversion Q and A block only', () => {
    const page = getMarketingPage('/paper-logbook-conversion')
    expect(page?.kind).toBe('article-faq')
    expect(page?.title).toBe('Paper Logbook Conversion You Do Yourself | Logifi')
    const graph = page?.jsonLd['@graph'] as Array<{
      '@type': string
      mainEntity?: Array<{ name: string; acceptedAnswer: { text: string } }>
    }>
    expect(graph?.map((node) => node['@type'])).toEqual(['Article', 'FAQPage'])
    const questions = graph?.[1]?.mainEntity ?? []
    expect(questions.map((question) => question.name)).toEqual([
      'Does Logifi offer a paper logbook conversion service?',
      'How much does a pilot logbook conversion service cost?',
      'How much does Digifi cost?',
      'Do I have to mail my logbook?',
      'Do I still need to review the entries?',
    ])
    expect(questions[0]?.acceptedAnswer.text.startsWith('No.')).toBe(true)
    expect(questions[4]?.acceptedAnswer.text).toContain('more accurate')
    expect(questions[4]?.acceptedAnswer.text).not.toContain('faster')
    const body = blockPlainLines(page?.blocks ?? []).join('\n')
    expect(body).toContain('both sides of a page in one flow')
    expect(body).toContain('send the reviewed flights to another logbook')
    expect(body).toContain('even if you do not import it')
    expect(body).not.toContain('one pass')
    expect(body).not.toContain('faster')
    const head = patchMarketingHead(SHELL_HEAD, '/paper-logbook-conversion')
    expect(head).toContain('FAQPage')
    expect(head).toContain('property="og:type" content="article"')
    const faq = getMarketingPage('/faq')
    expect(JSON.stringify(faq?.blocks)).toContain('paper-logbook-conversion')
  })

  it('escapes crawlable HTML and drops unsafe links', () => {
    const hostile = renderCrawlableHtml([
      {
        type: 'p',
        inlines: [
          { type: 'text', text: '<script>alert(1)</script>' },
          { type: 'link', text: 'bad', href: 'javascript:alert(1)' },
          { type: 'link', text: 'site', href: 'https://www.logifi.io/pricing' },
          {
            type: 'link',
            text: 'store',
            href: 'https://apps.apple.com/us/app/logifi-pilot-logbook/id6786842277',
          },
        ],
      },
    ])
    expect(hostile).toContain(escapeHtml('<script>alert(1)</script>'))
    expect(hostile).not.toContain('<script>alert')
    expect(hostile).not.toContain('javascript:')
    expect(hostile).toContain('href="/pricing"')
    expect(hostile).toContain('rel="noopener noreferrer"')
    expect(safeLink('https://www.logifi.io//evil.example')).toBeNull()
    expect(safeLink('https://evil.example')).toEqual({ href: 'https://evil.example', external: true })
  })

  it('exposes crawlable internal links to Digifi and paper conversion on key pages', () => {
    const shell = '<div id="__nuxt"></div>'
    for (const marketingPath of ['/', '/faq', '/how-to-digitize-a-paper-pilot-logbook'] as const) {
      const body = patchMarketingBody(shell, marketingPath)
      expect(body, marketingPath).toContain('href="/digifi"')
      expect(body, marketingPath).toContain('href="/paper-logbook-conversion"')
    }
    const indexVue = readFileSync(path.join(root, 'app/pages/index.vue'), 'utf8')
    expect(indexVue).toContain('to="/digifi"')
    expect(indexVue).toContain('to="/paper-logbook-conversion"')
  })

  it('patches the homepage shell with the approved share title and description', () => {
    const head = patchShellMarketingHead(SHELL_HEAD, '/')
    expect(head).toContain('<title>Logifi | Free digital pilot logbook</title>')
    expect(head).toContain(
      'Built by a pilot. Scan paper logbook pages, import your schedule, and track totals and currency for free.',
    )
    expect(head).toContain('property="og:url" content="https://www.logifi.io/"')
    expect(head).toContain('property="og:title" content="Logifi | Free digital pilot logbook">')
  })

  it('puts the page title, description, and body into the document shell', () => {
    const head = patchMarketingHead(SHELL_HEAD, '/faq/')
    expect(head).toContain('<title>Logifi FAQ: Free Logbook, Digifi, Imports</title>')
    expect(head).not.toContain('Digital Pilot Logbooks')
    expect(head).toContain('Is Logifi free? How Digifi credits work')
    expect(head).toContain('property="og:url" content="https://www.logifi.io/faq"')
    expect(head).toContain('property="og:type" content="website"')
    expect(head).toContain('application/ld+json')
    expect(head).toContain('FAQPage')
    const articleHead = patchMarketingHead(SHELL_HEAD, '/airline-pilot-logbook-app')
    expect(articleHead).toContain('property="og:type" content="article"')
    expect(articleHead).toContain('"datePublished":"2026-11-21"')
    expect(patchMarketingHead(SHELL_HEAD, '/pricing')).toBeNull()
    const pricingHead = patchShellMarketingHead(SHELL_HEAD, '/pricing')
    expect(pricingHead).toContain('<title>Pricing | Logifi</title>')
    expect(pricingHead).toContain('10 pages free, then $0.50 per page')

    const body = patchMarketingBody('<div id="__nuxt"></div>', '/faq')
    expect(body).toContain('id="marketing-copy"')
    expect(body).toContain('id="marketing-guides-footer"')
    expect(body).toContain('href="/how-to-digitize-a-paper-pilot-logbook"')
    expect(body).toContain('Is Logifi free?')
    expect(htmlText(body)).toContain('gets to know your logbook')
    expect(patchMarketingBody(body, '/faq')).toBe(body)
    const pricingBody = patchMarketingBody('<div id="__nuxt"></div>', '/pricing')
    expect(pricingBody).toContain('<h1>The logbook is free.</h1>')
    expect(pricingBody).not.toContain('id="marketing-guides-footer"')
    expect(htmlText(pricingBody)).toContain(`$${rateDollarsForMethod('stripe').toFixed(2)}`)
    expect(htmlText(pricingBody)).toContain(`$${rateDollarsForMethod('lightning').toFixed(2)}`)
  })

  it('puts each public marketing page heading into the shell and leaves app routes empty', () => {
    const shell = '<div id="__nuxt"></div>'
    for (const path of PUBLIC_MARKETING_PATHS) {
      const head = patchMarketingHead(SHELL_HEAD, path) ?? patchShellMarketingHead(SHELL_HEAD, path)
      expect(head, path).toBeTruthy()
      expect(head, path).not.toContain('Digital Pilot Logbooks')
      const body = patchMarketingBody(shell, path)
      expect(body, path).toContain('id="marketing-copy"')
      expect(body, path).toContain('<h1>')
      expect(patchMarketingBody(body, path)).toBe(body)
    }
    expect(patchShellMarketingHead(SHELL_HEAD, '/developers')).toContain('<title>Developers | Logifi</title>')
    expect(patchShellMarketingHead(SHELL_HEAD, '/feedback')).toContain('<title>Feedback | Logifi</title>')
    expect(patchShellMarketingHead(SHELL_HEAD, '/data-sources')).toContain(
      '<title>Data sources &amp; third-party APIs | Logifi</title>',
    )
    expect(patchShellMarketingHead(SHELL_HEAD, '/privacy')).toContain('<title>Privacy Policy</title>')
    expect(patchShellMarketingHead(SHELL_HEAD, '/terms')).toContain('<title>Terms of Service</title>')
    expect(patchMarketingHead(SHELL_HEAD, '/dashboard')).toBeNull()
    expect(patchShellMarketingHead(SHELL_HEAD, '/dashboard')).toBeNull()
    expect(patchMarketingBody(shell, '/dashboard')).toBe(shell)
    expect(patchMarketingBody(shell, '/login')).toBe(shell)
    expect(Object.keys(MARKETING_SHELL_BODIES).sort()).toEqual(Object.keys(MARKETING_SHELL_SEO).sort())
    for (const markdown of Object.values(MARKETING_SHELL_BODIES)) {
      expect(markdown).not.toContain('—')
      expect(markdown).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })

  it('keeps shell wording that is already on the page', () => {
    const phrases: Array<[string, string, string]> = [
      ['/', 'app/pages/index.vue', 'How hours get in'],
      ['/', 'app/components/MarketingFeatureSections.vue', 'Your hours, the moment you open the app.'],
      ['/pricing', 'app/pages/pricing.vue', 'The logbook is free.'],
      ['/pricing', 'app/pages/pricing.vue', 'Re-scanning a page that was already charged is free'],
      [
        '/digifi',
        'app/pages/digifi.vue',
        'Photograph your logbook pages. Digifi transcribes them for you to review and send to the logbook you already use.',
      ],
      ['/digifi', 'app/pages/digifi.vue', 'Digifi extracts flight entries from the photos.'],
      ['/digifi', 'app/components/MarketingDigifiCostComparison.vue', 'What it costs to digitize a paper logbook'],
      ['/integrations', 'app/pages/integrations.vue', 'Connect FLICA in Settings, pick a date range, and review the legs before they import.'],
      ['/integrations', 'app/pages/integrations.vue', 'airline credentials are never sent to any AI provider.'],
      ['/developers', 'app/pages/developers.vue', 'Logifi-Core is open source. View the repo, report issues, or contribute.'],
      ['/developers', 'app/pages/developers.vue', 'Apache 2.0 License - free to use, modify, and distribute.'],
      ['/feedback', 'app/pages/feedback.vue', 'Report bugs, suggest features, or share feedback.'],
      ['/feedback', 'app/pages/feedback.vue', 'Send feedback'],
      ['/data-sources', 'app/pages/data-sources.vue', 'How Logifi uses external services for schedule import and Digifi scanning.'],
      ['/data-sources', 'app/pages/data-sources.vue', 'We do not send your FLICA password'],
      ['/privacy', 'app/pages/privacy.vue', 'Logifi is operated by Logifi LLC.'],
      ['/privacy', 'app/pages/privacy.vue', 'This policy describes how Logifi collects, uses, and protects your information.'],
      ['/terms', 'app/pages/terms.vue', 'Please read these terms carefully before using Logifi.'],
      ['/terms', 'app/pages/terms.vue', 'THE SERVICE IS PROVIDED'],
    ]
    for (const [pagePath, file, phrase] of phrases) {
      expect(readFileSync(path.join(root, file), 'utf8'), file).toContain(phrase)
      expect(htmlText(patchMarketingBody('<div id="__nuxt"></div>', pagePath)), pagePath).toContain(phrase)
    }
  })

  it('puts a static not-found body in the shell without echoing the URL', () => {
    const head = patchNotFoundHead(SHELL_HEAD)
    expect(head).toContain('<title>Page not found | Logifi</title>')
    expect(head).toContain('The page you requested was not found on Logifi.')
    expect(head).not.toContain('Digital Pilot Logbooks')
    const body = patchNotFoundBody('<div id="__nuxt"></div>')
    expect(body).toContain('<h1>Page not found</h1>')
    expect(body).toContain('That URL is not on the map. Head back to the home page.')
    expect(body).toContain('href="/"')
    expect(body).toContain('Back to home')
    expect(body).not.toContain('<script')
    expect(patchNotFoundBody(body)).toBe(body)
    expect(patchNotFoundBody('<main>already rendered</main>')).toBe('<main>already rendered</main>')
  })

  it('removes the Digifi 70% accuracy sentence from the public page', () => {
    const digifi = readFileSync(path.join(root, 'app/pages/digifi.vue'), 'utf8')
    expect(digifi).not.toContain('70%')
    expect(digifi.toLowerCase()).not.toContain('self-host')
    expect(digifi).toContain('Digifi extracts flight entries from the photos.')
  })
})
