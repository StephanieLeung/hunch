/**
 * Stretch task: runs one stretch (one side) with createStretchRunner and emits
 * in_position / out_of_position / correction / rep events. Resolves with the
 * numbers the sessions collection needs.
 */

import { VISION } from '../../config'
import type { VisionEvent } from '../../events'
import type { Baseline } from '../../slouch'
import {
  createStretchRunner,
  STRETCH_DETECTORS,
  type Side,
  type StretchRunnerState,
  type VisionStretchId,
} from '../../stretches'
import type { EngineFrame, FrameTask } from '../types'

export interface StretchOptions {
  stretchId: VisionStretchId
  /** Required for sided stretches (`sided: true` in the detector); ignored for symmetric ones. */
  side?: Side | null
  /** Hold stretches: ms to hold. Default 20 s. */
  holdMs?: number
  /** Rep stretches: reps to finish. Default 10. */
  targetReps?: number
  /** Calibrated baseline. Without one, the first frames become the neutral reference. */
  baseline?: Baseline | null
  maxFps?: number
}

export interface StretchResult {
  status: 'done' | 'cancelled'
  stretchId: VisionStretchId
  side: Side | null
  heldMs: number
  holdMs: number
  reps: number
  targetReps: number
  /** From the first checked frame to the end. */
  durationMs: number
  /** Share of durationMs spent in position (hold stretches; for the sessions collection). */
  inPositionFraction: number
}

export interface StretchHandle {
  readonly stretchId: VisionStretchId
  readonly side: Side | null
  /** Live state: in position, hold progress, reps, failing corrections, raw measurements. */
  readonly state: StretchRunnerState
  /** Resolves when the hold/reps finish or the stretch is cancelled. Never rejects. */
  readonly result: Promise<StretchResult>
  cancel(): void
}

export type StretchTask = FrameTask & StretchHandle

export function createStretchTask(
  { stretchId, side = null, holdMs, targetReps, baseline = null, maxFps = VISION.maxFps }: StretchOptions,
  emit: (event: VisionEvent) => void,
): StretchTask {
  const stretch = STRETCH_DETECTORS[stretchId]
  const stretchSide = stretch.sided ? side : null
  const runner = createStretchRunner({ stretch, side: stretchSide, holdMs, targetReps, baseline })
  let finished = false
  let startedAt: number | null = null
  let lastMs: number | null = null
  let inPositionMs = 0
  let resolve!: (r: StretchResult) => void
  const result = new Promise<StretchResult>((r) => (resolve = r))

  function finish(status: StretchResult['status']) {
    if (finished) return
    finished = true
    const s = runner.state
    const durationMs = startedAt === null || lastMs === null ? 0 : lastMs - startedAt
    resolve({
      status,
      stretchId,
      side: stretchSide,
      heldMs: s.heldMs,
      holdMs: s.holdMs,
      reps: s.reps,
      targetReps: s.targetReps,
      durationMs,
      inPositionFraction: durationMs > 0 ? Math.min(1, inPositionMs / durationMs) : 0,
    })
  }

  return {
    maxFps,
    stretchId,
    side: stretchSide,
    process(frame: EngineFrame) {
      if (finished) return
      const events = runner.update(frame.landmarks, frame.aspect, frame.timestampMs)
      const s = runner.state
      if (s.ready) {
        startedAt ??= frame.timestampMs
        if (lastMs !== null && s.inPosition) {
          inPositionMs += Math.min(frame.timestampMs - lastMs, VISION.stretches.maxCreditGapMs)
        }
        lastMs = frame.timestampMs
      }
      for (const ev of events) emit(ev)
      if (s.done) finish('done')
    },
    cancel: () => finish('cancelled'),
    get finished() {
      return finished
    },
    get state() {
      return runner.state
    },
    result,
  }
}
