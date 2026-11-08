/**
 * Side-view calibration task (onboarding only): wait until the user has turned
 * sideways, then "sit up straight" → side baseline, then "look at your screen like
 * you normally would" → forward-head summary for the plan.
 *
 * Reuses createCapture (calibration.ts) with side metrics. Frames where the user
 * isn't sideways count as "no sample" (time keeps running), so turning back to the
 * screen mid-capture can't skew the numbers.
 */

import { createCapture, type CapturePhase, type CaptureTiming } from '../../calibration'
import { VISION } from '../../config'
import {
  computeSideMetrics,
  sideBaselineFromSamples,
  summarizeSide,
  type SideBaseline,
  type SideMetrics,
  type SideSummary,
} from '../../side'
import { createEmitter, type Listener, type Unsubscribe } from '../emitter'
import type { EngineFrame, FrameTask } from '../types'

export type SideCalibrationOutcome =
  | { status: 'done'; baseline: SideBaseline; summary: SideSummary }
  /** Too few usable side-on frames in `phase`. Ask the user to turn further and retry. */
  | { status: 'failed'; phase: CapturePhase; samples: number }
  | { status: 'cancelled' }

export interface SideCalibrationState {
  /** 'waiting' = not turned sideways long enough yet; the capture hasn't started. */
  phase: 'waiting' | CapturePhase | 'done' | 'failed'
  /** Time left in the current capture phase; 0 while waiting or once finished. */
  remainingMs: number
  /** Usable samples so far in the current phase. */
  samples: number
  /** This frame's live check, for a "turn sideways" prompt. */
  sideways: boolean
  /** This frame's side metrics (null when the near side isn't visible), for live readouts. */
  current: SideMetrics | null
}

export interface SideCalibrationHandle {
  readonly state: SideCalibrationState
  /** Resolves when the scan ends. Never rejects. */
  readonly result: Promise<SideCalibrationOutcome>
  /** Fires when the sideways check has held and the upright capture starts. */
  onCaptureStart(listener: Listener<void>): Unsubscribe
  /** Fires when the upright phase is done and the natural phase starts. */
  onBaseline(listener: Listener<SideBaseline>): Unsubscribe
  cancel(): void
}

export type SideCalibrationTask = FrameTask & SideCalibrationHandle

export interface SideCalibrationOptions {
  timing?: CaptureTiming
  /** How long the sideways check must hold before capturing. */
  sidewaysHoldMs?: number
  maxFps?: number
}

export function createSideCalibrationTask({
  timing = VISION.side.timing,
  sidewaysHoldMs = VISION.side.sidewaysHoldMs,
  maxFps = VISION.maxFps,
}: SideCalibrationOptions = {}): SideCalibrationTask {
  const capture = createCapture<SideMetrics, SideBaseline, SideSummary>({
    timing,
    toBaseline: (samples) => sideBaselineFromSamples(samples, timing.minSamples),
    summarize: (samples, baseline) => summarizeSide(samples, baseline),
  })
  const starts = createEmitter<void>('vision:side')
  const baselines = createEmitter<SideBaseline>('vision:side')
  let capturing = false
  let sidewaysSince: number | null = null
  let current: SideMetrics | null = null
  let finished = false
  let resolve!: (outcome: SideCalibrationOutcome) => void
  const result = new Promise<SideCalibrationOutcome>((r) => (resolve = r))

  function finish(outcome: SideCalibrationOutcome) {
    if (finished) return
    finished = true
    starts.clear()
    baselines.clear()
    resolve(outcome)
  }

  return {
    maxFps,
    process(frame: EngineFrame) {
      if (finished) return
      current = frame.landmarks ? computeSideMetrics(frame.landmarks, frame.aspect) : null
      const usable = current?.sideways ? current : null

      if (!capturing) {
        sidewaysSince = usable ? (sidewaysSince ?? frame.timestampMs) : null
        if (sidewaysSince === null || frame.timestampMs - sidewaysSince < sidewaysHoldMs) return
        capturing = true
        starts.emit()
      }

      for (const ev of capture.update(usable, frame.timestampMs)) {
        if (ev.type === 'baseline') baselines.emit(ev.baseline)
        else if (ev.type === 'failed') finish({ status: 'failed', phase: ev.phase, samples: ev.samples })
        else finish({ status: 'done', baseline: ev.baseline, summary: ev.summary })
      }
    },
    cancel: () => finish({ status: 'cancelled' }),
    get finished() {
      return finished
    },
    get state(): SideCalibrationState {
      const sideways = current?.sideways ?? false
      if (!capturing) return { phase: 'waiting', remainingMs: 0, samples: 0, sideways, current }
      return { ...capture.state, sideways, current }
    },
    result,
    onCaptureStart: starts.on,
    onBaseline: baselines.on,
  }
}
