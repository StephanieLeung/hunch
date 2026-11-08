import { describe, expect, it } from 'vitest'
import type { Plan } from '@/server/coach-schemas'
import type { DriftSummary } from '@/vision/calibration'
import { comparePlans, postureIssues } from './posture-report'

const calm = { meanDeviation: 0, maxDeviation: 0, fractionPast: 0 }
function drift(past: Partial<Record<keyof DriftSummary['metrics'], number>>, samples = 100): DriftSummary {
  const metrics = Object.fromEntries(
    (['neckRatio', 'headSizeRatio', 'shoulderTilt', 'headTilt', 'shoulderY', 'shoulderWidth', 'shoulderShrug'] as const).map(
      (k) => [k, { ...calm, fractionPast: past[k] ?? 0 }],
    ),
  ) as DriftSummary['metrics']
  return { samples, slouchFraction: 0.5, metrics }
}

describe('postureIssues', () => {
  it('lists the issues past the noise floor, worst first, grouping head metrics', () => {
    const issues = postureIssues(drift({ neckRatio: 0.2, headSizeRatio: 0.35, shoulderY: 0.5, headTilt: 0.02 }))
    expect(issues.map((i) => [i.id, i.share])).toEqual([
      ['sinking', 0.5],
      ['head_forward', 0.35],
    ])
  })

  it('is empty with no data or good posture', () => {
    expect(postureIssues(null)).toEqual([])
    expect(postureIssues(drift({ neckRatio: 0.9 }, 0))).toEqual([])
    expect(postureIssues(drift({}))).toEqual([])
  })
})

const stretch = (id: Plan['stretches'][number]['id']) => ({ id, reason: 'r', holdSeconds: 20, sides: 'both' as const })

describe('comparePlans', () => {
  it('splits the new plan into added and kept, and lists what was dropped', () => {
    const before: Plan = { stretches: [stretch('neck_tilt'), stretch('side_reach'), stretch('chest_opener')], summary: 's' }
    const after: Plan = { stretches: [stretch('upper_back_round'), stretch('neck_tilt'), stretch('chest_opener')], summary: 's' }
    const c = comparePlans(before, after)
    expect(c.added.map((s) => s.id)).toEqual(['upper_back_round'])
    expect(c.kept.map((s) => s.id)).toEqual(['neck_tilt', 'chest_opener'])
    expect(c.removed).toEqual(['side_reach'])
    expect(c.same).toBe(false)
  })

  it('reports the same stretches, and treats everything as new without an old plan', () => {
    const plan: Plan = { stretches: [stretch('neck_tilt'), stretch('side_reach'), stretch('chest_opener')], summary: 's' }
    expect(comparePlans(plan, { ...plan, stretches: [...plan.stretches].reverse() }).same).toBe(true)
    expect(comparePlans(null, plan).added).toHaveLength(3)
  })
})
