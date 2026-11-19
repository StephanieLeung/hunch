/**
 * Best-effort rate limits on the paid /api/coach routes: per IP for guests,
 * per account for signed-in users. They keep a naive script from draining our
 * Gemini and ElevenLabs quotas.
 *
 * In memory, per Worker isolate: Cloudflare runs many isolates and recycles
 * them, so a determined caller can get past it. That's acceptable: over a
 * limit the routes fall back (built-in text, or 429 → the browser voice), so
 * the app never breaks. The emergency stop is AI_DISABLED (ai-flags.ts).
 */

export interface RateLimit {
  /** Requests allowed per key within the window. */
  max: number
  windowMs: number
  /** Keys kept in memory; past this, stale and then oldest keys are dropped. */
  maxKeys: number
}

const HOUR = 60 * 60_000

/**
 * Gemini routes (/plan, /intro and /summary share one budget), per IP for guests and per account for
 * users. A full loop is about 4 calls (plan twice, intro, summary), so ~7 loops an hour. Gemini is
 * the one provider that could bill us.
 */
export const GEMINI_GUEST_LIMIT: RateLimit = { max: 30, windowMs: HOUR, maxKeys: 10_000 }
export const GEMINI_USER_LIMIT: RateLimit = { max: 30, windowMs: HOUR, maxKeys: 10_000 }

/**
 * /tts, per IP for guests and per account for users: 2 calls per session (intro, recap), so ~15
 * sessions an hour. Generous on purpose: ElevenLabs can't bill overage on our plan, so the worst
 * case is running out of monthly characters (then everyone hears the browser voice).
 */
export const TTS_GUEST_LIMIT: RateLimit = { max: 30, windowMs: HOUR, maxKeys: 10_000 }
export const TTS_USER_LIMIT: RateLimit = { max: 30, windowMs: HOUR, maxKeys: 10_000 }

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
