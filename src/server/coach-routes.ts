/**
 * /api/coach/*: the personalized plan, session intro and summary (Gemini),
 * and text-to-speech (ElevenLabs).
 *
 * Sign-in is optional in Hunch, so /plan, /intro and /summary also serve
 * signed-out guests, behind a best-effort per-IP limit (guest-limit.ts): over
 * it, they answer with the built-in fallback instead of calling Gemini. /tts
 * stays signed-in only (ElevenLabs is our scarcest quota and the demo needs
 * it); guests hear the browser voice instead. CLAUDE.md rule 7.
 *
 * Bodies are size-capped and zod-validated. When a key is missing or a call
 * fails, /plan, /intro and /summary fall back to built-in text (and say so);
 * /tts answers 503 so the client uses the browser voice.
 */

import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { z } from 'zod'
import { isAnonymousUserId } from 'deepspace/worker'
import type { VerifyResult } from 'deepspace/worker'
import type { AppContext, Env } from '../../worker.js'
import {
  GeminiPlanSchema,
  INTRO_BODY_MAX,
  IntroRequestSchema,
  IntroTextSchema,
  PLAN_BODY_MAX,
  PLAN_RESPONSE_JSON_SCHEMA,
  PlanRequestSchema,
  SUMMARY_BODY_MAX,
  SummaryRequestSchema,
  SummaryTextSchema,
  TEXT_RESPONSE_JSON_SCHEMA,
  TTS_BODY_MAX,
  TtsRequestSchema,
  type CoachErrorBody,
  type FallbackReason,
  type PlanRequest,
  type PlanResponse,
  type TextResponse,
} from './coach-schemas.js'
import { ElevenLabsError, synthesizeSpeech } from './elevenlabs.js'
import { fallbackIntro, fallbackPlan, fallbackSummary, toPlanStretch } from './fallbacks.js'
import { callGemini } from './gemini.js'
import { createRateLimiter, GUEST_LIMIT, type RateLimiter } from './guest-limit.js'
import { buildIntroPrompt, buildPlanPrompt, buildSummaryPrompt, type Prompt } from './prompts.js'

type ResolveAuth = (req: Request, env: Env) => Promise<VerifyResult | null>
type CoachContext = Context<AppContext>

/** Who's calling: a signed-in user, or a guest (no session, or an anonymous one) keyed by IP. */
type Caller = { kind: 'user'; userId: string } | { kind: 'guest'; ip: string }

async function resolveCaller(c: CoachContext, resolveAuth: ResolveAuth): Promise<Caller> {
  const auth = await resolveAuth(c.req.raw, c.env)
  if (auth && !isAnonymousUserId(auth.userId)) return { kind: 'user', userId: auth.userId }
  return { kind: 'guest', ip: c.req.header('CF-Connecting-IP') ?? 'unknown' }
}

/** Attribution: these calls cost money, and the platform's request log carries no user. Never the IP. */
function logCall(c: CoachContext, caller: Caller): void {
  console.info(`[coach] ${c.req.method} ${c.req.path} caller=${caller.kind === 'user' ? caller.userId : 'guest'}`)
}

/** Caps on Gemini's output (thinking tokens count too). A runaway reply fails validation → fallback. */
const PLAN_MAX_OUTPUT_TOKENS = 4096
const TEXT_MAX_OUTPUT_TOKENS = 2048

function warn(route: string, detail: string): void {
  // Route and reason only: never keys, env or request headers.
  console.warn(`[coach] ${route}: ${detail}`)
}

const limit = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: 'body_too_large' } satisfies CoachErrorBody, 413),
  })

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response }

async function parseBody<S extends z.ZodType>(c: CoachContext, schema: S): Promise<Parsed<z.output<S>>> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    return { ok: false, response: c.json({ error: 'invalid_json' } satisfies CoachErrorBody, 400) }
  }
  const result = schema.safeParse(raw)
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 10)
      .map((i) => ({ path: i.path.map(String).join('.'), message: i.message }))
    return { ok: false, response: c.json({ error: 'invalid_body', issues } satisfies CoachErrorBody, 400) }
  }
  return { ok: true, data: result.data }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function issueSummary(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`)
    .join('; ')
}

function planFallback(req: PlanRequest, fallbackReason: FallbackReason): PlanResponse {
  return { plan: fallbackPlan(req.discomfortAreas), source: 'fallback', fallbackReason }
}

function textFallback(text: string, fallbackReason: FallbackReason): TextResponse {
  return { text, source: 'fallback', fallbackReason }
}

/** Shared by /intro and /summary: Gemini text, or the template when that fails. */
async function generateText(
  env: Env,
  route: string,
  prompt: Prompt,
  schema: typeof IntroTextSchema | typeof SummaryTextSchema,
  fallback: () => string,
): Promise<TextResponse> {
  const key = env.GEMINI_API_KEY
  if (!key) return textFallback(fallback(), 'no_api_key')

  const result = await callGemini(key, {
    ...prompt,
    schema: TEXT_RESPONSE_JSON_SCHEMA,
    maxOutputTokens: TEXT_MAX_OUTPUT_TOKENS,
  })
  if (!result.ok) {
    warn(route, result.error)
    return textFallback(fallback(), 'gemini_failed')
  }
  const parsed = schema.safeParse(parseJson(result.text))
  if (!parsed.success) {
    warn(route, `invalid output: ${issueSummary(parsed.error)}`)
    return textFallback(fallback(), 'invalid_output')
  }
  return { text: parsed.data.text, source: 'gemini' }
}

export function registerCoachRoutes(
  app: Hono<AppContext>,
  resolveAuth: ResolveAuth,
  /** Per-IP limit for guests on the Gemini routes. Passed in by tests. */
  guestLimiter: RateLimiter = createRateLimiter(GUEST_LIMIT),
): void {
  const coach = new Hono<AppContext>()

  /** Resolves and logs the caller. True when a guest is over GUEST_LIMIT: answer with the fallback. */
  async function guestOverLimit(c: CoachContext): Promise<boolean> {
    const caller = await resolveCaller(c, resolveAuth)
    logCall(c, caller)
    return caller.kind === 'guest' && !guestLimiter.take(caller.ip)
  }

  // TTS is signed-in only, checked before any body is read. Anonymous sessions don't count.
  coach.use('/tts', async (c, next) => {
    const caller = await resolveCaller(c, resolveAuth)
    if (caller.kind === 'guest') return c.json({ error: 'unauthorized' } satisfies CoachErrorBody, 401)
    logCall(c, caller)
    await next()
  })

  coach.post('/plan', limit(PLAN_BODY_MAX), async (c) => {
    const body = await parseBody(c, PlanRequestSchema)
    if (!body.ok) return body.response
    const req = body.data
    if (await guestOverLimit(c)) return c.json(planFallback(req, 'rate_limited'))

    const key = c.env.GEMINI_API_KEY
    if (!key) return c.json(planFallback(req, 'no_api_key'))

    const result = await callGemini(key, {
      ...buildPlanPrompt(req),
      schema: PLAN_RESPONSE_JSON_SCHEMA,
      maxOutputTokens: PLAN_MAX_OUTPUT_TOKENS,
    })
    if (!result.ok) {
      warn('plan', result.error)
      return c.json(planFallback(req, 'gemini_failed'))
    }

    const parsed = GeminiPlanSchema.safeParse(parseJson(result.text))
    if (!parsed.success) {
      warn('plan', `invalid output: ${issueSummary(parsed.error)}`)
      return c.json(planFallback(req, 'invalid_output'))
    }

    const response: PlanResponse = {
      plan: {
        stretches: parsed.data.stretches.map((s) => toPlanStretch(s.id, s.reason, s.holdSeconds)),
        summary: parsed.data.summary,
      },
      source: 'gemini',
    }
    return c.json(response)
  })

  coach.post('/intro', limit(INTRO_BODY_MAX), async (c) => {
    const body = await parseBody(c, IntroRequestSchema)
    if (!body.ok) return body.response
    const req = body.data
    if (await guestOverLimit(c)) return c.json(textFallback(fallbackIntro(req), 'rate_limited'))
    return c.json(await generateText(c.env, 'intro', buildIntroPrompt(req), IntroTextSchema, () => fallbackIntro(req)))
  })

  coach.post('/summary', limit(SUMMARY_BODY_MAX), async (c) => {
    const body = await parseBody(c, SummaryRequestSchema)
    if (!body.ok) return body.response
    const req = body.data
    if (await guestOverLimit(c)) return c.json(textFallback(fallbackSummary(req), 'rate_limited'))
    return c.json(
      await generateText(c.env, 'summary', buildSummaryPrompt(req), SummaryTextSchema, () => fallbackSummary(req)),
    )
  })

  coach.post('/tts', limit(TTS_BODY_MAX), async (c) => {
    const body = await parseBody(c, TtsRequestSchema)
    if (!body.ok) return body.response

    const { ELEVENLABS_API_KEY: key, ELEVENLABS_VOICE_ID: voiceId } = c.env
    // 503 = not configured: the client falls back to the browser voice.
    if (!key || !voiceId) return c.json({ error: 'tts_unavailable' } satisfies CoachErrorBody, 503)

    try {
      const audio = await synthesizeSpeech({ apiKey: key, voiceId, text: body.data.text })
      return new Response(audio, {
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store' },
      })
    } catch (err) {
      // ElevenLabs error messages never echo the key. The client falls back to the browser voice.
      warn('tts', err instanceof Error ? err.message : String(err))
      if (err instanceof ElevenLabsError && err.status === 429) {
        return c.json({ error: 'tts_rate_limited' } satisfies CoachErrorBody, 429)
      }
      return c.json({ error: 'tts_failed' } satisfies CoachErrorBody, 502)
    }
  })

  app.route('/api/coach', coach)
}
