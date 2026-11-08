/**
 * Shared geometry for stretch checks. All points are aspect-corrected
 * (see metrics.ts); y grows downward.
 *
 * Image orientation: detection runs on the UNMIRRORED video, so the user's
 * left side appears on the image's right (larger x). MediaPipe's landmark
 * names are already the user's left/right.
 */

import { VISION } from '../config'
import { LM, point, type Point } from '../metrics'
import type { FrameInput, Side } from './types'

export type { Point }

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

/**
 * Landmark `i` in aspect-corrected units, or null. Every stretch reads points through this, so
 * all of them accept a point that's visible, OR slightly outside the camera view (see
 * VISION.stretches.offscreen). A point inside the frame with low visibility (hidden behind the
 * head or the other arm) still returns null.
 */
export function pt(frame: FrameInput, i: number): Point | null {
  const seen = point(frame.landmarks, i, frame.aspect)
  if (seen) return seen
  // Slightly off-frame: MediaPipe's low-visibility estimate is still a usable position.
  const l = frame.landmarks[i]
  const { margin, minVisibility } = VISION.stretches.offscreen
  if (!l || (l.visibility ?? 1) < minVisibility) return null
  const inFrame = l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1
  const nearEdge = l.x >= -margin && l.x <= 1 + margin && l.y >= -margin && l.y <= 1 + margin
  return !inFrame && nearEdge ? { x: l.x * frame.aspect, y: l.y } : null
}

/**
 * MediaPipe's estimate for landmark `i`, kept down to `minVisibility` (default: any). Points that
 * are hidden (an ear behind the turned head) or out of frame (an arm overhead) still get a
 * plausible position, just low visibility. Use only where a rough position is enough.
 */
export function estimate(frame: FrameInput, i: number, minVisibility = 0): Point | null {
  const l = frame.landmarks[i]
  if (!l || (l.visibility ?? 1) < minVisibility) return null
  return { x: l.x * frame.aspect, y: l.y }
}

/** Head centre for "near the head" checks: the nose if visible, else the visible ears' midpoint. */
export function headCenter(frame: FrameInput): Point | null {
  const nose = pt(frame, LM.nose)
  if (nose) return nose
  const ears = [pt(frame, LM.leftEar), pt(frame, LM.rightEar)].filter((p) => p !== null)
  if (!ears.length) return null
  return { x: ears.reduce((s, p) => s + p.x, 0) / ears.length, y: ears.reduce((s, p) => s + p.y, 0) / ears.length }
}

/** Ear level: the visible ears' average y, else the nose's. */
export function earLevel(frame: FrameInput): number | null {
  const ears = [pt(frame, LM.leftEar), pt(frame, LM.rightEar)].filter((p) => p !== null)
  if (ears.length) return ears.reduce((s, p) => s + p.y, 0) / ears.length
  return pt(frame, LM.nose)?.y ?? null
}

/**
 * Are the hands together? Wrists within maxWristGap, or both index fingertips seen and within
 * maxTipGap (fingers meet even when the wrist points sit a hand-width apart). Gaps in `u` units.
 */
export function handsTogether(
  frame: FrameInput,
  lw: Point,
  rw: Point,
  { maxWristGap, maxTipGap }: { maxWristGap: number; maxTipGap: number },
): { together: boolean; wristGap: number; tipGap: number } {
  const u = unit(frame)
  const wristGap = Math.hypot(lw.x - rw.x, lw.y - rw.y) / u
  const lt = pt(frame, LM.leftIndex)
  const rt = pt(frame, LM.rightIndex)
  const tipGap = lt && rt ? Math.hypot(lt.x - rt.x, lt.y - rt.y) / u : NaN
  return { together: wristGap <= maxWristGap || tipGap <= maxTipGap, wristGap, tipGap }
}

/** Baseline shoulder width: a stable unit for distances even while the arms move the shoulders. */
export function unit(frame: FrameInput): number {
  return frame.rest.shoulderWidth > 0 ? frame.rest.shoulderWidth : 1
}

/** Correction ID helper: `<stretchId>.<problem>`. */
export function correction<S extends string, P extends string>(stretchId: S, problem: P): `${S}.${P}` {
  return `${stretchId}.${problem}`
}
