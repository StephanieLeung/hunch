/**
 * A guided stretch session's steps, and the numbers it ends with. Pure.
 *
 * - planToSteps: the plan → one step per stretch side ("both" = left, then right).
 * - summarizeSession: each step's result → what /api/coach/summary and the
 *   sessions collection take (one entry per plan stretch, sides merged).
 * - stretchBaseline: the saved scan baseline, if it's usable for stretches.
 */

import { DEMO_MODE } from '@/config'
import type { Plan, StretchResult as SummaryStretch } from '@/server/coach-schemas'
import { STRETCHES, type StretchId } from '@/server/stretch-library'
import type { Baseline, Side, StretchResult as RunResult } from '@/vision/engine'
import { METRIC_KEYS } from '@/vision/metrics'

/** `?demo=1` shrinks holds and reps so a whole session fits in the demo. */
export const SESSION_DEMO = { holdMs: 8_000, reps: 3 } as const

/** The /api/coach/summary caps (StretchResultSchema). */
const MAX_COUNT = 100

export interface SessionStep {
  stretchId: StretchId
  /** The user's side; null for symmetric stretches. */
  side: Side | null
  kind: 'hold' | 'reps'
  holdMs: number
  targetReps: number
}

export function planToSteps(plan: Plan, { demo = DEMO_MODE }: { demo?: boolean } = {}): SessionStep[] {
  return plan.stretches.flatMap((s) => {
    const def = STRETCHES[s.id]
    const holdMs = s.holdSeconds * 1000
    const reps = s.reps ?? def.reps ?? 0
    const sides: (Side | null)[] = s.sides === 'both' ? ['left', 'right'] : s.sides === 'none' ? [null] : [s.sides]
    return sides.map((side) => ({
      stretchId: s.id,
      side,
      kind: def.kind,
      holdMs: demo ? Math.min(holdMs, SESSION_DEMO.holdMs) : holdMs,
      targetReps: demo ? Math.min(reps, SESSION_DEMO.reps) : reps,
    }))
  })
}

/**
 * The static voice clips that introduce a step, in order (all pre-generated ElevenLabs lines,
 * so the coach is one voice). The second side of the same stretch is just "switch sides".
 */
export function announcementLines(step: SessionStep, prev: SessionStep | undefined, next: SessionStep | undefined): string[] {
  if (prev?.stretchId === step.stretchId) return ['session.switch_sides']
  const side = step.side ? [`side.${step.side}${next?.stretchId === step.stretchId ? '_first' : ''}`] : []
  return [...side, `stretch.${step.stretchId}`]
}

/**
 * The saved scan baseline, if it has every metric this build measures; otherwise null. The session
 * measures from the rest reference its settle step captures; this is only the fallback when that
 * step couldn't see the user, and with null each stretch captures its own from its first frames.
 * A scan saved before a metric existed lacks it: neck rotation compares against headYaw, and
 * against a missing value it would never count as in position.
 */
export function stretchBaseline(saved: Baseline | null | undefined): Baseline | null {
  if (!saved) return null
  return METRIC_KEYS.every((k) => Number.isFinite(saved[k])) ? saved : null
}

/** What happened in one step. `result` is null for a step the session never reached. */
export interface StepOutcome {
  result: RunResult | null
  /** Correction lines played during the step. */
  corrections: number
}

export interface SessionNumbers {
  /** One per plan stretch, in plan order. */
  stretches: SummaryStretch[]
  completed: number
  /** Share of hold time spent in position across hold stretches, weighted by time (0–1). */
  inPositionFraction: number
}

/** Time-weighted share in position across results; 0 when nothing was timed. */
function weightedFraction(results: RunResult[]): number {
  const total = results.reduce((sum, r) => sum + r.durationMs, 0)
  if (total <= 0) return 0
  const inPos = results.reduce((sum, r) => sum + r.inPositionFraction * r.durationMs, 0)
  return Math.min(1, inPos / total)
}

export function summarizeSession(steps: readonly SessionStep[], outcomes: readonly (StepOutcome | undefined)[]): SessionNumbers {
  const ids = [...new Set(steps.map((s) => s.stretchId))]
  const holdResults: RunResult[] = []

  const stretches = ids.map((id): SummaryStretch => {
    const idx = steps.flatMap((s, i) => (s.stretchId === id ? [i] : []))
    const results = idx.map((i) => outcomes[i]?.result ?? null)
    const ran = results.filter((r): r is RunResult => r !== null)
    const kind = steps[idx[0]].kind
    if (kind === 'hold') holdResults.push(...ran)
    const corrections = idx.reduce((sum, i) => sum + (outcomes[i]?.corrections ?? 0), 0)
    return {
      id,
      completed: results.every((r) => r?.status === 'done'),
      inPositionFraction: weightedFraction(ran),
      corrections: Math.min(MAX_COUNT, corrections),
      ...(kind === 'reps' ? { reps: Math.min(MAX_COUNT, Math.max(0, ...ran.map((r) => r.reps))) } : {}),
    }
  })

  return {
    stretches,
    completed: stretches.filter((s) => s.completed).length,
    inPositionFraction: weightedFraction(holdResults),
  }
}
