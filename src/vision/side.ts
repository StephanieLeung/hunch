/**
 * Side-view scan (onboarding only): forward head posture, measured from the side.
 * Pure functions over a landmark array, like metrics.ts.
 *
 * - Near side: the side (ear 7 + shoulder 11, or ear 8 + shoulder 12) the camera sees best.
 * - Facing: +1 if the user faces the image's right (nose to the right of the ear), −1 if left,
 *   so "forward" has the right sign whichever way they turned.
 * - CVA (craniovertebral angle): the angle above horizontal of near shoulder → near ear,
 *   measured on the face side. Ear straight above the shoulder = 90°; head forward = smaller.
 * - Head pitch: the angle of near ear → nose below horizontal. Looking down = larger.
 *
 * Rule 4: judge the CHANGE from upright to natural (camera pitch shifts both equally).
 * Show the absolute CVA only as a rough number, never a diagnosis.
 */

import { VISION } from './config'
import { median } from './calibration'
import { isVisible, LM, type Landmark, type Point } from './metrics'

export type Facing = 1 | -1

export interface SideView {
  /** Which of the user's sides faces the camera (MediaPipe's left/right = the user's). */
  nearSide: 'left' | 'right'
  /** +1 = the user faces the image's right, −1 = its left. */
  facing: Facing
  /**
   * Shoulders' horizontal spread ÷ near ear-to-shoulder height. Side-on the shoulders overlap
   * (small); facing the camera they sit side by side (large).
   */
  spread: number
  /** Turned far enough to measure: near side visible and spread ≤ maxShoulderSpread. */
  sideways: boolean
}

export interface SideMetrics extends SideView {
  /** Degrees. Ear straight above the shoulder = 90; smaller = head further forward. */
  cva: number
  /** Degrees below horizontal of ear → nose. Larger = looking further down. */
  headPitch: number
}

const SIDES = {
  left: { ear: LM.leftEar, shoulder: LM.leftShoulder },
  right: { ear: LM.rightEar, shoulder: LM.rightShoulder },
} as const

const DEG = 180 / Math.PI

function at(landmarks: readonly Landmark[], i: number, aspect: number): Point | null {
  const l = landmarks[i]
  return l ? { x: l.x * aspect, y: l.y } : null
}

/** Which side faces the camera and whether the user is turned far enough. null = no usable side. */
export function detectSideView(
  landmarks: readonly Landmark[],
  aspect = 1,
  cfg: typeof VISION.side = VISION.side,
): SideView | null {
  const score = (s: keyof typeof SIDES) =>
    (landmarks[SIDES[s].ear]?.visibility ?? 0) + (landmarks[SIDES[s].shoulder]?.visibility ?? 0)
  const nearSide = score('left') >= score('right') ? 'left' : 'right'
  const near = SIDES[nearSide]
  const earLm = landmarks[near.ear]
  const shoulderLm = landmarks[near.shoulder]
  if (!isVisible(earLm, cfg.minVisibility) || !isVisible(shoulderLm, cfg.minVisibility)) return null

  const ear = at(landmarks, near.ear, aspect)!
  const shoulder = at(landmarks, near.shoulder, aspect)!
  const height = shoulder.y - ear.y
  if (height <= 1e-4) return null

  // Facing: the nose sits in front of the ear. Fall back to the near eye if the nose is hidden.
  const front = at(landmarks, LM.nose, aspect) ?? at(landmarks, nearSide === 'left' ? LM.leftEye : LM.rightEye, aspect)
  if (!front) return null
  const facing: Facing = front.x >= ear.x ? 1 : -1

  // Far-side shoulder: MediaPipe still estimates it when hidden; its position is what matters here.
  const ls = at(landmarks, LM.leftShoulder, aspect)
  const rs = at(landmarks, LM.rightShoulder, aspect)
  const spread = ls && rs ? Math.abs(ls.x - rs.x) / height : Infinity

  return { nearSide, facing, spread, sideways: spread <= cfg.maxShoulderSpread }
}

/** Side metrics for one frame, or null when the near side isn't usable. */
export function computeSideMetrics(
  landmarks: readonly Landmark[],
  aspect = 1,
  cfg: typeof VISION.side = VISION.side,
): SideMetrics | null {
  const view = detectSideView(landmarks, aspect, cfg)
  if (!view) return null
  const near = SIDES[view.nearSide]
  const ear = at(landmarks, near.ear, aspect)!
  const shoulder = at(landmarks, near.shoulder, aspect)!
  const nose = at(landmarks, LM.nose, aspect)

  // "Forward" = toward the face: multiply x differences by `facing`. y grows downward.
  const cva = Math.atan2(shoulder.y - ear.y, (ear.x - shoulder.x) * view.facing) * DEG
  const headPitch = nose ? Math.atan2(nose.y - ear.y, (nose.x - ear.x) * view.facing) * DEG : NaN

  return { ...view, cva, headPitch }
}

/** Upright side reference: per-angle medians. */
export interface SideBaseline {
  cva: number
  headPitch: number
}

/** Numbers only, for the Gemini plan ("your head sits 12° further forward when you relax"). */
export interface SideSummary {
  samples: number
  uprightCva: number
  naturalCva: number
  /** uprightCva − naturalCva (median). Positive = the head sits further forward when relaxed. */
  cvaDrop: number
  /** naturalHeadPitch − uprightHeadPitch. Positive = looking further down when relaxed. */
  headPitchChange: number
  /** Share of natural frames with CVA at least forwardHeadDeg below upright. */
  forwardHeadFraction: number
}

export function sideBaselineFromSamples(
  samples: readonly SideMetrics[],
  minSamples: number = VISION.side.timing.minSamples,
): SideBaseline | null {
  if (samples.length < minSamples) return null
  const pitches = samples.map((s) => s.headPitch).filter(Number.isFinite)
  return { cva: median(samples.map((s) => s.cva)), headPitch: pitches.length ? median(pitches) : NaN }
}

export function summarizeSide(
  samples: readonly SideMetrics[],
  baseline: SideBaseline,
  forwardHeadDeg: number = VISION.side.forwardHeadDeg,
): SideSummary {
  const n = samples.length
  const naturalCva = median(samples.map((s) => s.cva))
  const pitches = samples.map((s) => s.headPitch).filter(Number.isFinite)
  const naturalPitch = pitches.length ? median(pitches) : NaN
  const forward = samples.filter((s) => baseline.cva - s.cva >= forwardHeadDeg).length
  return {
    samples: n,
    uprightCva: baseline.cva,
    naturalCva,
    cvaDrop: baseline.cva - naturalCva,
    headPitchChange: naturalPitch - baseline.headPitch,
    forwardHeadFraction: n ? forward / n : 0,
  }
}
