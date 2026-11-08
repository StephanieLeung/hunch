/**
 * Work-mode task: slouch detection against a calibrated baseline, emitting
 * slouch_start (= play a nudge) / slouch_end. Runs at VISION.workModeMaxFps by
 * default, which is plenty for a 30 s sustain rule and saves battery.
 *
 * It also builds a drift summary of how the user really sits while working (every
 * readable frame, smoothed, against the baseline): the numbers that personalize the
 * plan. Pass `drift` to keep adding to one accumulator across pause/resume.
 */

import { createDriftAccumulator, type DriftAccumulator, type DriftSummary } from '../../calibration'
import { VISION, type SlouchConfig } from '../../config'
import type { VisionEvent } from '../../events'
import { createSlouchDetector, type Baseline, type SlouchState } from '../../slouch'
import type { EngineFrame, FrameTask } from '../types'

export interface WorkModeState extends SlouchState {
  /** slouch_start events so far (nudges played). */
  nudges: number
  /** Time with a person in frame and metrics readable. */
  trackedMs: number
  /** Of trackedMs, time spent in a sustained slouch (between slouch_start and slouch_end). */
  slouchedMs: number
}

export interface WorkModeHandle {
  readonly state: WorkModeState
  readonly baseline: Baseline
  /** How the user has sat while working so far, vs the baseline (numbers only). */
  drift(): DriftSummary
  /** Ends work mode. Emits slouch_end first if a slouch was in progress, so the UI never sticks. */
  stop(): void
}

export type WorkModeTask = FrameTask & WorkModeHandle

export interface WorkModeOptions {
  maxFps?: number
  slouch?: SlouchConfig
  /**
   * Accumulator to add this run's frames to, so a paused and resumed work session keeps
   * one summary. Must be for the same baseline. Defaults to a fresh one.
   */
  drift?: DriftAccumulator
}

export function createWorkModeTask(
  baseline: Baseline,
  emit: (event: VisionEvent) => void,
  { maxFps = VISION.workModeMaxFps, slouch = VISION.slouch, drift = createDriftAccumulator(baseline, slouch) }: WorkModeOptions = {},
): WorkModeTask {
  const detector = createSlouchDetector(baseline, slouch)
  let finished = false
  let nudges = 0
  let trackedMs = 0
  let slouchedMs = 0
  let lastMs: number | null = null

  function stop() {
    if (finished) return
    finished = true
    if (detector.state.slouching) emit({ type: 'slouch_end' })
  }

  return {
    maxFps,
    baseline,
    process(frame: EngineFrame) {
      if (finished) return
      // Only judge frames where the person is actually readable.
      if (!frame.metrics || !frame.smoothed) {
        lastMs = null
        return
      }
      // Cap one frame's credit so a stalled loop doesn't count as minutes tracked. The cap is the
      // slouch detector's "still continuous" gap: work mode runs at ~7 fps or less, so the
      // stretches' 250 ms hold cap would undercount normal frames.
      const dt = lastMs === null ? 0 : Math.min(frame.timestampMs - lastMs, slouch.maxGapMs)
      lastMs = frame.timestampMs
      trackedMs += dt
      if (detector.state.slouching) slouchedMs += dt
      drift.add(frame.smoothed)
      for (const ev of detector.update(frame.smoothed, frame.timestampMs)) {
        if (ev.type === 'slouch_start') nudges++
        emit(ev)
      }
    },
    drift: () => drift.summary(),
    cancel: stop,
    stop,
    get finished() {
      return finished
    },
    get state() {
      return { ...detector.state, nudges, trackedMs, slouchedMs }
    },
  }
}
