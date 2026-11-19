/**
 * The /api/coach/* contract: request bodies (zod), Gemini output validation,
 * the JSON schemas we hand Gemini, and the response types the client uses.
 *
 * Imports zod and two small server modules (stretch-library, the TTS cap from
 * elevenlabs). The client only ever uses `import type` from here, so none of
 * it reaches the bundle.
 *
 * Only numbers and enums come in. No free text reaches a prompt, and nothing
 * here ever carries an image (CLAUDE.md rule 1).
 */

import { z } from 'zod'
import type { DriftSummary } from '../vision/calibration'
import { TTS_MAX_CHARS } from './elevenlabs'
import { DISCOMFORT_AREAS, HOLD_SECONDS, PLAN_STRETCH_IDS, STRETCH_IDS } from './stretch-library'

// ---- Caps -------------------------------------------------------------------

/** Max request body sizes, in bytes. */
export const PLAN_BODY_MAX = 8 * 1024
export const INTRO_BODY_MAX = 2 * 1024
export const SUMMARY_BODY_MAX = 4 * 1024
export const TTS_BODY_MAX = 8 * 1024

/** Hard cap on text sent to ElevenLabs (billed per character). Defined next to the TTS call. */
export { TTS_MAX_CHARS }
/** Gemini's intro/summary must fit in one TTS call, so these stay ≤ TTS_MAX_CHARS. */
export const INTRO_MAX_CHARS = 400
export const SUMMARY_MAX_CHARS = 600

/** A plan has 3–4 stretches, picked from the enabled ones (PLAN_STRETCH_IDS). */
export const PLAN_STRETCHES = { min: 3, max: 4 } as const

// ---- Helpers ----------------------------------------------------------------

function unique(xs: readonly unknown[]): boolean {
  return new Set(xs).size === xs.length
}

/** Any library stretch (intro and summary requests). */
export const StretchIdSchema = z.enum(STRETCH_IDS)
/** Stretches a new plan may contain: disabled ones are left out. */
export const PlanStretchIdSchema = z.enum(PLAN_STRETCH_IDS)
export const DiscomfortAreaSchema = z.enum(DISCOMFORT_AREAS)

/** 0–1, with a little float slack for fractions a client builds up by summing. */
const fraction = z.number().min(0).max(1 + 1e-6)
/** A metric deviation: a fraction for ratios, degrees for tilts. Bounded so junk can't reach a prompt. */
const deviation = z.number().min(-1000).max(1000)

// ---- Requests ---------------------------------------------------------------

const MetricDriftSchema = z.object({
  meanDeviation: deviation,
  maxDeviation: deviation,
  fractionPast: fraction,
})

/** Front-view drift summary from work mode (createDriftAccumulator). tsc fails here if its shape changes. */
export const DriftSummarySchema = z.object({
  samples: z.number().int().min(0).max(1_000_000),
  slouchFraction: fraction,
  metrics: z.object({
    neckRatio: MetricDriftSchema,
    headSizeRatio: MetricDriftSchema,
    shoulderTilt: MetricDriftSchema,
    headTilt: MetricDriftSchema,
    shoulderY: MetricDriftSchema,
    shoulderWidth: MetricDriftSchema,
    shoulderShrug: MetricDriftSchema,
  }),
}) satisfies z.ZodType<DriftSummary>

/**
 * Side-view change from the upright to the natural side capture, in degrees.
 * Positive = worse, like DriftSummary. Loose on purpose: side.ts isn't built yet.
 */
export const SideChangeSchema = z.object({
  /** Craniovertebral angle drop: how much further forward the head sits. */
  cvaDropDeg: z.number().min(-90).max(90).optional(),
  /** How much further the head pitches down (looking at the screen). */
  headPitchRiseDeg: z.number().min(-90).max(90).optional(),
})

const DiscomfortAreasSchema = z
  .array(DiscomfortAreaSchema)
  .max(DISCOMFORT_AREAS.length)
  .refine(unique, 'duplicate discomfort area')

export const PlanRequestSchema = z.object({
  /** Optional so a failed calibration can still get a plan from discomfort areas alone. */
  front: DriftSummarySchema.optional(),
  side: SideChangeSchema.optional(),
  discomfortAreas: DiscomfortAreasSchema,
})

export const IntroRequestSchema = z.object({
  /** The plan's stretches, in session order. */
  stretches: z.array(StretchIdSchema).min(1).max(PLAN_STRETCHES.max).refine(unique, 'duplicate stretch'),
  discomfortAreas: DiscomfortAreasSchema,
  /** 1 = first session. */
  sessionNumber: z.number().int().min(1).max(10_000).optional(),
})

export const StretchResultSchema = z.object({
  id: StretchIdSchema,
  completed: z.boolean(),
  /** Share of the hold time spent in the correct position. */
  inPositionFraction: fraction,
  /** Form corrections played during this stretch. */
  corrections: z.number().int().min(0).max(100),
  /** Reps counted, rep stretches only. */
  reps: z.number().int().min(0).max(100).optional(),
})

export const SummaryRequestSchema = z.object({
  stretches: z
    .array(StretchResultSchema)
    .min(1)
    .max(PLAN_STRETCHES.max)
    .refine((s) => unique(s.map((x) => x.id)), 'duplicate stretch'),
  durationSeconds: z.number().min(0).max(4 * 3600),
  /** The work-mode stretch before this break, if any. */
  workMode: z
    .object({
      minutes: z.number().min(0).max(24 * 60),
      nudges: z.number().int().min(0).max(1000),
    })
    .optional(),
})

export const TtsRequestSchema = z.object({
  text: z.string().trim().min(1).max(TTS_MAX_CHARS),
})

export type SideChange = z.infer<typeof SideChangeSchema>
export type PlanRequest = z.infer<typeof PlanRequestSchema>
export type IntroRequest = z.infer<typeof IntroRequestSchema>
export type StretchResult = z.infer<typeof StretchResultSchema>
export type SummaryRequest = z.infer<typeof SummaryRequestSchema>

// ---- Plan -------------------------------------------------------------------

const GeminiPlanStretchSchema = z.object({
  id: PlanStretchIdSchema,
  reason: z.string().trim().min(1).max(300),
  /** Seconds per side. */
  holdSeconds: z.number().int().min(HOLD_SECONDS.min).max(HOLD_SECONDS.max),
})

/** What Gemini must return. Anything else → the fallback plan. */
export const GeminiPlanSchema = z.object({
  stretches: z
    .array(GeminiPlanStretchSchema)
    .min(PLAN_STRETCHES.min)
    .max(PLAN_STRETCHES.max)
    .refine((s) => unique(s.map((x) => x.id)), 'duplicate stretch id'),
  summary: z.string().trim().min(1).max(800),
})

/** A plan stretch as the client sees it. `sides` and `reps` come from the library, not Gemini. */
export const PlanStretchSchema = GeminiPlanStretchSchema.extend({
  sides: z.enum(['left', 'right', 'both', 'none']),
  /** Target reps, rep stretches only (holdSeconds is ignored for those). */
  reps: z.number().int().positive().optional(),
})

export const PlanSchema = z.object({
  stretches: z
    .array(PlanStretchSchema)
    .min(PLAN_STRETCHES.min)
    .max(PLAN_STRETCHES.max)
    .refine((s) => unique(s.map((x) => x.id)), 'duplicate stretch id'),
  summary: z.string().min(1),
})

export type GeminiPlan = z.infer<typeof GeminiPlanSchema>
export type PlanStretch = z.infer<typeof PlanStretchSchema>
export type Plan = z.infer<typeof PlanSchema>

/** Sent to Gemini as `responseJsonSchema`. Mirrors GeminiPlanSchema; the plan stretch IDs are an enum. */
export const PLAN_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    stretches: {
      type: 'array',
      minItems: PLAN_STRETCHES.min,
      maxItems: PLAN_STRETCHES.max,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', enum: [...PLAN_STRETCH_IDS] },
          reason: {
            type: 'string',
            description: 'One sentence, at most 20 words, telling the user why this stretch helps them.',
          },
          holdSeconds: {
            type: 'integer',
            minimum: HOLD_SECONDS.min,
            maximum: HOLD_SECONDS.max,
            description: 'Hold time in seconds, per side.',
          },
        },
        required: ['id', 'reason', 'holdSeconds'],
      },
    },
    summary: {
      type: 'string',
      description: '1–2 friendly sentences about what you noticed and what the plan focuses on.',
    },
  },
  required: ['stretches', 'summary'],
}

// ---- Intro / summary text ---------------------------------------------------

export const IntroTextSchema = z.object({ text: z.string().trim().min(1).max(INTRO_MAX_CHARS) })
export const SummaryTextSchema = z.object({ text: z.string().trim().min(1).max(SUMMARY_MAX_CHARS) })

/** Sent to Gemini as `responseJsonSchema` for /intro and /summary. */
export const TEXT_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: { text: { type: 'string', description: 'The words to speak aloud.' } },
  required: ['text'],
}

// ---- Responses --------------------------------------------------------------

export type CoachSource = 'gemini' | 'fallback'
/**
 * `rate_limited`: the caller went over GEMINI_GUEST_LIMIT (per IP) or GEMINI_USER_LIMIT (per account), server/rate-limit.ts.
 * `sign_in_required`: GEMINI_REQUIRE_SIGN_IN is on and the caller is a guest (server/ai-flags.ts).
 * `disabled`: AI_DISABLED is on, so nobody gets Gemini (server/ai-flags.ts).
 */
export type FallbackReason =
  | 'no_api_key'
  | 'gemini_failed'
  | 'invalid_output'
  | 'rate_limited'
  | 'sign_in_required'
  | 'disabled'

export interface PlanResponse {
  plan: Plan
  source: CoachSource
  /** Set when source is 'fallback'. */
  fallbackReason?: FallbackReason
}

export interface TextResponse {
  /** Short, speakable text (VOICE_MODE=browser can speak it for free). */
  text: string
  source: CoachSource
  fallbackReason?: FallbackReason
}

export interface CoachErrorBody {
  error: string
  issues?: { path: string; message: string }[]
}
