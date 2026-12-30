/**
 * Public FAQ and article pages. Copy lives in marketingPagesContent.ts.
 * Vue renders the blocks as elements. The document hook uses the same blocks
 * for the crawlable HTML and JSON-LD in the first response.
 */
import {
  CANONICAL_ORIGIN,
  FOUNDER_PERSON,
  MARKETING_SHELL_SEO,
  normalizePublicPath,
  shellPageStructuredData,
} from './publicSeo'
import { DIGITIZE_GUIDE_HOW_TO_STEPS } from './digifiPageSeo'
import { MARKETING_PAGE_SOURCES } from './marketingPagesContent'
import { MARKETING_SHELL_BODIES } from './marketingShellBodies'
import {
  DIGIFI_PLAT_COMPARISON_MARKER,
  DIGIFI_PLAT_COMPARISON_ROWS,
} from './digifiPlatComparisonCopy'

export const MARKETING_ARTICLE_DATE = '2026-11-21'

export const MARKETING_ARTICLE_AUTHOR = FOUNDER_PERSON

/** Article dateModified by path (git dates or content edit dates). */
export const MARKETING_ARTICLE_DATE_MODIFIED: Record<string, string> = {
  '/how-to-digitize-a-paper-pilot-logbook': '2026-12-11',
  '/import-foreflight-logten-logbook': '2026-12-11',
  '/airline-pilot-logbook-app': '2026-12-11',
  '/paper-logbook-conversion': '2026-12-10',
}

export type MarketingCopyActivePage =
  | 'faq'
  | 'digitize-logbook'
  | 'paper-conversion'
  | 'import-logbook'
  | 'airline-logbook'
  | 'free-logbook'
  | 'logbook-alternatives'
  | 'faa-currency'
  | 'flica-import'

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }

export type Block =
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'p'; inlines: Inline[] }
  | { type: 'ul'; items: Inline[][] }
  | { type: 'ol'; items: Inline[][] }
  | { type: 'digifi-plat-comparison' }

export type MarketingPage = {
  path: string
  title: string
  description: string
  kind: 'faq' | 'article'
  activePage: MarketingCopyActivePage
  canonical: string
  blocks: Block[]
  jsonLd: Record<string, unknown>
}

const ACTIVE_PAGE: Record<string, MarketingCopyActivePage> = {
  '/faq': 'faq',
  '/how-to-digitize-a-paper-pilot-logbook': 'digitize-logbook',
  '/paper-logbook-conversion': 'paper-conversion',
  '/import-foreflight-logten-logbook': 'import-logbook',
  '/airline-pilot-logbook-app': 'airline-logbook',
  '/free-pilot-logbook-app': 'free-logbook',
  '/foreflight-logten-myflightbook-alternatives': 'logbook-alternatives',
  '/faa-currency-tracking': 'faa-currency',
  '/republic-flica-schedule-import': 'flica-import',
}

const INLINE_RE =
  /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|(https?:\/\/[^\s<]+)/g

export function parseInlines(input: string): Inline[] {
  const inlines: Inline[] = []
  const re = new RegExp(INLINE_RE.source, 'g')
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(input))) {
    if (match.index > last) inlines.push({ type: 'text', text: input.slice(last, match.index) })
    if (match[1] != null) inlines.push({ type: 'strong', text: match[1] })
    else if (match[2] != null && match[3] != null) inlines.push({ type: 'link', text: match[2], href: match[3] })
    else if (match[4] != null) inlines.push({ type: 'code', text: match[4] })
    else if (match[5] != null) inlines.push({ type: 'link', text: match[5], href: match[5] })
    last = match.index + match[0].length
  }
  if (last < input.length) inlines.push({ type: 'text', text: input.slice(last) })
  return inlines
}

export function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (!line.trim()) {
      i += 1
      continue
    }
    if (line.trim() === DIGIFI_PLAT_COMPARISON_MARKER) {
      blocks.push({ type: 'digifi-plat-comparison' })
      i += 1
      continue
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', text: line.slice(3).trim() })
      i += 1
      continue
    }
    if (line.startsWith('# ')) {
      blocks.push({ type: 'h1', text: line.slice(2).trim() })
      i += 1
      continue
    }
    if (line.startsWith('- ')) {
      const items: Inline[][] = []
      while (i < lines.length && (lines[i] ?? '').startsWith('- ')) {
        items.push(parseInlines((lines[i] ?? '').slice(2).trim()))
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: Inline[][] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? '')) {
        items.push(parseInlines((lines[i] ?? '').replace(/^\d+\.\s+/, '').trim()))
        i += 1
      }
      blocks.push({ type: 'ol', items })
      continue
    }
    const paragraph: string[] = []
    while (i < lines.length) {
      const current = lines[i] ?? ''
      if (
        !current.trim() ||
        current.startsWith('#') ||
        current.startsWith('- ') ||
        /^\d+\.\s+/.test(current)
      ) {
        break
      }
      paragraph.push(current.trim())
      i += 1
    }
    const inlines = parseInlines(paragraph.join(' '))
    if (inlines.length) blocks.push({ type: 'p', inlines })
  }
  return blocks
}

export function inlineText(inlines: Inline[]): string {
  return inlines.map((part) => part.text).join('')
}

export function blockPlainLines(blocks: Block[]): string[] {
  const lines: string[] = []
  for (const block of blocks) {
    if (block.type === 'h1' || block.type === 'h2') lines.push(block.text)
    else if (block.type === 'p') lines.push(inlineText(block.inlines))
    else if (block.type === 'digifi-plat-comparison') {
      for (const row of DIGIFI_PLAT_COMPARISON_ROWS) {
        lines.push(`${row.label}: Digifi ${row.digifi}. Plat ${row.plat}.`)
      }
    } else for (const item of block.items) lines.push(inlineText(item))
  }
  return lines
}

/** The native app leaves out Plat, which shows a price without in-app purchase. */
export function blocksWithoutPlat(blocks: Block[]): Block[] {
  return blocks.filter((block) => !blockPlainLines([block]).some((line) => /\bPlat\b/.test(line)))
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** https links only. Same-site URLs become a single-slash path. */
export function safeLink(href: string): { href: string; external: boolean } | null {
  if (!href || href.startsWith('//') || /[\s"'<>]/.test(href)) return null
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  if (url.protocol === 'https:' && (host === 'www.logifi.io' || host === 'logifi.io')) {
    const path = `${url.pathname}${url.search}${url.hash}` || '/'
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
    return { href: path, external: false }
  }
  if (url.protocol === 'https:' && /^https:\/\/\S+$/.test(href)) return { href, external: true }
  return null
}

function renderInlines(inlines: Inline[]): string {
  return inlines
    .map((part) => {
      const text = escapeHtml(part.text)
      if (part.type === 'strong') return `<strong>${text}</strong>`
      if (part.type === 'code') return `<code>${text}</code>`
      if (part.type === 'link') {
        const link = safeLink(part.href)
        if (!link) return text
        const href = escapeHtml(link.href)
        if (link.external) {
          return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`
        }
        return `<a href="${href}">${text}</a>`
      }
      return text
    })
    .join('')
}

function renderDigifiPlatComparisonHtml(): string {
  const head = `<tr><th scope="col"></th><th scope="col">Digifi (DIY)</th><th scope="col">Plat (done-for-you)</th></tr>`
  const body = DIGIFI_PLAT_COMPARISON_ROWS.map(
    (row) =>
      `<tr><th scope="row">${escapeHtml(row.label)}</th><td>${escapeHtml(row.digifi)}</td><td>${escapeHtml(row.plat)}</td></tr>`,
  ).join('')
  const links =
    '<p>Compare <a href="/digifi">Digifi</a> and <a href="/plat">Plat done-for-you digitization</a>.</p>'
  return `<table>${head}${body}</table>${links}`
}

export function renderCrawlableHtml(blocks: Block[]): string {
  const html = blocks
    .map((block) => {
      if (block.type === 'h1') return `<h1>${escapeHtml(block.text)}</h1>`
      if (block.type === 'h2') return `<h2>${escapeHtml(block.text)}</h2>`
      if (block.type === 'p') return `<p>${renderInlines(block.inlines)}</p>`
      if (block.type === 'digifi-plat-comparison') return renderDigifiPlatComparisonHtml()
      const tag = block.type === 'ol' ? 'ol' : 'ul'
      const items = block.items.map((item) => `<li>${renderInlines(item)}</li>`).join('')
      return `<${tag}>${items}</${tag}>`
    })
    .join('')
  return `<article id="marketing-copy">${html}</article>`
}

const CRAWLABLE_GUIDE_LINKS = [
  { href: '/faq', label: 'FAQ' },
  { href: '/free-pilot-logbook-app', label: 'Free pilot logbook app' },
  { href: '/how-to-digitize-a-paper-pilot-logbook', label: 'Digitize a paper logbook' },
  { href: '/paper-logbook-conversion', label: 'Paper logbook conversion' },
  { href: '/import-foreflight-logten-logbook', label: 'Import ForeFlight or LogTen' },
  { href: '/foreflight-logten-myflightbook-alternatives', label: 'ForeFlight and LogTen alternatives' },
  { href: '/airline-pilot-logbook-app', label: 'Airline pilot logbook' },
  { href: '/faa-currency-tracking', label: 'FAA currency tracking' },
  { href: '/republic-flica-schedule-import', label: 'Republic FLICA import' },
] as const

/** Guides row for prerendered marketing copy pages (ssr:false shell). */
export function renderCrawlableGuidesFooter(): string {
  const links = CRAWLABLE_GUIDE_LINKS.map(
    (item) => `<a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`,
  ).join(' · ')
  return `<nav id="marketing-guides-footer" aria-label="Guides">${links}</nav>`
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

function answerText(parts: string[]): string {
  return parts.join(' ')
}

function faqJsonLd(blocks: Block[]): Record<string, unknown> {
  const mainEntity: Array<Record<string, unknown>> = []
  let current: { name: string; parts: string[] } | null = null
  const push = () => {
    if (!current) return
    mainEntity.push({
      '@type': 'Question',
      name: current.name,
      acceptedAnswer: { '@type': 'Answer', text: answerText(current.parts) },
    })
  }
  for (const block of blocks) {
    if (block.type === 'h2') {
      push()
      current = { name: block.text, parts: [] }
      continue
    }
    if (!current || block.type === 'h1') continue
    if (block.type === 'p') current.parts.push(inlineText(block.inlines))
    else for (const item of block.items) current.parts.push(inlineText(item))
  }
  push()
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity,
  }
}

function articleJsonLd(
  path: string,
  headline: string,
  description: string,
): Record<string, unknown> {
  const dateModified = MARKETING_ARTICLE_DATE_MODIFIED[path] ?? MARKETING_ARTICLE_DATE
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline,
    description,
    datePublished: MARKETING_ARTICLE_DATE,
    dateModified,
    author: MARKETING_ARTICLE_AUTHOR,
    publisher: { '@type': 'Organization', name: 'Logifi' },
  }
}

function digitizeGuideJsonLd(headline: string, description: string): Record<string, unknown> {
  const path = '/how-to-digitize-a-paper-pilot-logbook'
  const dateModified = MARKETING_ARTICLE_DATE_MODIFIED[path] ?? MARKETING_ARTICLE_DATE
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline,
        description,
        datePublished: MARKETING_ARTICLE_DATE,
        dateModified,
        author: MARKETING_ARTICLE_AUTHOR,
        publisher: { '@type': 'Organization', name: 'Logifi' },
      },
      {
        '@type': 'HowTo',
        name: headline,
        step: DIGITIZE_GUIDE_HOW_TO_STEPS.map((step) => ({
          '@type': 'HowToStep',
          name: step.name,
          text: step.text,
        })),
      },
    ],
  }
}

/** Q/A paragraphs under the FAQ heading. Other h2s stay out of the FAQPage entity. */
export function faqPairsFromBlocks(blocks: Block[]): Array<{ name: string; text: string }> {
  const start = blocks.findIndex((block) => block.type === 'h2' && block.text === 'FAQ')
  if (start < 0) return []
  const pairs: Array<{ name: string; text: string }> = []
  let pending: string | null = null
  for (const block of blocks.slice(start + 1)) {
    if (block.type === 'h2') break
    if (block.type !== 'p') continue
    const text = inlineText(block.inlines).trim()
    if (text.startsWith('Q:')) {
      pending = text.slice(2).trim()
      continue
    }
    if (pending && text.startsWith('A:')) {
      pairs.push({ name: pending, text: text.slice(2).trim() })
      pending = null
    }
  }
  return pairs
}

function articleWithFaqJsonLd(
  path: string,
  headline: string,
  description: string,
  blocks: Block[],
  datePublished: string,
): Record<string, unknown> {
  const dateModified = MARKETING_ARTICLE_DATE_MODIFIED[path] ?? datePublished
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline,
        description,
        datePublished,
        dateModified,
        author: MARKETING_ARTICLE_AUTHOR,
        publisher: { '@type': 'Organization', name: 'Logifi' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqPairsFromBlocks(blocks).map((pair) => ({
          '@type': 'Question',
          name: pair.name,
          acceptedAnswer: { '@type': 'Answer', text: pair.text },
        })),
      },
    ],
  }
}

function buildPage(source: (typeof MARKETING_PAGE_SOURCES)[number]): MarketingPage {
  const blocks = parseBlocks(source.markdown)
  const headline = blocks.find((block) => block.type === 'h1')
  const activePage = ACTIVE_PAGE[source.path]
  if (!activePage) throw new Error(`Missing footer id for ${source.path}`)
  if (!headline || headline.type !== 'h1') throw new Error(`Missing h1 for ${source.path}`)
  return {
    path: source.path,
    title: source.title,
    description: source.description,
    kind: source.kind,
    activePage,
    canonical: `${CANONICAL_ORIGIN}${source.path}`,
    blocks,
    jsonLd:
      source.kind === 'faq'
        ? faqJsonLd(blocks)
        : source.path === '/how-to-digitize-a-paper-pilot-logbook'
          ? digitizeGuideJsonLd(headline.text, source.description)
          : source.kind === 'article-faq'
            ? articleWithFaqJsonLd(source.path, headline.text, source.description, blocks, '2026-12-03')
            : articleJsonLd(source.path, headline.text, source.description),
  }
}

export const MARKETING_COPY_PAGES: MarketingPage[] = MARKETING_PAGE_SOURCES.map(buildPage)

const PAGE_BY_PATH = new Map(MARKETING_COPY_PAGES.map((page) => [page.path, page]))

export function getMarketingPage(pathname: string): MarketingPage | null {
  return PAGE_BY_PATH.get(normalizePublicPath(pathname)) ?? null
}

function replaceOrAppendMeta(
  html: string,
  attr: 'name' | 'property',
  key: string,
  value: string,
): string {
  const content = escapeHtml(value)
  const tag = `<meta ${attr}="${key}" content="${content}">`
  const patterns = [
    new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`),
    new RegExp(`<meta content="[^"]*" ${attr}="${key}"\\s*/?>`),
  ]
  for (const pattern of patterns) {
    if (pattern.test(html)) return html.replace(pattern, tag)
  }
  return html + tag
}

function patchMarketingMetaHead(
  headHtml: string,
  meta: { title: string; description: string; ogType?: string; ogUrl?: string; jsonLd?: Record<string, unknown> },
): string {
  let html = headHtml
  const title = escapeHtml(meta.title)
  if (/<title>[^<]*<\/title>/.test(html)) {
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
  } else {
    html += `<title>${title}</title>`
  }
  html = replaceOrAppendMeta(html, 'name', 'description', meta.description)
  html = replaceOrAppendMeta(html, 'property', 'og:title', meta.title)
  html = replaceOrAppendMeta(html, 'property', 'og:description', meta.description)
  if (meta.ogType) html = replaceOrAppendMeta(html, 'property', 'og:type', meta.ogType)
  if (meta.ogUrl) html = replaceOrAppendMeta(html, 'property', 'og:url', meta.ogUrl)
  html = replaceOrAppendMeta(html, 'name', 'twitter:title', meta.title)
  html = replaceOrAppendMeta(html, 'name', 'twitter:description', meta.description)
  if (meta.jsonLd && !html.includes('id="marketing-jsonld"')) {
    html += `<script type="application/ld+json" id="marketing-jsonld">${serializeJsonLd(meta.jsonLd)}</script>`
  }
  return html
}

export function patchMarketingHead(headHtml: string, pathname: string): string | null {
  const page = getMarketingPage(pathname)
  if (!page) return null
  return patchMarketingMetaHead(headHtml, {
    title: page.title,
    description: page.description,
    ogType: page.kind === 'faq' ? 'website' : 'article',
    ogUrl: page.canonical,
    jsonLd: page.jsonLd,
  })
}

export function patchShellMarketingHead(headHtml: string, pathname: string): string | null {
  const path = normalizePublicPath(pathname)
  const shell = MARKETING_SHELL_SEO[path]
  if (!shell) return null
  const canonical = path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${path}`
  const structured = shellPageStructuredData(path)
  return patchMarketingMetaHead(headHtml, {
    title: shell.title,
    description: shell.description,
    ogType: 'website',
    ogUrl: canonical,
    jsonLd: structured ?? undefined,
  })
}

const SHELL_BODY_BLOCKS = new Map<string, Block[]>()
for (const [path, markdown] of Object.entries(MARKETING_SHELL_BODIES)) {
  if (!MARKETING_SHELL_SEO[path]) throw new Error(`Shell body without SEO for ${path}`)
  const blocks = parseBlocks(markdown)
  if (!blocks.some((block) => block.type === 'h1')) throw new Error(`Shell body missing h1 for ${path}`)
  SHELL_BODY_BLOCKS.set(path, blocks)
}
for (const path of Object.keys(MARKETING_SHELL_SEO)) {
  if (!SHELL_BODY_BLOCKS.has(path)) throw new Error(`Shell SEO without crawlable body for ${path}`)
}

function injectCrawlable(bodyHtml: string, crawlable: string): string {
  return bodyHtml.replace(
    /<div id="__nuxt"([^>]*)>\s*<\/div>/,
    (_match, attrs: string) => `<div id="__nuxt"${attrs}>${crawlable}</div>`,
  )
}

export function patchMarketingBody(bodyHtml: string, pathname: string): string {
  if (bodyHtml.includes('id="marketing-copy"')) return bodyHtml
  const page = getMarketingPage(pathname)
  if (page) {
    return injectCrawlable(bodyHtml, `${renderCrawlableHtml(page.blocks)}${renderCrawlableGuidesFooter()}`)
  }
  const blocks = SHELL_BODY_BLOCKS.get(normalizePublicPath(pathname))
  if (!blocks) return bodyHtml
  return injectCrawlable(bodyHtml, renderCrawlableHtml(blocks))
}

/** Same words as app/error.vue for a 404. The requested path is not echoed. */
const NOT_FOUND_BLOCKS: Block[] = [
  { type: 'h1', text: 'Page not found' },
  {
    type: 'p',
    inlines: [{ type: 'text', text: 'That URL is not on the map. Head back to the home page.' }],
  },
  {
    type: 'p',
    inlines: [{ type: 'link', text: 'Back to home', href: `${CANONICAL_ORIGIN}/` }],
  },
]

export function patchNotFoundHead(headHtml: string): string {
  return patchMarketingMetaHead(headHtml, {
    title: 'Page not found | Logifi',
    description: 'The page you requested was not found on Logifi.',
  })
}

export function patchNotFoundBody(bodyHtml: string): string {
  if (bodyHtml.includes('id="marketing-copy"')) return bodyHtml
  if (!bodyHtml.includes('id="__nuxt"')) return bodyHtml
  return injectCrawlable(bodyHtml, renderCrawlableHtml(NOT_FOUND_BLOCKS))
}
