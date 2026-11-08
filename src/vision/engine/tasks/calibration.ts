/**
 * Calibration task: "sit up straight" → baseline, then "sit naturally" → drift summary.
 * Wraps createFrontCalibration (calibration.ts) for the engine.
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
  /** Both phases done. `drift` is the numbers-only summary for the Gemini plan. */
  | { status: 'done'; baseline: Baseline; drift: DriftSummary }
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
}

export function createCalibrationTask({
  timing = VISION.calibration,
  maxFps = VISION.maxFps,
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
        if (ev.type === 'baseline') baselines.emit(ev.baseline)
        else if (ev.type === 'failed') finish({ status: 'failed', phase: ev.phase, samples: ev.samples })
        else finish({ status: 'done', baseline: ev.baseline, drift: ev.summary })
      }
    },
    cancel: () => finish({ status: 'cancelled' }),
    get finished() {
      return finished
    },
    get state() {
      return capture.state
    },
    result,
    onBaseline: baselines.on,
  }
}
