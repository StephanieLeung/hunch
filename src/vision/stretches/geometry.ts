/**
 * Shared geometry for stretch checks. All points are aspect-corrected
 * (see metrics.ts); y grows downward.
 *
 * Image orientation: detection runs on the UNMIRRORED video, so the user's
 * left side appears on the image's right (larger x). MediaPipe's landmark
 * names are already the user's left/right.
 */

import { LM, point, type Point } from '../metrics'
import type { FrameInput, Side } from './types'

export const SIDE_LANDMARKS = {
  left: { ear: LM.leftEar, shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist },
  right: { ear: LM.rightEar, shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist },
} as const

export function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left'
}

/**
 * +1 if moving toward the user's `side` increases image x, else −1.
 * The user's left is the image's right.
 */
export function towardSide(side: Side): 1 | -1 {
  return side === 'left' ? 1 : -1
}

/** Visible landmark `i` in aspect-corrected units, or null. */
export function pt(frame: FrameInput, i: number): Point | null {
  return point(frame.landmarks, i, frame.aspect)
}

/** Baseline shoulder width: a stable unit for distances even while the arms move the shoulders. */
export function unit(frame: FrameInput): number {
  return frame.rest.shoulderWidth > 0 ? frame.rest.shoulderWidth : 1
}

/** Correction ID helper: `<stretchId>.<problem>`. */
export function correction<S extends string, P extends string>(stretchId: S, problem: P): `${S}.${P}` {
  return `${stretchId}.${problem}`
}
