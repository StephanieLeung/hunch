import { describe, expect, it } from 'vitest'
import { PlanSchema, TTS_MAX_CHARS } from './coach-schemas'
import { fallbackIntro, fallbackPlan, fallbackSummary, toPlanStretch } from './fallbacks'
import { DISABLED_STRETCH_IDS, DISCOMFORT_AREAS, STRETCHES, type DiscomfortArea } from './stretch-library'
import { SUMMARY_REQUEST } from './test-fixtures'

/** Every subset of the discomfort areas (16 of them). */
function allAreaCombos(): DiscomfortArea[][] {
  return Array.from({ length: 1 << DISCOMFORT_AREAS.length }, (_, mask) =>
    DISCOMFORT_AREAS.filter((_, i) => mask & (1 << i)),
  )
}

describe('fallbackPlan', () => {
  it('returns a valid 4-stretch plan with no disabled stretch for every combination of areas', () => {
    for (const areas of allAreaCombos()) {
      const plan = fallbackPlan(areas)
      expect(PlanSchema.safeParse(plan).success, areas.join(',')).toBe(true)
      expect(plan.stretches).toHaveLength(4)
      for (const s of plan.stretches) expect(DISABLED_STRETCH_IDS).not.toContain(s.id)
    }
  })

  it('puts the best match first', () => {
    expect(fallbackPlan(['neck']).stretches[0].id).toBe('neck_tilt')
    expect(fallbackPlan(['upper_back']).stretches[0].id).toBe('chest_opener')
    expect(fallbackPlan(['neck', 'shoulders']).stretches[0].id).toBe('shoulder_shrug')
  })

  it('falls back to the default order with nothing to go on', () => {
    expect(fallbackPlan([]).stretches.map((s) => s.id)).toEqual([
      'neck_tilt',
      'chest_opener',
      'shoulder_shrug',
      'upper_back_round',
    ])
  })

  it('covers wrists with the prayer stretch', () => {
    const plan = fallbackPlan(['wrists'])
    expect(plan.stretches[0].id).toBe('wrist_prayer')
    expect(plan.summary).toContain('focused on your wrists')
    expect(plan.summary).not.toContain('None of these stretches target your wrists')
  })

  it('gives every picked area a stretch, wrists included', () => {
    for (const areas of allAreaCombos()) {
      const plan = fallbackPlan(areas)
      for (const area of areas) {
        expect(plan.stretches.some((s) => STRETCHES[s.id].areas.includes(area)), `${areas.join(',')}: ${area}`).toBe(true)
      }
      expect(plan.summary).not.toContain('None of these stretches target your wrists')
    }
    expect(fallbackPlan(['neck', 'shoulders', 'upper_back', 'wrists']).stretches.map((s) => s.id)).toContain('wrist_prayer')
  })

  it('names the areas it focuses on', () => {
    expect(fallbackPlan(['neck', 'upper_back']).summary).toContain('focused on your neck and upper back')
  })
})

describe('toPlanStretch', () => {
  it('fills sides from the library and reps only for rep stretches', () => {
    expect(toPlanStretch('neck_tilt', 'r', 25)).toEqual({ id: 'neck_tilt', reason: 'r', holdSeconds: 25, sides: 'both' })
    expect(toPlanStretch('shoulder_shrug', 'r', 20)).toMatchObject({ sides: 'none', reps: 10 })
  })
})

describe('fallbackIntro / fallbackSummary', () => {
  it('introduces the first stretch, and welcomes returning users back', () => {
    expect(fallbackIntro({ stretches: ['chest_opener'], discomfortAreas: [] })).toContain('First up: chest opener.')
    expect(fallbackIntro({ stretches: ['neck_tilt'], discomfortAreas: [], sessionNumber: 3 })).toMatch(/^Welcome back!/)
  })

  it('summarizes completion and average form over completed holds', () => {
    const text = fallbackSummary(SUMMARY_REQUEST)
    expect(text).toContain('You finished 2 of 3 stretches and held good form 85% of the time.')
    expect(text.length).toBeLessThanOrEqual(TTS_MAX_CHARS)
  })

  it('gives a form tip when form was weak', () => {
    const text = fallbackSummary({
      stretches: [{ id: 'neck_tilt', completed: true, inPositionFraction: 0.4, corrections: 5 }],
      durationSeconds: 60,
    })
    expect(text).toContain('settle into each position')
  })

  it('stays kind when nothing was completed', () => {
    const text = fallbackSummary({
      stretches: [{ id: 'neck_tilt', completed: false, inPositionFraction: 0, corrections: 0 }],
      durationSeconds: 10,
    })
    expect(text).toContain('Thanks for giving it a go')
  })
})
