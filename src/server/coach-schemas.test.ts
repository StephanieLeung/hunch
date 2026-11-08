import { describe, expect, it } from 'vitest'
import {
  GeminiPlanSchema,
  INTRO_MAX_CHARS,
  IntroRequestSchema,
  PLAN_RESPONSE_JSON_SCHEMA,
  PLAN_STRETCHES,
  PlanRequestSchema,
  SUMMARY_MAX_CHARS,
  SummaryRequestSchema,
  TTS_MAX_CHARS,
  TtsRequestSchema,
} from './coach-schemas'
import { HOLD_SECONDS, PLAN_STRETCH_IDS } from './stretch-library'
import { FRONT, GEMINI_PLAN, PLAN_REQUEST, SUMMARY_REQUEST } from './test-fixtures'

describe('PlanRequestSchema', () => {
  it('accepts a full request and a discomfort-only one', () => {
    expect(PlanRequestSchema.safeParse(PLAN_REQUEST).success).toBe(true)
    expect(PlanRequestSchema.safeParse({ discomfortAreas: [] }).success).toBe(true)
  })

  it('accepts a fraction a float hair over 1 (summed 1/n)', () => {
    const front = { ...FRONT, metrics: { ...FRONT.metrics, neckRatio: { ...FRONT.metrics.neckRatio, fractionPast: 1.0000000000000002 } } }
    expect(PlanRequestSchema.safeParse({ front, discomfortAreas: [] }).success).toBe(true)
  })

  it.each([
    ['an unknown area', { discomfortAreas: ['knees'] }],
    ['duplicate areas', { discomfortAreas: ['neck', 'neck'] }],
    ['missing discomfortAreas', {}],
    ['a fraction above 1', { front: { ...FRONT, slouchFraction: 1.5 }, discomfortAreas: [] }],
    ['NaN', { front: { ...FRONT, samples: NaN }, discomfortAreas: [] }],
    ['a missing metric', { front: { ...FRONT, metrics: { ...FRONT.metrics, headTilt: undefined } }, discomfortAreas: [] }],
    ['a side angle out of range', { side: { cvaDropDeg: 400 }, discomfortAreas: [] }],
  ])('rejects %s', (_, body) => {
    expect(PlanRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('other request schemas', () => {
  it('validates intro requests', () => {
    expect(IntroRequestSchema.safeParse({ stretches: ['neck_tilt'], discomfortAreas: [] }).success).toBe(true)
    expect(IntroRequestSchema.safeParse({ stretches: [], discomfortAreas: [] }).success).toBe(false)
    expect(IntroRequestSchema.safeParse({ stretches: ['neck_tilt', 'neck_tilt'], discomfortAreas: [] }).success).toBe(false)
    expect(IntroRequestSchema.safeParse({ stretches: ['yoga'], discomfortAreas: [] }).success).toBe(false)
  })

  it('validates summary requests', () => {
    expect(SummaryRequestSchema.safeParse(SUMMARY_REQUEST).success).toBe(true)
    const bad = { ...SUMMARY_REQUEST, stretches: [{ ...SUMMARY_REQUEST.stretches[0], corrections: -1 }] }
    expect(SummaryRequestSchema.safeParse(bad).success).toBe(false)
  })

  it('caps TTS text and trims it', () => {
    expect(TtsRequestSchema.parse({ text: '  hi  ' }).text).toBe('hi')
    expect(TtsRequestSchema.safeParse({ text: '   ' }).success).toBe(false)
    expect(TtsRequestSchema.safeParse({ text: 'x'.repeat(TTS_MAX_CHARS + 1) }).success).toBe(false)
  })

  it('lets any intro or summary fit in one TTS call', () => {
    expect(TTS_MAX_CHARS).toBeGreaterThanOrEqual(INTRO_MAX_CHARS)
    expect(TTS_MAX_CHARS).toBeGreaterThanOrEqual(SUMMARY_MAX_CHARS)
  })
})

describe('GeminiPlanSchema', () => {
  const stretch = (id: string, holdSeconds = 20) => ({ id, reason: 'Because.', holdSeconds })

  it('accepts a valid plan', () => {
    expect(GeminiPlanSchema.safeParse(GEMINI_PLAN).success).toBe(true)
  })

  it('accepts 3 stretches', () => {
    const three = ['neck_tilt', 'side_reach', 'chest_opener'].map((id) => stretch(id))
    expect(GeminiPlanSchema.safeParse({ stretches: three, summary: 'ok' }).success).toBe(true)
  })

  it.each([
    ['2 stretches', ['neck_tilt', 'side_reach'].map((id) => stretch(id))],
    ['5 stretches', [...PLAN_STRETCH_IDS, 'neck_tilt'].map((id) => stretch(id))],
    ['an unknown ID', ['neck_tilt', 'side_reach', 'chest_opener', 'wrist_roll'].map((id) => stretch(id))],
    ['a disabled stretch', ['neck_tilt', 'side_reach', 'chest_opener', 'cross_body'].map((id) => stretch(id))],
    ['duplicate IDs', ['neck_tilt', 'neck_tilt', 'chest_opener', 'side_reach'].map((id) => stretch(id))],
    ['a 5s hold', [stretch('neck_tilt', 5), stretch('side_reach'), stretch('chest_opener')]],
    ['a 120s hold', [stretch('neck_tilt', 120), stretch('side_reach'), stretch('chest_opener')]],
    ['a fractional hold', [stretch('neck_tilt', 20.5), stretch('side_reach'), stretch('chest_opener')]],
  ])('rejects %s', (_, stretches) => {
    expect(GeminiPlanSchema.safeParse({ stretches, summary: 'ok' }).success).toBe(false)
  })

  it('rejects a missing summary', () => {
    expect(GeminiPlanSchema.safeParse({ stretches: GEMINI_PLAN.stretches }).success).toBe(false)
  })
})

describe('PLAN_RESPONSE_JSON_SCHEMA', () => {
  const items = PLAN_RESPONSE_JSON_SCHEMA.properties.stretches.items

  it('lists exactly the plan stretch IDs as an enum (no disabled ones)', () => {
    expect(items.properties.id.enum).toEqual([...PLAN_STRETCH_IDS])
    expect(items.properties.id.enum).not.toContain('cross_body')
  })

  it('matches the zod bounds', () => {
    expect(PLAN_RESPONSE_JSON_SCHEMA.properties.stretches.minItems).toBe(PLAN_STRETCHES.min)
    expect(PLAN_RESPONSE_JSON_SCHEMA.properties.stretches.maxItems).toBe(PLAN_STRETCHES.max)
    expect(items.properties.holdSeconds.minimum).toBe(HOLD_SECONDS.min)
    expect(items.properties.holdSeconds.maximum).toBe(HOLD_SECONDS.max)
  })
})
