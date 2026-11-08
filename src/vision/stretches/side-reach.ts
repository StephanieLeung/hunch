/**
 * Seated overhead side reach: one arm overhead, leaning toward the other side.
 * `side` = the arm that reaches up (the side being stretched).
 *
 * Arm up, from strongest to weakest evidence (any one counts):
 * 1. the raised arm's elbow or wrist is visible above ear level
 * 2. its elbow is visible well above its shoulder (still below the ears)
 * 3. the arm left the top of the frame: MediaPipe still estimates out-of-frame points
 *    (low visibility, y can be < 0), and an estimate above the head counts. Arms hanging
 *    out of the BOTTOM of the frame estimate y > 1, so they never pass.
 *
 * Lean: the head (nose) shifts sideways toward the lean vs baseline. Shoulder tilt isn't
 * used: raising an arm lifts that shoulder even without any lean.
 */

import { VISION } from '../config'
import { LM } from '../metrics'
import { correction, otherSide, pt, SIDE_LANDMARKS, towardSide, unit } from './geometry'
import type { StretchDetector } from './types'

const C = {
  armUp: correction('side_reach', 'arm_up'),
  leanMore: correction('side_reach', 'lean_more'),
}

export const sideReach: StretchDetector = {
  id: 'side_reach',
  kind: 'hold',
  sided: true,
  correctionIds: Object.values(C),
  check(frame, side) {
    if (!side) return { inPosition: false, corrections: [] }
    const cfg = VISION.stretches.sideReach
    const arm = SIDE_LANDMARKS[side]
    const u = unit(frame)

    // Ear level: visible ears, else the nose. The raised arm can hide one ear.
    const head = [pt(frame, LM.leftEar), pt(frame, LM.rightEar)].filter((p) => p !== null)
    const nose = pt(frame, LM.nose)
    const headY = head.length ? head.reduce((s, p) => s + p.y, 0) / head.length : nose?.y
    const noseX = nose?.x ?? frame.metrics?.noseX
    if (headY === undefined || noseX === undefined) return { inPosition: false, corrections: [] }

    // 1 + 2: confidently visible points.
    const shoulder = pt(frame, arm.shoulder)
    const elbow = pt(frame, arm.elbow)
    const wrist = pt(frame, arm.wrist)
    const seenAboveHead = (elbow !== null && elbow.y < headY) || (wrist !== null && wrist.y < headY)
    const elbowRaised =
      elbow !== null && shoulder !== null && (shoulder.y - elbow.y) / u >= cfg.minElbowAboveShoulder

    // 3: MediaPipe's estimate for points that may be out of frame or low-confidence.
    const estimatesY = [arm.elbow, arm.wrist].flatMap((i) => {
      const l = frame.landmarks[i]
      return l && (l.visibility ?? 1) >= cfg.offscreenMinVisibility ? [l.y] : []
    })
    const highestY = Math.min(...estimatesY)
    const estimatedAboveHead = highestY < headY

    const armUp = seenAboveHead || elbowRaised || estimatedAboveHead
    const lean = ((noseX - frame.rest.noseX) * towardSide(otherSide(side))) / u

    const corrections: string[] = []
    if (!armUp) corrections.push(C.armUp)
    if (lean < cfg.minLean) corrections.push(C.leanMore)

    return {
      inPosition: armUp && lean >= cfg.minLean,
      corrections,
      debug: {
        lean,
        // How far the highest elbow/wrist estimate sits above ear level (baseline shoulder widths).
        armAbove: Number.isFinite(highestY) ? (headY - highestY) / u : NaN,
        // Which evidence fired: 2 = seen (or just off-frame) above head, 1 = elbow raised or a far off-frame estimate, 0 = none.
        armSource: seenAboveHead ? 2 : elbowRaised || estimatedAboveHead ? 1 : 0,
      },
    }
  },
}
