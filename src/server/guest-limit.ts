/**
 * Best-effort rate limit for signed-out guests on the Gemini routes
 * (/api/coach/plan, /intro, /summary). Sign-in is optional, so these routes
 * are open: this keeps a naive script from draining our Gemini quota.
 *
 * In memory, per Worker isolate: Cloudflare runs many isolates and recycles
 * them, so a determined caller can get past it. That's acceptable: over the
 * limit the routes answer with the built-in fallback text, and Gemini falls
 * back on its own when the quota runs out, so the app never breaks.
 */

export interface RateLimit {
  /** Requests allowed per key within the window. */
  max: number
  windowMs: number
  /** Keys kept in memory; past this, stale and then oldest keys are dropped. */
  maxKeys: number
}

/** A full guest loop is about 3 calls (plan, intro, summary), so 20 is generous. */
export const GUEST_LIMIT: RateLimit = { max: 20, windowMs: 10 * 60_000, maxKeys: 10_000 }

export interface RateLimiter {
  /** Counts one request for `key`. False when the key is over the limit (the request isn't counted). */
  take(key: string, now?: number): boolean
}

export function createRateLimiter({ max, windowMs, maxKeys }: RateLimit): RateLimiter {
  /** Request times per key, oldest first. Map order = least recently used first. */
  const hits = new Map<string, number[]>()

  function prune(since: number): void {
    for (const [key, times] of hits) {
      if (times[times.length - 1] <= since) hits.delete(key)
    }
    for (const key of hits.keys()) {
      if (hits.size <= maxKeys) break
      hits.delete(key)
    }
  }

  return {
    take(key, now = Date.now()) {
      const since = now - windowMs
      const recent = (hits.get(key) ?? []).filter((t) => t > since)
      hits.delete(key)
      if (recent.length >= max) {
        hits.set(key, recent)
        return false
      }
      recent.push(now)
      hits.set(key, recent)
      if (hits.size > maxKeys) prune(since)
      return true
    },
  }
}
