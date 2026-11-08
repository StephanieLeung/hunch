/**
 * Calibration task: "sit up straight" → baseline, then "sit naturally" → drift summary.
 * Wraps createFrontCalibration (calibration.ts) for the engine.
 *
 * `uprightOnly: true` ends right after the baseline (drift: null). Onboarding uses that:
 * work mode measures the drift from real work instead (WorkModeHandle.drift()).
 */

import {
  createFrontCalibration,
  type CapturePhase,
  type CaptureState,
  type CaptureTiming,
  type DriftSummary,
} from '../../calibration'
import { VISION } from '../../config'
import type { Baseline } from '../../slouch'
import { createEmitter, type Listener, type Unsubscribe } from '../emitter'
import type { EngineFrame, FrameTask } from '../types'

export type CalibrationOutcome =
  /**
   * Done. `drift` is the numbers-only summary for the Gemini plan, or null with
   * `uprightOnly` (no natural phase was captured).
   */
  | { status: 'done'; baseline: Baseline; drift: DriftSummary | null }
  /** Too few usable frames in `phase` (ears/shoulders not visible). Ask the user to adjust and retry. */
  | { status: 'failed'; phase: CapturePhase; samples: number }
  | { status: 'cancelled' }

export interface CalibrationHandle {
  /** Phase, time left in it, samples so far. Poll it for a countdown UI. */
  readonly state: CaptureState
  /** Resolves when calibration ends. Never rejects. */
  readonly result: Promise<CalibrationOutcome>
  /** Fires once the upright phase is done: the baseline is ready and the natural phase starts. */
  onBaseline(listener: Listener<Baseline>): Unsubscribe
  cancel(): void
}

export type CalibrationTask = FrameTask & CalibrationHandle

export interface CalibrationOptions {
  timing?: CaptureTiming
  maxFps?: number
  /** Stop after the upright phase: just the baseline, no natural phase (drift: null). */
  uprightOnly?: boolean
}

export function createCalibrationTask({
  timing = VISION.calibration,
  maxFps = VISION.maxFps,
  uprightOnly = false,
}: CalibrationOptions = {}): CalibrationTask {
  const capture = createFrontCalibration(timing)
  const baselines = createEmitter<Baseline>('vision:calibration')
  let finished = false
  let resolve!: (outcome: CalibrationOutcome) => void
  const result = new Promise<CalibrationOutcome>((r) => (resolve = r))

  function finish(outcome: CalibrationOutcome) {
    if (finished) return
    finished = true
    baselines.clear()
    resolve(outcome)
  }

  return {
    maxFps,
    process(frame: EngineFrame) {
      if (finished) return
      // Smoothed, like the slouch detector: the thresholds were tuned on smoothed values.
      // Frames without metrics still count as "no sample" so the clock keeps running.
      for (const ev of capture.update(frame.metrics ? frame.smoothed : null, frame.timestampMs)) {
        if (ev.type === 'baseline') {
          baselines.emit(ev.baseline)
          if (uprightOnly) finish({ status: 'done', baseline: ev.baseline, drift: null })
        } else if (ev.type === 'failed') finish({ status: 'failed', phase: ev.phase, samples: ev.samples })
        else finish({ status: 'done', baseline: ev.baseline, drift: ev.summary })
      }
    },
    cancel: () => finish({ status: 'cancelled' }),
    get finished() {
      return finished
    },
    get state(): CaptureState {
      // An upright-only capture ends where the natural phase would start.
      if (uprightOnly && finished && capture.state.phase === 'natural') return { phase: 'done', remainingMs: 0, samples: 0 }
      return capture.state
    },
    result,
    onBaseline: baselines.on,
  }
}
