/**
 * Landmarks → posture metrics. Pure functions, no camera, no MediaPipe import,
 * so they can be unit-tested against recorded landmark JSON.
 *
 * Coordinates: MediaPipe gives x normalized by frame WIDTH and y by frame
 * HEIGHT. To measure distances and angles we rescale x by `aspect`
 * (width / height) so both axes share one unit (frame heights).
 * y grows downward.
 */

import { VISION } from './config'

/** Structurally compatible with MediaPipe's NormalizedLandmark. */
export interface Landmark {
  x: number
  y: number
  z?: number
  visibility?: number
}

export interface Point {
  x: number
  y: number
}

export const LM = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  /** Index fingertips (part of the pose model, no hand model needed): which way the hands point. */
  leftIndex: 19,
  rightIndex: 20,
} as const

export interface PostureMetrics {
  /** (shoulder-mid y − ear-mid y) ÷ shoulder width. Drops when the head goes forward/down. */
  neckRatio: number
  /** ear-to-ear distance ÷ shoulder width. Rises as the head approaches the screen. */
  headSizeRatio: number
  /**
   * Shoulder line angle from horizontal, degrees. + = the image-right shoulder is lower, which
   * is the user's LEFT on the unmirrored video (see events.ts for the side convention).
   */
  shoulderTilt: number
  /** Ear line angle from horizontal, degrees. + = the image-right ear (the user's left) is lower. */
  headTilt: number
  /**
   * Shoulder midpoint height in the frame (frame heights, grows downward). Rises when the
   * user sinks into the chair. Compared to baseline relative to baseline shoulder width.
   */
  shoulderY: number
  /**
   * Ear midpoint height in the frame (frame heights, grows downward). With shoulderY it
   * separates a shrug (shoulders rise, ears stay) from head-forward (ears drop, shoulders stay).
   */
  earY: number
  /**
   * Nose x (aspect-corrected; ear midpoint if the nose isn't visible). Not a slouch signal:
   * stretches use the change vs baseline to see a sideways lean.
   */
  noseX: number
  /**
   * Head turn (yaw) in degrees, from where the nose sits between the ears: 0 = facing the camera,
   * + = turned toward the user's LEFT. 0 when the nose isn't visible. See headYawDeg.
   */
  headYaw: number
  /**
   * Shoulder width in frame heights. Shrinks when the user reclines away from the camera.
   * The ratios above are divided by it, which is exactly why they can't see reclining.
   */
  shoulderWidth: number
}

/** Every PostureMetrics field, in display order. */
export const METRIC_KEYS = [
  'neckRatio',
  'headSizeRatio',
  'shoulderTilt',
  'headTilt',
  'shoulderY',
  'earY',
  'noseX',
  'headYaw',
  'shoulderWidth',
] as const satisfies readonly (keyof PostureMetrics)[]

export function isMetricKey(k: string): k is keyof PostureMetrics {
  return (METRIC_KEYS as readonly string[]).includes(k)
}

/** Builds a PostureMetrics by computing every field, so adding a metric needs no edits elsewhere. */
export function mapMetrics(fn: (key: keyof PostureMetrics) => number): PostureMetrics {
  const out = {} as PostureMetrics
  for (const k of METRIC_KEYS) out[k] = fn(k)
  return out
}

export function isVisible(
  lm: Landmark | undefined,
  minVisibility: number = VISION.minVisibility,
): lm is Landmark {
  return !!lm && (lm.visibility === undefined || lm.visibility >= minVisibility)
}

/** Landmark `i` in aspect-corrected units, or null if missing / low visibility. */
export function point(landmarks: readonly Landmark[], i: number, aspect = 1): Point | null {
  const lm = landmarks[i]
  if (!isVisible(lm)) return null
  return { x: lm.x * aspect, y: lm.y }
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * Angle of the line between two points from horizontal, in degrees, measured
 * from the image-left point to the image-right point, so the order of a and b
 * doesn't matter. Positive = the image-right point is lower.
 */
export function lineAngleDeg(a: Point, b: Point): number {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a]
  return (Math.atan2(r.y - l.y, r.x - l.x) * 180) / Math.PI
}

/** Returns null when the shoulders or ears aren't reliably visible. */
export function computeMetrics(landmarks: readonly Landmark[], aspect = 1): PostureMetrics | null {
  const ls = point(landmarks, LM.leftShoulder, aspect)
  const rs = point(landmarks, LM.rightShoulder, aspect)
  const le = point(landmarks, LM.leftEar, aspect)
  const re = point(landmarks, LM.rightEar, aspect)
  if (!ls || !rs || !le || !re) return null

  const shoulderWidth = dist(ls, rs)
  if (shoulderWidth < 1e-4) return null

  const shoulderMid = midpoint(ls, rs)
  const earMid = midpoint(le, re)

  return {
    neckRatio: (shoulderMid.y - earMid.y) / shoulderWidth,
    headSizeRatio: dist(le, re) / shoulderWidth,
    shoulderTilt: lineAngleDeg(ls, rs),
    headTilt: lineAngleDeg(le, re),
    shoulderY: shoulderMid.y,
    earY: earMid.y,
    noseX: point(landmarks, LM.nose, aspect)?.x ?? earMid.x,
    headYaw: headYawDeg(le, re, point(landmarks, LM.nose, aspect)),
    shoulderWidth,
  }
}

/**
 * Head yaw in degrees (+ = turned toward the user's LEFT), from aspect-corrected points.
 * The user's left ear is on the image's right. Turning the head by θ toward the user's left
 * moves the nose toward the left ear: with dl = leftEar.x − nose.x and dr = nose.x − rightEar.x,
 * (dr − dl) / (dr + dl) = tan θ. Independent of head size and position in the frame.
 */
export function headYawDeg(leftEar: Point, rightEar: Point, nose: Point | null): number {
  if (!nose) return 0
  const dl = leftEar.x - nose.x
  const dr = nose.x - rightEar.x
  if (dl + dr <= 1e-6) return 0
  return (Math.atan2(dr - dl, dr + dl) * 180) / Math.PI
}
