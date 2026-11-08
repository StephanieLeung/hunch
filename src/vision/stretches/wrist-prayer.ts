/**
 * Prayer wrist stretch: palms pressed together in front of the chest, fingers up,
 * elbows out, hands lowered until the wrists stretch. Symmetric. Targets the wrist
 * and forearm flexors (the "wrists" discomfort area).
 *
 * Signals: wrists (or fingertips) together, centred on the body, lowered far enough that
 * the elbows open past minElbowAngleDeg (hands up by the chin fold the arms shut), not
 * below maxBelowShoulders, elbows wider than the wrists, and (when the pose model sees
 * them) index fingertips above the wrists.
 */

import { VISION } from '../config'
import { dist, LM, midpoint } from '../metrics'
import { correction, handsTogether, pt, unit, type Point } from './geometry'
import type { StretchDetector } from './types'

const C = {
  handsTogether: correction('wrist_prayer', 'hands_together'),
  handsCenter: correction('wrist_prayer', 'hands_center'),
  handsLower: correction('wrist_prayer', 'hands_lower'),
  handsHigher: correction('wrist_prayer', 'hands_higher'),
  elbowsOut: correction('wrist_prayer', 'elbows_out'),
  fingersUp: correction('wrist_prayer', 'fingers_up'),
}

export const wristPrayer: StretchDetector = {
  id: 'wrist_prayer',
  kind: 'hold',
  sided: false,
  correctionIds: Object.values(C),
  check(frame) {
    const cfg = VISION.stretches.wristPrayer
    const u = unit(frame)
    const ls = pt(frame, LM.leftShoulder)
    const rs = pt(frame, LM.rightShoulder)
    const lw = pt(frame, LM.leftWrist)
    const rw = pt(frame, LM.rightWrist)
    if (!ls || !rs || !lw || !rw) return { inPosition: false, corrections: [] }

    const shoulders = midpoint(ls, rs)
    const hands = midpoint(lw, rw)
    const grip = handsTogether(frame, lw, rw, cfg)
    const offset = Math.abs(hands.x - shoulders.x) / u
    const below = (hands.y - shoulders.y) / u

    const le = pt(frame, LM.leftElbow)
    const re = pt(frame, LM.rightElbow)
    const elbowSpread = le && re ? dist(le, re) / u : NaN
    const elbowsIn = Number.isFinite(elbowSpread) && elbowSpread < cfg.minElbowSpread

    // Lowering the hands opens the elbow; hands up by the chin fold it shut. Use the more
    // folded arm, so both have to come down. NaN (skipped) if an arm isn't seen.
    const angles = [elbowAngleDeg(ls, le, lw), elbowAngleDeg(rs, re, rw)].filter(Number.isFinite)
    const elbowAngle = angles.length ? Math.min(...angles) : NaN
    const handsTooHigh = Number.isFinite(elbowAngle) && elbowAngle < cfg.minElbowAngleDeg

    // Fingertips below the wrists = hands pointing down (the reverse stretch). Only when seen.
    const fingersDown = [
      [pt(frame, LM.leftIndex), lw],
      [pt(frame, LM.rightIndex), rw],
    ].some(([tip, wrist]) => tip !== null && wrist !== null && tip.y > wrist.y)

    const corrections: string[] = []
    if (!grip.together) corrections.push(C.handsTogether)
    if (offset > cfg.maxCenterOffset) corrections.push(C.handsCenter)
    if (handsTooHigh) corrections.push(C.handsLower)
    if (below > cfg.maxBelowShoulders) corrections.push(C.handsHigher)
    if (fingersDown) corrections.push(C.fingersUp)
    if (elbowsIn) corrections.push(C.elbowsOut)

    return {
      inPosition: corrections.length === 0,
      corrections,
      debug: { wristGap: grip.wristGap, tipGap: grip.tipGap, offset, elbowAngle, below, elbowSpread },
    }
  },
}

/** Angle at the elbow between upper arm and forearm, in the image plane (degrees). NaN if any point is missing. */
export function elbowAngleDeg(shoulder: Point | null, elbow: Point | null, wrist: Point | null): number {
  if (!shoulder || !elbow || !wrist) return NaN
  const a = { x: shoulder.x - elbow.x, y: shoulder.y - elbow.y }
  const b = { x: wrist.x - elbow.x, y: wrist.y - elbow.y }
  const len = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)
  if (len < 1e-9) return NaN
  return (Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / len))) * 180) / Math.PI
}
