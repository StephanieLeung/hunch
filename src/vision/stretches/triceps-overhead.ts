/**
 * Overhead triceps stretch: raise one elbow up beside the head and hold it with the other
 * hand. Targets the triceps and lats. `side` = the arm being stretched (the raised elbow).
 *
 * Signals (loose by design, see VISION.stretches.tricepsOverhead):
 * - elbow up: above ear level, OR raised above its own shoulder (seen, or MediaPipe's estimate
 *   when it leaves the top of the frame), pointing up rather than far out to the side
 * - the OTHER hand holding the elbow: its wrist or index fingertip near the elbow
 * - the hand does NOT have to be behind the head (requireHandBehindHead, off by default), but
 *   it's accounted for: with both hands near/behind the head, where they're usually hidden,
 *   the hold counts even when the holding hand can't be seen on the elbow.
 */

import { VISION } from '../config'
import { dist, LM } from '../metrics'
import { correction, earLevel, estimate, headCenter, otherSide, pt, SIDE_LANDMARKS, unit } from './geometry'
import type { StretchDetector } from './types'

const C = {
  elbowUp: correction('triceps_overhead', 'elbow_up'),
  handBehindHead: correction('triceps_overhead', 'hand_behind_head'),
  elbowIn: correction('triceps_overhead', 'elbow_in'),
  holdElbow: correction('triceps_overhead', 'hold_elbow'),
}

const INDEX_TIP = { left: LM.leftIndex, right: LM.rightIndex } as const

export const tricepsOverhead: StretchDetector = {
  id: 'triceps_overhead',
  kind: 'hold',
  sided: true,
  correctionIds: Object.values(C),
  check(frame, side) {
    if (!side) return { inPosition: false, corrections: [] }
    const cfg = VISION.stretches.tricepsOverhead
    const u = unit(frame)
    const arm = SIDE_LANDMARKS[side]
    const other = otherSide(side)
    const head = headCenter(frame)
    const headY = earLevel(frame)
    if (!head || headY === null) return { inPosition: false, corrections: [] }

    const shoulder = pt(frame, arm.shoulder)
    /** A hand near/behind the head: seen there, or its low-visibility estimate puts it there. */
    const nearHead = (wristIdx: number): boolean => {
      const p = pt(frame, wristIdx) ?? estimate(frame, wristIdx, cfg.offscreenMinVisibility)
      if (!p) return false
      const r = cfg.behindHeadRadius
      return Math.abs(p.x - head.x) / u <= r && p.y >= headY - r * u && (!shoulder || p.y <= shoulder.y)
    }

    // Elbow up: above the ears, or clearly raised above its own shoulder.
    const elbow = estimate(frame, arm.elbow, cfg.offscreenMinVisibility)
    const elbowAboveShoulder = elbow && shoulder ? (shoulder.y - elbow.y) / u : NaN
    const elbowUp = elbow !== null && (elbow.y < headY || elbowAboveShoulder >= cfg.minElbowAboveShoulder)
    const elbowOut = elbow ? Math.abs(elbow.x - head.x) / u : Infinity

    // Optional: hand dropped behind the head. Only a SEEN wrist can fail it (hidden = behind the head).
    const wrist = pt(frame, arm.wrist)
    const wristBelow = wrist && elbow ? (wrist.y - elbow.y) / u : NaN
    const wristOut = wrist ? Math.abs(wrist.x - head.x) / u : NaN
    const handBehind = !wrist || (wristBelow >= cfg.minWristBelowElbow && wristOut <= cfg.maxWristOut)

    // The other hand on the elbow: the nearer of its wrist and index fingertip...
    const holdPoints = [
      estimate(frame, SIDE_LANDMARKS[other].wrist, cfg.offscreenMinVisibility),
      estimate(frame, INDEX_TIP[other], cfg.offscreenMinVisibility),
    ].filter((p) => p !== null)
    const holdDist = elbow && holdPoints.length ? Math.min(...holdPoints.map((p) => dist(p, elbow))) / u : Infinity
    // ...or both hands near/behind the head, where the holding hand is usually hidden.
    const bothBehindHead =
      cfg.inferFromHandsBehindHead && nearHead(arm.wrist) && nearHead(SIDE_LANDMARKS[other].wrist)
    const holding = !cfg.requireHold || holdDist <= cfg.maxHoldDistance || bothBehindHead

    const corrections: string[] = []
    if (!elbowUp) corrections.push(C.elbowUp)
    else if (elbowOut > cfg.maxElbowOut) corrections.push(C.elbowIn)
    if (elbowUp && cfg.requireHandBehindHead && !handBehind) corrections.push(C.handBehindHead)
    if (elbowUp && !holding) corrections.push(C.holdElbow)

    return {
      inPosition: corrections.length === 0,
      corrections,
      debug: {
        elbowAboveShoulder,
        elbowOut,
        holdDist,
        // 1 = the hold was accepted because both hands are behind the head
        behindHead: bothBehindHead && holdDist > cfg.maxHoldDistance ? 1 : 0,
        wristBelow,
      },
    }
  },
}
