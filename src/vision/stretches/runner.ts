/**
 * Runs one stretch (one side) frame by frame and turns per-frame checks into
 * VisionEvents for the voice/UI. Pure: time is passed in.
 *
 * - Debounce: raw in/out must hold for enterMs / exitMs before in_position /
 *   out_of_position fires (hold stretches only).
 * - Hold timer: advances only while in position; a long frame gap credits at
 *   most maxCreditGapMs, so a stalled loop can't finish a hold.
 * - Corrections: after correctionDelayMs out of position, the most important
 *   failing correction plays, with ≥ correctionCooldownMs between any two lines
 *   and sameCorrectionCooldownMs before repeating one.
 * - Reps: delegated to the stretch's RepCounter (e.g. shoulder rolls track a circle);
 *   its corrections go through the same delay-free cooldowns.
 * - Rest: without a calibrated baseline, the first restSamples frames with
 *   visible metrics become the neutral reference.
 */

import { baselineFromSamples } from '../calibration'
import { VISION } from '../config'
import type { VisionEvent } from '../events'
import { computeMetrics, type Landmark, type PostureMetrics } from '../metrics'
import type { Baseline } from '../slouch'
import type { PoseCheck, Side, StretchDetector } from './types'

export type StretchTimingConfig = typeof VISION.stretches

export interface StretchRunnerOptions {
  stretch: StretchDetector
  /** Required for sided stretches; ignored (null) for symmetric ones. */
  side: Side | null
  /** Hold stretches: how long to hold, ms. */
  holdMs?: number
  /** Rep stretches: reps to finish. */
  targetReps?: number
  /** Calibrated baseline; omit to capture rest at the start. */
  baseline?: Baseline | null
  cfg?: StretchTimingConfig
}

export interface StretchRunnerState {
  /** Rest reference captured; checks have started. */
  ready: boolean
  /** Debounced. */
  inPosition: boolean
  heldMs: number
  holdMs: number
  reps: number
  targetReps: number
  done: boolean
  /** This frame's failing corrections (raw, before delay/cooldown). */
  failing: string[]
  /** Rep stretches: this frame's level. */
  level: number | null
  /** This frame's raw measurements, for tuning on /debug. */
  measures: Record<string, number> | null
}

export interface StretchRunner {
  /** `landmarks` null = no person this frame. */
  update(landmarks: readonly Landmark[] | null, aspect: number, nowMs: number): VisionEvent[]
  readonly state: StretchRunnerState
}

const NO_CHECK: PoseCheck = { inPosition: false, corrections: [] }

export function createStretchRunner({
  stretch,
  side,
  holdMs = 20_000,
  targetReps = 10,
  baseline = null,
  cfg = VISION.stretches,
}: StretchRunnerOptions): StretchRunner {
  const stretchSide = stretch.sided ? side : null
  if (stretch.sided && !stretchSide) throw new Error(`${stretch.id} needs a side`)

  let rest: Baseline | null = baseline
  const restSamples: PostureMetrics[] = []
  let lastNow: number | null = null

  let inPos = false
  let pendingSince: number | null = null
  let outSince: number | null = null
  let held = 0
  let reps = 0
  const repCounter = stretch.kind === 'reps' ? (stretch.createRepCounter?.() ?? null) : null
  let done = false
  let failing: string[] = []
  let level: number | null = null
  let measures: Record<string, number> | null = null

  let lastCorrectionAt = -Infinity
  const lastById = new Map<string, number>()

  function correct(ids: readonly string[], now: number, events: VisionEvent[]) {
    if (now - lastCorrectionAt < cfg.correctionCooldownMs) return
    const id = ids.find((c) => now - (lastById.get(c) ?? -Infinity) >= cfg.sameCorrectionCooldownMs)
    if (!id) return
    lastCorrectionAt = now
    lastById.set(id, now)
    events.push({ type: 'correction', stretchId: stretch.id, correctionId: id })
  }

  return {
    update(landmarks, aspect, now) {
      const events: VisionEvent[] = []
      const dt = lastNow === null ? 0 : Math.max(0, Math.min(now - lastNow, cfg.maxCreditGapMs))
      lastNow = now
      if (done) return events

      const metrics = landmarks ? computeMetrics(landmarks, aspect) : null
      if (!rest) {
        if (metrics) restSamples.push(metrics)
        rest = baselineFromSamples(restSamples, cfg.restSamples)
        return events
      }
      outSince ??= now

      const check = landmarks ? stretch.check({ landmarks, aspect, metrics, rest }, stretchSide) : NO_CHECK
      failing = check.corrections
      level = check.level ?? null
      measures = check.debug ?? null

      if (stretch.kind === 'hold') {
        if (check.inPosition === inPos) {
          pendingSince = null
        } else {
          pendingSince ??= now
          if (now - pendingSince >= (check.inPosition ? cfg.enterMs : cfg.exitMs)) {
            inPos = check.inPosition
            pendingSince = null
            if (!inPos) outSince = now
            events.push({
              type: inPos ? 'in_position' : 'out_of_position',
              stretchId: stretch.id,
              ...(stretchSide ? { side: stretchSide } : {}),
            })
          }
        }

        if (inPos) {
          held = Math.min(holdMs, held + dt)
          if (held >= holdMs) done = true
        } else if (now - outSince >= cfg.correctionDelayMs) {
          correct(check.corrections, now, events)
        }
      } else if (repCounter) {
        inPos = check.inPosition
        const r = repCounter.update(check, now)
        if (r.debug) measures = { ...measures, ...r.debug }
        if (r.correction) correct([r.correction], now, events)
        if (r.rep) {
          reps++
          events.push({ type: 'rep', stretchId: stretch.id, count: reps })
          if (reps >= targetReps) done = true
        }
      }
      return events
    },
    get state() {
      return {
        ready: rest !== null,
        inPosition: inPos,
        heldMs: held,
        holdMs,
        reps,
        targetReps,
        done,
        failing,
        level,
        measures,
      }
    },
  }
}
