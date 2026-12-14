import type { H3Event } from 'h3'

/**
 * Register work to finish after the HTTP response (Nitro/Vercel waitUntil).
 * Does not await the promise.
 */
export function eventWaitUntil(event: H3Event, promise: Promise<unknown>): void {
  if (typeof event.waitUntil === 'function') {
    event.waitUntil(promise)
    return
  }
  void promise
}