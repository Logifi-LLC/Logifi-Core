import { getRequestHost, getRequestURL, getResponseStatus, setResponseHeader } from 'h3'
import { robotsNoindexHeader, seoHeadTags, shouldEmbedItunesAppMeta } from '../../shared/publicSeo'

import {
  patchMarketingBody,
  patchMarketingHead,
  patchNotFoundBody,
  patchNotFoundHead,
  patchShellMarketingHead,
} from '../../shared/marketingPages'

type HtmlContext = {
  head: string[]
  body?: string[]
  bodyPrepend?: string[]
  bodyAppend?: string[]
}

/**
 * Canonicals, homepage JSON-LD, and the App Store smart-banner tag on the
 * HTML Nitro already renders for each path. noindex meta is added only when
 * the request host is *.vercel.app. FAQ and article routes get their title,
 * description, JSON-LD, and crawlable body from the same copy the page
 * renders. Other public marketing routes get the same shell title patch plus
 * the matching crawlable body. Unknown documents stay HTTP 404 and include
 * the not-found heading in that shell.
 */
export default defineNitroPlugin((nitroApp) => {
  // Static files (prerendered `/`, sitemap.xml) skip route middleware. This
  // still runs for those responses. vercel.json repeats the header at the edge.
  nitroApp.hooks.hook('beforeResponse', (event) => {
    const header = robotsNoindexHeader(getRequestHost(event, { xForwardedHost: true }))
    if (!header) return
    setResponseHeader(event, 'X-Robots-Tag', header)
  })

  nitroApp.hooks.hook('render:html', ((html: HtmlContext, { event }) => {
    const pathname = getRequestURL(event).pathname
    const headJoined = html.head.join('')
    const spaShell = ['head', 'body', 'bodyPrepend', 'bodyAppend'].some((key) =>
      (html[key as keyof HtmlContext] ?? []).some((chunk) => chunk.includes('id="__nuxt"')),
    )
    if (getResponseStatus(event) === 404 && spaShell) {
      html.head = [patchNotFoundHead(headJoined)]
      for (const key of ['body', 'bodyPrepend', 'bodyAppend'] as const) {
        const chunks = html[key]
        if (!chunks) continue
        html[key] = chunks.map((chunk) => patchNotFoundBody(chunk))
      }
    } else {
      const marketingHead = patchMarketingHead(headJoined, pathname)
      const patchedHead = marketingHead ?? patchShellMarketingHead(headJoined, pathname)
      if (patchedHead != null) {
        html.head = [patchedHead]
        for (const key of ['body', 'bodyPrepend', 'bodyAppend'] as const) {
          const chunks = html[key]
          if (!chunks) continue
          html[key] = chunks.map((chunk) => patchMarketingBody(chunk, pathname))
        }
      }
    }

    const tags = seoHeadTags({
      pathname,
      hostname: getRequestHost(event, { xForwardedHost: true }),
      embedItunes: shouldEmbedItunesAppMeta({
        prerender: import.meta.prerender,
        lifecycleEvent: process.env.npm_lifecycle_event,
        nitroPreset: process.env.NITRO_PRESET,
      }),
    })
    if (!tags.length) return
    const head = html.head.join('')
    const fresh = tags.filter((tag) => {
      if (tag.includes('rel="canonical"')) return !head.includes('rel="canonical"')
      if (tag.includes('apple-itunes-app')) return !head.includes('apple-itunes-app')
      if (tag.includes('name="robots"')) return !/name="robots"/i.test(head)
      if (tag.includes('application/ld+json')) return !head.includes('application/ld+json')
      return true
    })
    if (fresh.length) html.head.push(fresh.join(''))
  }) as never)
})
