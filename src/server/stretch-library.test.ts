import { describe, expect, it } from 'vitest'
import { ENABLED_STRETCH_IDS, VISION_STRETCH_IDS } from '@/vision/stretches'
import { PLAN_STRETCHES } from './coach-schemas'
import { DISCOMFORT_AREAS, HOLD_SECONDS, PLAN_STRETCH_IDS, STRETCH_IDS, STRETCHES } from './stretch-library'

describe('stretch library ↔ vision', () => {
  it('has the same stretch IDs as the vision detectors', () => {
    expect([...STRETCH_IDS]).toEqual([...VISION_STRETCH_IDS])
  })

  it('only plans stretches vision has enabled (keep both DISABLED_STRETCH_IDS lists equal)', () => {
    expect([...PLAN_STRETCH_IDS]).toEqual([...ENABLED_STRETCH_IDS])
  })

  it('has enough plan stretches for the smallest plan', () => {
    expect(PLAN_STRETCH_IDS.length).toBeGreaterThanOrEqual(PLAN_STRETCHES.min)
  })
})

describe('stretch library', () => {
  it('has exactly one entry per ID, keyed by its own id', () => {
    expect(Object.keys(STRETCHES).sort()).toEqual([...STRETCH_IDS].sort())
    for (const id of STRETCH_IDS) expect(STRETCHES[id].id).toBe(id)
  })

  it('keeps default holds within the sane range', () => {
    for (const s of Object.values(STRETCHES)) {
      expect(s.holdSeconds).toBeGreaterThanOrEqual(HOLD_SECONDS.min)
      expect(s.holdSeconds).toBeLessThanOrEqual(HOLD_SECONDS.max)
    }
  })

  it('only uses known discomfort areas, and every stretch helps at least one', () => {
    for (const s of Object.values(STRETCHES)) {
      expect(s.areas.length).toBeGreaterThan(0)
      for (const a of s.areas) expect(DISCOMFORT_AREAS).toContain(a)
    }
  })

  it('counts reps only for shoulder shrugs, with a target', () => {
    const reps = Object.values(STRETCHES).filter((s) => s.kind === 'reps')
    expect(reps.map((s) => s.id)).toEqual(['shoulder_shrug'])
    expect(STRETCHES.shoulder_shrug.reps).toBeGreaterThan(0)
  })
})
