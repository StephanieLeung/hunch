/**
 * Chest opener: hands behind the head, elbows up, wide open and drawn back. Symmetric.
 *
 * Signals:
 * - spread: elbow-to-elbow distance (forward ~1 shoulder width, half-open ~1.4, open ~1.8+)
 * - out: EACH elbow well outside its own shoulder, so one lagging arm fails
 * - height: elbows near shoulder height
 * - depth: elbows not in front of the shoulders (MediaPipe z; noisy, loose bound, can be turned off)
 * - hands: wrists above the shoulders. Wrists behind the head are often hidden, so an
 *   invisible wrist doesn't fail the check.
 * Doesn't need posture metrics: the arms often hide the ears in this pose.
 */

import { VISION } from '../config'
import { dist, LM } from '../metrics'
import { correction, pt, unit } from './geometry'
import type { StretchDetector } from './types'

const C = {
  handsBehindHead: correction('chest_opener', 'hands_behind_head'),
  elbowsUp: correction('chest_opener', 'elbows_up'),
  elbowsWide: correction('chest_opener', 'elbows_wide'),
  elbowsBack: correction('chest_opener', 'elbows_back'),
}

export const chestOpener: StretchDetector = {
  id: 'chest_opener',
  kind: 'hold',
  sided: false,
  correctionIds: Object.values(C),
  check(frame) {
    const cfg = VISION.stretches.chestOpener
    const u = unit(frame)
    const ls = pt(frame, LM.leftShoulder)
    const rs = pt(frame, LM.rightShoulder)
    const le = pt(frame, LM.leftElbow)
    const re = pt(frame, LM.rightElbow)
    if (!ls || !rs || !le || !re) return { inPosition: false, corrections: [] }

    const lw = pt(frame, LM.leftWrist)
    const rw = pt(frame, LM.rightWrist)
    const handsLow = (lw !== null && lw.y > ls.y) || (rw !== null && rw.y > rs.y)
    const elbowsUp = (le.y - ls.y) / u <= cfg.maxElbowDrop && (re.y - rs.y) / u <= cfg.maxElbowDrop

    const spread = dist(le, re) / u
    // The user's left is the image's right, so "outside" is +x on the left, −x on the right.
    const outLeft = (le.x - ls.x) / u
    const outRight = (rs.x - re.x) / u
    const wide = spread >= cfg.minElbowSpread && Math.min(outLeft, outRight) >= cfg.minElbowOut

    // z: smaller = closer to the camera; scaled like x (image width), so aspect-correct it too.
    const z = (i: number) => frame.landmarks[i]?.z
    const depths = [
      [z(LM.leftElbow), z(LM.leftShoulder)],
      [z(LM.rightElbow), z(LM.rightShoulder)],
    ].flatMap(([e, s]) => (e === undefined || s === undefined ? [] : [((s - e) * frame.aspect) / u]))
    // How far in front of its shoulder the most-forward elbow is (positive = in front).
    const elbowForward = depths.length ? Math.max(...depths) : 0
    const back = !cfg.useDepth || elbowForward <= cfg.maxElbowForward

    const corrections: string[] = []
    if (handsLow) corrections.push(C.handsBehindHead)
    if (!elbowsUp) corrections.push(C.elbowsUp)
    if (!wide) corrections.push(C.elbowsWide)
    if (!back) corrections.push(C.elbowsBack)

    return {
      inPosition: !handsLow && elbowsUp && wide && back,
      corrections,
      debug: { spread, outLeft, outRight, elbowForward },
    }
  },
}
