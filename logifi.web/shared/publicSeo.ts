import { rateDollarsForMethod } from '../app/utils/creditsPricing'
import { WELCOME_CREDITS } from './creditsWelcome'
import { DIGIFI_HOW_TO_STEPS } from './digifiPageSeo'
import { DIGIFI_PAGE_FAQ } from './digifiPageFaq'
import { PLAT_PAGE_FAQ } from './platPageFaq'
import { PRICING_PAGE_FAQ } from './pricingPageSeo'
import { SITEMAP_LASTMOD_BY_PATH } from './sitemapLastmod.generated'

/** Public marketing pages. App routes (login, logbook, builder) stay out. */
export const PUBLIC_MARKETING_PATHS = [
  '/',
  '/integrations',
  '/pricing',
  '/developers',
  '/feedback',
  '/data-sources',
  '/terms',
  '/privacy',
  '/digifi',
  '/plat',
  '/faq',
  '/how-to-digitize-a-paper-pilot-logbook',
  '/paper-logbook-conversion',
  '/import-foreflight-logten-logbook',
  '/airline-pilot-logbook-app',
  '/free-pilot-logbook-app',
  '/foreflight-logten-myflightbook-alternatives',
  '/faa-currency-tracking',
  '/republic-flica-schedule-import',
] as const

export const CANONICAL_ORIGIN = 'https://www.logifi.io'
export const APP_STORE_URL =
  'https://apps.apple.com/us/app/logifi-pilot-logbook/id6786842277'
export const APP_STORE_APP_ID = '6786842277'

/** Default document and social preview copy for the app shell (nuxt.config head). */
export const DEFAULT_SITE_TITLE = 'Logifi | Free digital pilot logbook'
export const DEFAULT_SITE_DESCRIPTION =
  'Built by a pilot. Scan paper logbook pages, import your schedule, and track totals and currency for free.'

/** Share image. Absolute so crawlers do not resolve it against a preview host. */
export const OG_IMAGE_URL = `${CANONICAL_ORIGIN}/images/og-image.png?v=20261210`

/** Mark already used in the marketing header and footer. */
export const ORGANIZATION_LOGO_URL = `${CANONICAL_ORIGIN}/images/logifi-logo.png`

/** Privacy policy: "Logifi is operated by Logifi LLC." */
export const ORGANIZATION_NAME = 'Logifi LLC'

/**
 * Schema.org software type for the free logbook app.
 * The repo does not record an App Store category string.
 */
export const IOS_APP_APPLICATION_CATEGORY = 'UtilitiesApplication'

export const HOMEPAGE_JSON_LD_ID = 'logifi-homepage-jsonld'
export const MARKETING_SHELL_JSON_LD_ID = 'marketing-shell-jsonld'

export const FOUNDER_PERSON = {
  '@type': 'Person',
  name: 'Derek Farmer',
} as const

export const LOGIFI_PRODUCT_DESCRIPTION =
  'Built for 121 CA and FO flying: pairings, legs, and hours that match the job.'

/** Features described on the public marketing site (homepage and pricing). */
export const LOGIFI_FEATURE_LIST = [
  'Logging, totals, history, currency tracking, and export',
  'Autofi schedule import for Republic pilots during public beta',
  'Import ForeFlight, LogTen Pro, MyFlightbook, or CSV',
  'iPhone and web, with offline editing that syncs later',
  'Form 8710 PDF, plus CSV and PDF export',
  'Digifi paper logbook page scanning with review before import',
  'Totals report with custom date ranges and CSV export',
  'AC 120-78B-oriented recordkeeping and Part 61.57 currency tracking',
] as const

/** Dark marketing shell background (footer, landing pages). */
export const MARKETING_DARK_BG = '#0a0e1a'

export const GITHUB_REPO_URL = 'https://github.com/Logifi-LLC/Logifi-Core'
export const DISCORD_INVITE_URL = 'https://discord.gg/hBaDkNt2ev'
export const LINKEDIN_COMPANY_URL = 'https://www.linkedin.com/company/143944083/'
export const FACEBOOK_PAGE_URL =
  'https://www.facebook.com/people/Logifiio/61594164595062/'
export const INSTAGRAM_URL = 'https://www.instagram.com/logifi.io/'
export const FOUNDER_X_URL = 'https://x.com/derekfarm'
export const SUPPORT_EMAIL = 'info@logifi.io'

/** Company profiles from the marketing footer, plus the App Store listing in that footer. */
export const ORGANIZATION_SAME_AS = [
  GITHUB_REPO_URL,
  DISCORD_INVITE_URL,
  LINKEDIN_COMPANY_URL,
  FACEBOOK_PAGE_URL,
  INSTAGRAM_URL,
  APP_STORE_URL,
] as const
export const SITEMAP_URL = `${CANONICAL_ORIGIN}/sitemap.xml`
export const ROBOTS_NOINDEX = 'noindex'

export function lastmodForPublicPath(path: string): string {
  const normalized = normalizePublicPath(path)
  const lastmod = SITEMAP_LASTMOD_BY_PATH[normalized]
  if (!lastmod) throw new Error(`Missing sitemap lastmod for ${normalized}`)
  return lastmod
}

/** Per-path title and description patched into the first HTML response (ssr:false shell). */
export const MARKETING_SHELL_SEO: Record<
  string,
  { title: string; description: string }
> = {
  '/': {
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
  },
  '/pricing': {
    title: 'Pricing | Logifi',
    description:
      'The logbook is free. Digifi is 10 pages free, then $0.50 per page. Re-scanning an already-charged page is free.',
  },
  '/digifi': {
    title: 'Digifi | Logifi',
    description:
      'Photograph paper logbook pages and review Digifi transcription before import. Every account includes 10 free pages.',
  },
  '/plat': {
    title: 'Plat | Logifi',
    description:
      'Done-for-you paper logbook digitization at $2.50 / spread (Left and Right together). Upload photos from your phone or computer in the Plat Portal and follow live status as pages are digitized and verified.',
  },
  '/integrations': {
    title: 'Integrations | Logifi',
    description:
      'Autofi FLICA import for Republic pilots in beta and Google Gemini for Digifi paper page scanning.',
  },
  '/developers': {
    title: 'Developers | Logifi',
    description:
      'Logifi-Core is open source on GitHub. View the repo, report issues, read the contributing guide, and check the license.',
  },
  '/feedback': {
    title: 'Feedback | Logifi',
    description:
      'Send bugs, feature ideas, or general feedback to the Logifi team. GitHub and Discord are linked from the page too.',
  },
  '/data-sources': {
    title: 'Data sources & third-party APIs | Logifi',
    description:
      'Third-party data sources used by Logifi, including FLICA schedule import and Digifi.',
  },
  '/privacy': {
    title: 'Privacy Policy',
    description: 'Privacy Policy for Logifi.',
  },
  '/terms': {
    title: 'Terms of Service',
    description: 'Terms of Service for Logifi.',
  },
}

const PUBLIC_PATH_SET = new Set<string>(PUBLIC_MARKETING_PATHS)

export function hostnameFromHostHeader(host: string | null | undefined): string {
  if (!host) return ''
  const first = host.split(',')[0]?.trim().toLowerCase() ?? ''
  if (!first || first.startsWith('[')) return first
  return first.replace(/:\d+$/, '')
}

/** True for deployment hosts such as logifi-core.vercel.app. Not logifi.io. */
export function isVercelAppHost(host: string | null | undefined): boolean {
  const hostname = hostnameFromHostHeader(host)
  return hostname.endsWith('.vercel.app')
}

export function robotsNoindexHeader(host: string | null | undefined): string | null {
  return isVercelAppHost(host) ? ROBOTS_NOINDEX : null
}

export function normalizePublicPath(pathname: string): string {
  const path = pathname.split('?')[0]?.split('#')[0] || '/'
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path || '/'
}

export function canonicalHrefForPath(pathname: string): string | null {
  const path = normalizePublicPath(pathname)
  if (!PUBLIC_PATH_SET.has(path)) return null
  return path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${path}`
}

export function publicCanonicalUrls(): string[] {
  return PUBLIC_MARKETING_PATHS.map((path) => {
    const href = canonicalHrefForPath(path)
    if (!href) throw new Error(`Missing canonical for ${path}`)
    return href
  })
}

/**
 * `nuxt generate` writes the shell Capacitor ships. Leave the smart banner
 * out of that shell. Website builds and live responses still get the tag;
 * the native WebView removes it when Capacitor.isNativePlatform() is true.
 */
export function shouldEmbedItunesAppMeta(options?: {
  prerender?: boolean
  lifecycleEvent?: string
  nitroPreset?: string
}): boolean {
  if (!options?.prerender) return true
  const lifecycle = options.lifecycleEvent ?? ''
  const preset = options.nitroPreset ?? ''
  if (lifecycle === 'generate' || preset === 'static') return false
  return true
}

function faqPageJsonLd(
  pairs: ReadonlyArray<{ question: string; answer: string }>,
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: pairs.map((pair) => ({
      '@type': 'Question',
      name: pair.question,
      acceptedAnswer: { '@type': 'Answer', text: pair.answer },
    })),
  }
}

function howToJsonLd(
  name: string,
  steps: ReadonlyArray<{ name: string; text: string }>,
): Record<string, unknown> {
  return {
    '@type': 'HowTo',
    name,
    step: steps.map((step) => ({
      '@type': 'HowToStep',
      name: step.name,
      text: step.text,
    })),
  }
}

function digifiSoftwareApplication(): Record<string, unknown> {
  const stripeRate = rateDollarsForMethod('stripe').toFixed(2)
  return {
    '@type': 'SoftwareApplication',
    name: 'Digifi',
    applicationCategory: IOS_APP_APPLICATION_CATEGORY,
    operatingSystem: 'iOS, Web',
    url: `${CANONICAL_ORIGIN}/digifi`,
    description:
      'Photograph paper logbook pages and review Digifi transcription before import. Every account includes 10 free pages.',
    offers: [
      {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        description: `First ${WELCOME_CREDITS} pages free`,
      },
      {
        '@type': 'Offer',
        price: stripeRate,
        priceCurrency: 'USD',
        description: `Per page after ${WELCOME_CREDITS} free pages`,
      },
    ],
  }
}

/** Organization + apps on the marketing homepage only. */
export function homepageStructuredData(pathname: string): Record<string, unknown> | null {
  if (normalizePublicPath(pathname) !== '/') return null
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: ORGANIZATION_NAME,
        url: CANONICAL_ORIGIN,
        logo: ORGANIZATION_LOGO_URL,
        description: LOGIFI_PRODUCT_DESCRIPTION,
        founder: FOUNDER_PERSON,
        sameAs: [...ORGANIZATION_SAME_AS],
      },
      {
        '@type': 'MobileApplication',
        name: 'Logifi',
        operatingSystem: 'iOS',
        applicationCategory: IOS_APP_APPLICATION_CATEGORY,
        url: APP_STORE_URL,
        description: DEFAULT_SITE_DESCRIPTION,
        featureList: [...LOGIFI_FEATURE_LIST],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'WebApplication',
        name: 'Logifi',
        url: CANONICAL_ORIGIN,
        applicationCategory: IOS_APP_APPLICATION_CATEGORY,
        description: DEFAULT_SITE_DESCRIPTION,
        featureList: [...LOGIFI_FEATURE_LIST],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
    ],
  }
}

export function digifiPageStructuredData(pathname: string): Record<string, unknown> | null {
  if (normalizePublicPath(pathname) !== '/digifi') return null
  return {
    '@context': 'https://schema.org',
    '@graph': [
      digifiSoftwareApplication(),
      howToJsonLd('How Digifi Works', DIGIFI_HOW_TO_STEPS),
      faqPageJsonLd(DIGIFI_PAGE_FAQ),
    ],
  }
}

export function pricingPageStructuredData(pathname: string): Record<string, unknown> | null {
  if (normalizePublicPath(pathname) !== '/pricing') return null
  const stripeRate = rateDollarsForMethod('stripe').toFixed(2)
  const lightningRate = rateDollarsForMethod('lightning').toFixed(2)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'Logifi',
        applicationCategory: IOS_APP_APPLICATION_CATEGORY,
        operatingSystem: 'iOS, Web',
        url: CANONICAL_ORIGIN,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Digifi',
        applicationCategory: IOS_APP_APPLICATION_CATEGORY,
        operatingSystem: 'iOS, Web',
        url: `${CANONICAL_ORIGIN}/digifi`,
        offers: [
          {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            description: `First ${WELCOME_CREDITS} pages free`,
          },
          {
            '@type': 'Offer',
            price: stripeRate,
            priceCurrency: 'USD',
            description: 'Per page by card after free pages',
          },
          {
            '@type': 'Offer',
            price: lightningRate,
            priceCurrency: 'USD',
            description: 'Per page with Bitcoin Lightning after free pages',
          },
        ],
      },
      faqPageJsonLd(PRICING_PAGE_FAQ),
    ],
  }
}

export function platPageStructuredData(pathname: string): Record<string, unknown> | null {
  if (normalizePublicPath(pathname) !== '/plat') return null
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        name: 'Plat',
        provider: { '@type': 'Organization', name: ORGANIZATION_NAME, url: CANONICAL_ORIGIN },
        url: `${CANONICAL_ORIGIN}/plat`,
        description:
          'Done-for-you paper logbook digitization using Digifi, with Logifi access and structured exports.',
        offers: {
          '@type': 'Offer',
          price: '2.50',
          priceCurrency: 'USD',
          description: 'Per spread, Left and Right together',
        },
      },
      faqPageJsonLd(PLAT_PAGE_FAQ),
    ],
  }
}

export function shellPageStructuredData(pathname: string): Record<string, unknown> | null {
  return (
    digifiPageStructuredData(pathname) ??
    platPageStructuredData(pathname) ??
    pricingPageStructuredData(pathname)
  )
}

function structuredDataToScript(
  id: string,
  data: Record<string, unknown> | null,
): string | null {
  if (!data) return null
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return `<script type="application/ld+json" id="${id}">${json}</script>`
}

export function shellPageJsonLdScript(pathname: string): string | null {
  return structuredDataToScript(MARKETING_SHELL_JSON_LD_ID, shellPageStructuredData(pathname))
}

export function shellPageJsonLdJson(pathname: string): string | null {
  const data = shellPageStructuredData(pathname)
  if (!data) return null
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function homepageJsonLdJson(pathname: string): string | null {
  const data = homepageStructuredData(pathname)
  if (!data) return null
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function digifiFaqStructuredData(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: DIGIFI_PAGE_FAQ.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }
}

export function digifiFaqJsonLdJson(): string {
  return JSON.stringify(digifiFaqStructuredData()).replace(/</g, '\\u003c')
}

export function homepageJsonLdScript(pathname: string): string | null {
  const json = homepageJsonLdJson(pathname)
  if (!json) return null
  return `<script type="application/ld+json" id="${HOMEPAGE_JSON_LD_ID}">${json}</script>`
}

export function seoHeadTags(input: {
  pathname: string
  hostname?: string | null
  embedItunes?: boolean
}): string[] {
  const tags: string[] = []
  const canonical = canonicalHrefForPath(input.pathname)
  if (canonical) tags.push(`<link rel="canonical" href="${canonical}">`)
  if (input.embedItunes) {
    tags.push(`<meta name="apple-itunes-app" content="app-id=${APP_STORE_APP_ID}">`)
  }
  if (isVercelAppHost(input.hostname)) {
    tags.push('<meta name="robots" content="noindex">')
  }
  const jsonLd = homepageJsonLdScript(input.pathname)
  if (jsonLd) tags.push(jsonLd)
  return tags
}

export function renderSitemapXml(): string {
  const urls = PUBLIC_MARKETING_PATHS.map((path) => {
    const loc = path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${path}`
    const lastmod = lastmodForPublicPath(path)
    return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod></url>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}
