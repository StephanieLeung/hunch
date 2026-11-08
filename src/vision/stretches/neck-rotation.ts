/**
 * Neck rotation: turn the head to look over one shoulder, shoulders staying square.
 * `side` = the direction the user looks (user's left/right).
 *
 * Signal: head yaw from where the nose sits between the ears (headYawDeg), vs baseline.
 * The far ear hides as the head turns, so this uses MediaPipe's estimate for it.
 * A torso twist (cheating the turn) narrows the shoulders, which fails the check.
 */

import { VISION } from '../config'
import { dist, headYawDeg, LM } from '../metrics'
import { correction, estimate, pt } from './geometry'
import type { StretchDetector } from './types'

const C = {
  wrongSide: correction('neck_rotation', 'wrong_side'),
  shouldersStill: correction('neck_rotation', 'shoulders_still'),
  turnMore: correction('neck_rotation', 'turn_more'),
}

export const neckRotation: StretchDetector = {
  id: 'neck_rotation',
  kind: 'hold',
  sided: true,
  correctionIds: Object.values(C),
  check(frame, side) {
    if (!side) return { inPosition: false, corrections: [] }
    const cfg = VISION.stretches.neckRotation
    const nose = pt(frame, LM.nose)
    const leftEar = estimate(frame, LM.leftEar)
    const rightEar = estimate(frame, LM.rightEar)
    if (!nose || !leftEar || !rightEar) return { inPosition: false, corrections: [] }

    // headYaw is + toward the user's left.
    const turn = (headYawDeg(leftEar, rightEar, nose) - frame.rest.headYaw) * (side === 'left' ? 1 : -1)

    const ls = pt(frame, LM.leftShoulder)
    const rs = pt(frame, LM.rightShoulder)
    const restWidth = frame.rest.shoulderWidth
    const narrow = ls && rs && restWidth > 0 ? 1 - dist(ls, rs) / restWidth : 0
    const twisted = narrow > cfg.maxShoulderNarrow

    const corrections: string[] = []
    if (turn <= -cfg.wrongSideDeg) corrections.push(C.wrongSide)
    if (twisted) corrections.push(C.shouldersStill)
    if (turn > -cfg.wrongSideDeg && turn < cfg.minTurnDeg) corrections.push(C.turnMore)

    return {
      inPosition: turn >= cfg.minTurnDeg && !twisted,
      corrections,
      debug: { turnDeg: turn, shoulderNarrow: narrow },
    }
  },
}
