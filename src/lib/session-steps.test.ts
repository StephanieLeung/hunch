import { describe, expect, it } from 'vitest'
import { SummaryRequestSchema, type Plan } from '@/server/coach-schemas'
import { PLAN_STRETCH_IDS, STRETCHES } from '@/server/stretch-library'
import { STRETCH_DETECTORS, type Baseline, type StretchResult as RunResult } from '@/vision/engine'
import { computeMetrics } from '@/vision/metrics'
import { makePose } from '@/vision/test-helpers'
import { announcementLines, planToSteps, SESSION_DEMO, stretchBaseline, summarizeSession, type StepOutcome } from './session-steps'

const PLAN: Plan = {
  summary: 'ok',
  stretches: [
    { id: 'neck_tilt', reason: 'r', holdSeconds: 25, sides: 'both' },
    { id: 'chest_opener', reason: 'r', holdSeconds: 20, sides: 'none' },
    { id: 'shoulder_shrug', reason: 'r', holdSeconds: 20, sides: 'none', reps: 10 },
  ],
}

function run(partial: Partial<RunResult> & Pick<RunResult, 'stretchId'>): RunResult {
  return {
    status: 'done',
    side: null,
    heldMs: 0,
    holdMs: 20_000,
    reps: 0,
    targetReps: 10,
    durationMs: 10_000,
    inPositionFraction: 1,
    ...partial,
  }
}

describe('planToSteps', () => {
  it('makes one step per side, in plan order', () => {
    const steps = planToSteps(PLAN, { demo: false })
    expect(steps.map((s) => [s.stretchId, s.side])).toEqual([
      ['neck_tilt', 'left'],
      ['neck_tilt', 'right'],
      ['chest_opener', null],
      ['shoulder_shrug', null],
    ])
    expect(steps[0]).toMatchObject({ kind: 'hold', holdMs: 25_000 })
    expect(steps[3]).toMatchObject({ kind: 'reps', targetReps: 10 })
  })

  it('shrinks holds and reps in demo mode', () => {
    const steps = planToSteps(PLAN, { demo: true })
    expect(steps[0].holdMs).toBe(SESSION_DEMO.holdMs)
    expect(steps[3].targetReps).toBe(SESSION_DEMO.reps)
  })

  it('gives a side to every stretch the detector needs one for (the runner throws without)', () => {
    for (const id of PLAN_STRETCH_IDS) {
      expect(STRETCH_DETECTORS[id].sided, id).toBe(STRETCHES[id].sides !== 'none')
      expect(STRETCH_DETECTORS[id].kind, id).toBe(STRETCHES[id].kind)
    }
  })
})

describe('announcementLines', () => {
  it('says the side first on the first side, just "switch sides" on the second, no side for unsided', () => {
    const steps = planToSteps(PLAN, { demo: false })
    const lines = steps.map((s, i) => announcementLines(s, steps[i - 1], steps[i + 1]))
    expect(lines.slice(0, 3)).toEqual([
      ['side.left_first', 'stretch.neck_tilt'],
      ['session.switch_sides'],
      ['stretch.chest_opener'],
    ])
    // A plan stretch done on one side only: that side, no "first".
    const left = { stretchId: 'side_reach', side: 'left', kind: 'hold', holdMs: 1, targetReps: 0 } as const
    expect(announcementLines(left, undefined, undefined)).toEqual(['side.left', 'stretch.side_reach'])
  })
})

describe('stretchBaseline', () => {
  const full: Baseline = computeMetrics(makePose(), 4 / 3)!

  it('keeps a baseline that has every metric', () => {
    expect(stretchBaseline(full)).toBe(full)
  })

  it('drops one saved before a metric existed, so the stretch captures its own rest', () => {
    const old: Partial<Baseline> = { ...full }
    delete old.headYaw
    expect(stretchBaseline(old as Baseline)).toBeNull()
    expect(stretchBaseline({ ...full, neckRatio: Number.NaN })).toBeNull()
    expect(stretchBaseline(null)).toBeNull()
    expect(stretchBaseline(undefined)).toBeNull()
  })
})

describe('summarizeSession', () => {
  const steps = planToSteps(PLAN, { demo: false })

  it('merges sides, weights the in-position share by time, and counts corrections', () => {
    const outcomes: StepOutcome[] = [
      { result: run({ stretchId: 'neck_tilt', side: 'left', durationMs: 30_000, inPositionFraction: 0.5 }), corrections: 2 },
      { result: run({ stretchId: 'neck_tilt', side: 'right', durationMs: 10_000, inPositionFraction: 1 }), corrections: 1 },
      { result: run({ stretchId: 'chest_opener', durationMs: 20_000, inPositionFraction: 0.75 }), corrections: 0 },
      { result: run({ stretchId: 'shoulder_shrug', reps: 10, durationMs: 15_000, inPositionFraction: 0.4 }), corrections: 3 },
    ]
    const n = summarizeSession(steps, outcomes)
    expect(n.stretches).toEqual([
      { id: 'neck_tilt', completed: true, inPositionFraction: 0.625, corrections: 3 },
      { id: 'chest_opener', completed: true, inPositionFraction: 0.75, corrections: 0 },
      { id: 'shoulder_shrug', completed: true, inPositionFraction: 0.4, corrections: 3, reps: 10 },
    ])
    expect(n.completed).toBe(3)
    // Hold stretches only: (15 + 10 + 15) s in position of 60 s.
    expect(n.inPositionFraction).toBeCloseTo(40 / 60)
  })

  it('marks a stretch incomplete if any side was skipped or never reached', () => {
    const outcomes: StepOutcome[] = [
      { result: run({ stretchId: 'neck_tilt', side: 'left' }), corrections: 0 },
      { result: run({ stretchId: 'neck_tilt', side: 'right', status: 'cancelled' }), corrections: 0 },
    ]
    const n = summarizeSession(steps, outcomes)
    expect(n.stretches.map((s) => s.completed)).toEqual([false, false, false])
    expect(n.stretches[2]).toMatchObject({ inPositionFraction: 0, corrections: 0, reps: 0 })
    expect(n.completed).toBe(0)
  })

  it('always produces a valid /api/coach/summary request, even for an empty session', () => {
    for (const outcomes of [[], steps.map(() => ({ result: null, corrections: 500 }))]) {
      const n = summarizeSession(steps, outcomes)
      expect(SummaryRequestSchema.safeParse({ stretches: n.stretches, durationSeconds: 0 }).success).toBe(true)
    }
  })
})
