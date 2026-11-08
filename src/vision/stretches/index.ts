/** Every stretch detector (library + experimental), keyed by stretch ID. */

import { chestOpener } from './chest-opener'
import { crossBody } from './cross-body'
import { neckRotation } from './neck-rotation'
import { neckTilt } from './neck-tilt'
import { shoulderShrug } from './shoulder-shrug'
import { sideReach } from './side-reach'
import { tricepsOverhead } from './triceps-overhead'
import { upperBackRound } from './upper-back-round'
import { wristPrayer } from './wrist-prayer'
import {
  EXPERIMENTAL_STRETCH_IDS,
  VISION_STRETCH_IDS,
  type LibraryStretchId,
  type StretchDetector,
  type VisionStretchId,
} from './types'

export const STRETCH_DETECTORS: Record<VisionStretchId, StretchDetector> = {
  neck_tilt: neckTilt,
  side_reach: sideReach,
  chest_opener: chestOpener,
  cross_body: crossBody,
  shoulder_shrug: shoulderShrug,
  neck_rotation: neckRotation,
  wrist_prayer: wristPrayer,
  upper_back_round: upperBackRound,
  triceps_overhead: tricepsOverhead,
}

/**
 * Stretches turned off for now (detection not reliable enough). Their code and tests stay,
 * so re-enabling is deleting the ID here (and in the server's copy). The plan must not include
 * them: Gemini's enum and the fallback plan use the server's PLAN_STRETCH_IDS, which a test keeps
 * equal to ENABLED_STRETCH_IDS.
 */
export const DISABLED_STRETCH_IDS: readonly LibraryStretchId[] = ['cross_body']

/** Library stretches a plan can contain (equals PLAN_STRETCH_IDS on the server; a test checks). */
export const ENABLED_STRETCH_IDS: readonly LibraryStretchId[] = VISION_STRETCH_IDS.filter(
  (id) => !DISABLED_STRETCH_IDS.includes(id),
)

/** Everything worth trying on /debug: the enabled library stretches, then the experimental ones. */
export const TESTABLE_STRETCH_IDS: readonly VisionStretchId[] = [...ENABLED_STRETCH_IDS, ...EXPERIMENTAL_STRETCH_IDS]

/** Every correction ID any stretch can emit; each needs a voice line. */
export const ALL_CORRECTION_IDS: readonly string[] = Object.values(STRETCH_DETECTORS).flatMap((s) => s.correctionIds)

export { createStretchRunner } from './runner'
export type { StretchRunner, StretchRunnerOptions, StretchRunnerState } from './runner'
export * from './types'
