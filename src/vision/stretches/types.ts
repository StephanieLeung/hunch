/**
 * Stretch detection types. Each stretch is a pure `check()` over one frame;
 * the runner (runner.ts) adds time: debounce, hold timer, corrections, reps.
 */

import type { Landmark, PostureMetrics } from '../metrics'
import type { Baseline } from '../slouch'

/**
 * The library stretches: exactly STRETCH_IDS in src/server/stretch-library.ts (a test there
 * keeps them equal). These are the ones a plan can contain.
 */
export const VISION_STRETCH_IDS = [
  'neck_tilt',
  'side_reach',
  'chest_opener',
  'cross_body',
  'shoulder_shrug',
  'neck_rotation',
  'wrist_prayer',
  'upper_back_round',
  'triceps_overhead',
] as const

/**
 * Experimental stretches: detected and tunable on /debug, but not in the stretch library yet,
 * so no plan includes them. To add a new stretch, put its ID here first; to promote it, add its
 * library entry (name, instruction, hold, sides, areas) and a Cat pose on the app side, then move
 * the ID into VISION_STRETCH_IDS. Empty for now: the last four were promoted.
 */
export const EXPERIMENTAL_STRETCH_IDS = [] as const

export type LibraryStretchId = (typeof VISION_STRETCH_IDS)[number]
export type ExperimentalStretchId = (typeof EXPERIMENTAL_STRETCH_IDS)[number]
/** Any stretch the vision side can detect (library + experimental). */
export type VisionStretchId = LibraryStretchId | ExperimentalStretchId

/** The USER's left/right (CLAUDE.md A↔B conventions), not the image's. */
export type Side = 'left' | 'right'

export interface FrameInput {
  landmarks: readonly Landmark[]
  /** video width / height */
  aspect: number
  /** This frame's posture metrics; null when the ears or shoulders aren't visible (common mid-stretch). */
  metrics: PostureMetrics | null
  /** Neutral reference: the calibrated baseline, or what the runner captured at the start. */
  rest: Baseline
}

export interface PoseCheck {
  inPosition: boolean
  /** Failing correction IDs (`<stretchId>.<problem>`), most important first. Empty when in position or unknown. */
  corrections: string[]
  /** reps stretches only: how far into the movement (e.g. shrug height). */
  level?: number
  /** reps stretches only: a second movement axis (e.g. shoulders back/forward). */
  axis2?: number
  /** Raw measurements for tuning on /debug. */
  debug?: Record<string, number>
}

/** Stateful rep counting for one stretch run (reps stretches only). Time is passed in. */
export interface RepCounter {
  update(check: PoseCheck, nowMs: number): { rep: boolean; correction?: string; debug?: Record<string, number> }
}

export interface StretchDetector {
  id: VisionStretchId
  kind: 'hold' | 'reps'
  /** true = done per side (`left` / `right`); false = symmetric, side is null. */
  sided: boolean
  /** Every correction ID this stretch can emit. Each needs a line in src/voice/voice-lines.json. */
  correctionIds: readonly string[]
  /** reps stretches only: a fresh counter per run */
  createRepCounter?: () => RepCounter
  check(frame: FrameInput, side: Side | null): PoseCheck
}
