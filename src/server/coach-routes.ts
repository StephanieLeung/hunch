/**
 * /api/coach/*: the personalized plan, session intro and summary (Gemini),
 * and text-to-speech (ElevenLabs).
 *
 * Sign-in is optional in Hunch, so every route also serves signed-out guests,
 * behind best-effort limits (rate-limit.ts): per IP for guests, per account
 * for signed-in users. Over the limit, /plan, /intro and /summary answer with
 * the built-in fallback instead of calling Gemini, and /tts answers 429 (the
 * client uses the browser voice). /tts has its own limits. CLAUDE.md rule 7.
 *
 * Two server-side flags (ai-flags.ts) tighten this on the public app:
 * GEMINI_REQUIRE_SIGN_IN gives guests the fallback instead of Gemini, and
 * AI_DISABLED stops every Gemini and ElevenLabs call.
 *
 * Bodies are size-capped and zod-validated. When a key is missing or a call
 * fails, /plan, /intro and /summary fall back to built-in text (and say so).
 * /tts answers 503 (off or not configured), 429 (a limit) or 502 (ElevenLabs
 * failed), and the client uses the browser voice for each.
 */

import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { z } from 'zod'
import { isAnonymousUserId } from 'deepspace/worker'
import type { VerifyResult } from 'deepspace/worker'
import type { AppContext, Env } from '../../worker.js'
import { readAiFlags } from './ai-flags.js'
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
import { buildIntroPrompt, buildPlanPrompt, buildSummaryPrompt, type Prompt } from './prompts.js'
import {
  createRateLimiter,
  GEMINI_GUEST_LIMIT,
  GEMINI_USER_LIMIT,
  TTS_GUEST_LIMIT,
  TTS_USER_LIMIT,
  type RateLimiter,
} from './rate-limit.js'

type ResolveAuth = (req: Request, env: Env) => Promise<VerifyResult | null>
type CoachContext = Context<AppContext>

/** Who's calling: a signed-in user, or a guest (no valid JWT) keyed by IP. */
type Caller = { kind: 'user'; userId: string } | { kind: 'guest'; ip: string }

async function resolveCaller(c: CoachContext, resolveAuth: ResolveAuth): Promise<Caller> {
  const auth = await resolveAuth(c.req.raw, c.env)
  if (auth && !isAnonymousUserId(auth.userId)) return { kind: 'user', userId: auth.userId }
  return { kind: 'guest', ip: c.req.header('CF-Connecting-IP') ?? 'unknown' }
}

/** Counts one call against the caller's limit: per IP for a guest, per account for a user. */
function take(caller: Caller, guest: RateLimiter, user: RateLimiter): boolean {
  return caller.kind === 'guest' ? guest.take(caller.ip) : user.take(caller.userId)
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

/** One per provider and kind of caller: per IP for guests, per account for users. */
export interface CoachLimiters {
  geminiGuest: RateLimiter
  geminiUser: RateLimiter
  ttsGuest: RateLimiter
  ttsUser: RateLimiter
}

export function registerCoachRoutes(
  app: Hono<AppContext>,
  resolveAuth: ResolveAuth,
  /** Passed in by tests; defaults to the limits in rate-limit.ts. */
  limiters: Partial<CoachLimiters> = {},
): void {
  const coach = new Hono<AppContext>()
  const geminiGuestLimiter = limiters.geminiGuest ?? createRateLimiter(GEMINI_GUEST_LIMIT)
  const geminiUserLimiter = limiters.geminiUser ?? createRateLimiter(GEMINI_USER_LIMIT)
  const ttsGuestLimiter = limiters.ttsGuest ?? createRateLimiter(TTS_GUEST_LIMIT)
  const ttsUserLimiter = limiters.ttsUser ?? createRateLimiter(TTS_USER_LIMIT)

  /** Why a Gemini route must answer with the fallback, or null to call Gemini. Counts the call against the caller's limit. */
  async function blockedReason(c: CoachContext, route: string): Promise<FallbackReason | null> {
    const flags = readAiFlags(c.env)
    if (flags.disabled) return 'disabled'
    const caller = await resolveCaller(c, resolveAuth)
    logCall(c, caller)
    if (caller.kind === 'guest' && flags.geminiRequiresSignIn) return 'sign_in_required'
    if (take(caller, geminiGuestLimiter, geminiUserLimiter)) return null
    warn(route, `over the ${caller.kind} rate limit`)
    return 'rate_limited'
  }

  coach.post('/plan', limit(PLAN_BODY_MAX), async (c) => {
    const body = await parseBody(c, PlanRequestSchema)
    if (!body.ok) return body.response
    const req = body.data
    const blocked = await blockedReason(c, 'plan')
    if (blocked) return c.json(planFallback(req, blocked))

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
    const blocked = await blockedReason(c, 'intro')
    if (blocked) return c.json(textFallback(fallbackIntro(req), blocked))
    return c.json(await generateText(c.env, 'intro', buildIntroPrompt(req), IntroTextSchema, () => fallbackIntro(req)))
  })

  coach.post('/summary', limit(SUMMARY_BODY_MAX), async (c) => {
    const body = await parseBody(c, SummaryRequestSchema)
    if (!body.ok) return body.response
    const req = body.data
    const blocked = await blockedReason(c, 'summary')
    if (blocked) return c.json(textFallback(fallbackSummary(req), blocked))
    return c.json(
      await generateText(c.env, 'summary', buildSummaryPrompt(req), SummaryTextSchema, () => fallbackSummary(req)),
    )
  })

  coach.post('/tts', limit(TTS_BODY_MAX), async (c) => {
    const body = await parseBody(c, TtsRequestSchema)
    if (!body.ok) return body.response
    // 503 (off or not configured) and 429 (over the limit) both make the client use the browser voice.
    if (readAiFlags(c.env).disabled) return c.json({ error: 'tts_unavailable' } satisfies CoachErrorBody, 503)
    const caller = await resolveCaller(c, resolveAuth)
    logCall(c, caller)
    if (!take(caller, ttsGuestLimiter, ttsUserLimiter)) {
      warn('tts', `over the ${caller.kind} rate limit`)
      return c.json({ error: 'tts_rate_limited' } satisfies CoachErrorBody, 429)
    }

    const { ELEVENLABS_API_KEY: key, ELEVENLABS_VOICE_ID: voiceId } = c.env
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
