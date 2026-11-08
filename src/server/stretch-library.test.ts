import { describe, expect, it } from 'vitest'
import { DISCOMFORT_AREAS, HOLD_SECONDS, STRETCH_IDS, STRETCHES } from './stretch-library'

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
