/** Shared engine types. */

import type { PostureMetrics } from '../metrics'
import type { PoseFrame } from '../pose'

/** What every engine listener and task sees for each detected frame. */
export interface EngineFrame extends PoseFrame {
  /** This frame's posture metrics; null when the ears or shoulders aren't visible. */
  metrics: PostureMetrics | null
  /** EMA-smoothed metrics. Holds the last value through frames without metrics; null until the first. */
  smoothed: PostureMetrics | null
}

/**
 * A unit of work the engine runs on every frame (calibration, work mode, a stretch).
 * Tasks are pure over frames: no camera, so they're unit-testable with synthetic frames.
 */
export interface FrameTask {
  /** Detection rate this task needs. The engine runs at the highest rate any active task asks for. */
  readonly maxFps: number
  process(frame: EngineFrame): void
  /** Stop early. The task finishes with a cancelled outcome. */
  cancel(): void
  /** Finished tasks are removed by the engine after the frame. */
  readonly finished: boolean
}
