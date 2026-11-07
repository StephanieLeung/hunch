/**
 * /api/coach/*: the paid routes (Gemini, ElevenLabs).
 *
 * Every route here spends our API credits, so each one requires a signed-in,
 * non-anonymous user (CLAUDE.md rule 7). Keys come from `env` only.
 *
 * Routes:
 *   POST /api/coach/tts  { text }  → audio/mpeg   (dynamic lines: session intro + summary)
 *
 * The plan / intro / summary Gemini routes get added here too.
 */

import type { Context, Hono } from 'hono'
import { isAnonymousUserId } from 'deepspace/worker'
import type { VerifyResult } from 'deepspace/worker'
import { z } from 'zod'
import type { AppContext, Env } from '../../worker.js'
import { ElevenLabsError, synthesizeSpeech, TTS_MAX_CHARS } from './elevenlabs.js'

type ResolveAuth = (req: Request, env: Env) => Promise<VerifyResult | null>

const TtsBody = z.object({
  text: z.string().trim().min(1).max(TTS_MAX_CHARS),
})

/** Signed-in, non-anonymous caller, or null. */
async function requireUser(c: Context<AppContext>, resolveAuth: ResolveAuth): Promise<VerifyResult | null> {
  const auth = await resolveAuth(c.req.raw, c.env)
  if (!auth || isAnonymousUserId(auth.userId)) return null
  return auth
}

export function registerCoachRoutes(app: Hono<AppContext>, resolveAuth: ResolveAuth): void {
  app.post('/api/coach/tts', async (c) => {
    const auth = await requireUser(c, resolveAuth)
    if (!auth) return c.json({ error: 'Sign in required' }, 401)

    const { ELEVENLABS_API_KEY: apiKey, ELEVENLABS_VOICE_ID: voiceId } = c.env
    if (!apiKey || !voiceId) return c.json({ error: 'Voice is not configured' }, 503)

    const parsed = TtsBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: `text must be 1–${TTS_MAX_CHARS} characters` }, 400)

    console.info(`[coach/tts] caller=${auth.userId} chars=${parsed.data.text.length}`)
    try {
      const audio = await synthesizeSpeech({ apiKey, voiceId, text: parsed.data.text })
      return new Response(audio, {
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store' },
      })
    } catch (err) {
      // Log the upstream detail server-side; the client only needs to fall back to browser speech.
      console.error('[coach/tts]', err instanceof Error ? err.message : String(err))
      const status = err instanceof ElevenLabsError && err.status === 429 ? 429 : 502
      return c.json({ error: 'Voice generation failed' }, status)
    }
  })
}
