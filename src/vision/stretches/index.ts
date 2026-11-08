/** The stretch library's detectors, keyed by stretch ID. */

import { chestOpener } from './chest-opener'
import { crossBody } from './cross-body'
import { neckTilt } from './neck-tilt'
import { shoulderShrug } from './shoulder-shrug'
import { sideReach } from './side-reach'
import { VISION_STRETCH_IDS, type StretchDetector, type VisionStretchId } from './types'

export const STRETCH_DETECTORS: Record<VisionStretchId, StretchDetector> = {
  neck_tilt: neckTilt,
  side_reach: sideReach,
  chest_opener: chestOpener,
  cross_body: crossBody,
  shoulder_shrug: shoulderShrug,
}

/**
 * Stretches turned off for now (detection not reliable enough). Their code and tests stay,
 * so re-enabling is deleting the ID here. The plan must not include them: Gemini's enum and
 * the fallback plan should use ENABLED_STRETCH_IDS.
 */
export const DISABLED_STRETCH_IDS: readonly VisionStretchId[] = ['cross_body']

export const ENABLED_STRETCH_IDS: readonly VisionStretchId[] = VISION_STRETCH_IDS.filter(
  (id) => !DISABLED_STRETCH_IDS.includes(id),
)

/** Every correction ID any stretch can emit; each needs a voice line. */
export const ALL_CORRECTION_IDS: readonly string[] = Object.values(STRETCH_DETECTORS).flatMap((s) => s.correctionIds)

export { createStretchRunner } from './runner'
export type { StretchRunner, StretchRunnerOptions, StretchRunnerState } from './runner'
export * from './types'
