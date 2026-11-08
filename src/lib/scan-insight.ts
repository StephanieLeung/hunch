/**
 * Turns posture-scan numbers into (a) the plan request's side field and (b) the
 * one-line insight shown above the plan. Pure functions, no DeepSpace imports.
 */

import type { SideChange } from '@/server/coach-schemas'
import type { DriftSummary } from '@/vision/calibration'

/** The fields we use from the side scan's summary (SideSummary in src/vision/side.ts). */
export interface SideScanSummary {
  /** Upright CVA − natural CVA, degrees. Positive = the head sits further forward when relaxed. */
  cvaDrop: number
  /** Natural − upright head pitch, degrees. Positive = looking further down. NaN if unmeasured. */
  headPitchChange: number
}

/** SideChangeSchema's bounds: anything outside would get a 400. */
const SIDE_LIMIT_DEG = 90

/** Show the side-view insight only from this many degrees (smaller is within webcam noise). */
export const INSIGHT_MIN_FORWARD_DEG = 3
/** Show the front-view insight only from this share of slouched time. */
export const INSIGHT_MIN_SLOUCH_FRACTION = 0.05

const clamp = (x: number) => Math.min(SIDE_LIMIT_DEG, Math.max(-SIDE_LIMIT_DEG, x))

/**
 * Side-scan summary → the plan request's `side`. Drops non-finite numbers (NaN
 * would serialize as null and fail validation); undefined when nothing is left.
 */
export function toSideChange(s: SideScanSummary | null | undefined): SideChange | undefined {
  if (!s) return undefined
  const out: SideChange = {}
  if (Number.isFinite(s.cvaDrop)) out.cvaDropDeg = clamp(s.cvaDrop)
  if (Number.isFinite(s.headPitchChange)) out.headPitchRiseDeg = clamp(s.headPitchChange)
  return Object.keys(out).length ? out : undefined
}

/**
 * One rough, relative number from the scan for the plan screen (never a
 * diagnosis). Prefers the side view's forward-head angle, the clearest signal.
 */
export function scanInsight(drift: DriftSummary | null | undefined, side?: SideChange | null): string | undefined {
  const forward = side?.cvaDropDeg
  if (forward !== undefined && Math.round(forward) >= INSIGHT_MIN_FORWARD_DEG) {
    return `Your head sits about ${Math.round(forward)}° further forward when you relax.`
  }
  if (!drift || drift.samples === 0) return undefined
  if (drift.slouchFraction >= INSIGHT_MIN_SLOUCH_FRACTION) {
    return `You drifted out of your upright posture ${Math.round(drift.slouchFraction * 100)}% of the time you worked.`
  }
  return 'You stayed close to your upright posture while you worked. Nice.'
}

/** Above the starter plan from onboarding: there are no posture numbers yet. */
export const STARTER_PLAN_INSIGHT =
  "This is your starter plan. Once work mode has watched how you sit for a while, we'll tailor it to you."
