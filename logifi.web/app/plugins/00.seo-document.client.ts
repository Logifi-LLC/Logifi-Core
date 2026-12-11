import { isCapacitorNative } from '~/composables/useCapacitorPlatform'
import {
  APP_STORE_APP_ID,
  HOMEPAGE_JSON_LD_ID,
  MARKETING_SHELL_JSON_LD_ID,
  canonicalHrefForPath,
  homepageJsonLdJson,
  isVercelAppHost,
  shellPageJsonLdJson,
} from '../../shared/publicSeo'

function ensureMeta(name: string, content: string | null) {
  const existing = document.head.querySelector(`meta[name="${name}"]`)
  if (!content) {
    existing?.remove()
    return
  }
  const el = existing ?? document.head.appendChild(document.createElement('meta'))
  el.setAttribute('name', name)
  el.setAttribute('content', content)
}

function ensureJsonLdScript(id: string, json: string | null) {
  const existing = document.getElementById(id)
  if (!json) {
    existing?.remove()
    return
  }
  const el =
    (existing as HTMLScriptElement | null) ??
    document.head.appendChild(document.createElement('script'))
  el.id = id
  el.type = 'application/ld+json'
  el.textContent = json
}

function ensureCanonical(href: string | null) {
  const existing = document.head.querySelector('link[rel="canonical"]')
  if (!href) {
    existing?.remove()
    return
  }
  const el = (existing as HTMLLinkElement | null) ?? document.head.appendChild(document.createElement('link'))
  el.setAttribute('rel', 'canonical')
  el.setAttribute('href', href)
}

/**
 * Keeps canonicals and homepage JSON-LD in sync on client navigations.
 * The smart banner is added only in the browser and removed when
 * Capacitor.isNativePlatform() is true. JSON-LD stays on `/` only.
 */
export default defineNuxtPlugin(() => {
  const native = isCapacitorNative()
  const router = useRouter()

  const apply = (path: string) => {
    ensureCanonical(canonicalHrefForPath(path))
    ensureJsonLdScript(HOMEPAGE_JSON_LD_ID, homepageJsonLdJson(path))
    ensureJsonLdScript(MARKETING_SHELL_JSON_LD_ID, shellPageJsonLdJson(path))
    ensureMeta('apple-itunes-app', native ? null : `app-id=${APP_STORE_APP_ID}`)
    if (isVercelAppHost(window.location.hostname)) ensureMeta('robots', 'noindex')
  }

  apply(router.currentRoute.value.path)
  router.afterEach((to) => apply(to.path))
})
