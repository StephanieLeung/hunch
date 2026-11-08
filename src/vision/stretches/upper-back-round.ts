/**
 * Upper-back round: hands clasped in front at shoulder height, push them away and
 * round the upper back, letting the head drop. Symmetric. Targets the muscles between
 * the shoulder blades (rhomboids, middle traps).
 *
 * Signals: wrists together at about shoulder height, plus the rounding itself: the
 * shoulders draw forward (narrower than baseline from the front) and/or the head drops
 * (shorter neck vs baseline). Either one counts.
 */

import { VISION } from '../config'
import { dist, LM, midpoint } from '../metrics'
import { correction, handsTogether, pt, unit } from './geometry'
import type { StretchDetector } from './types'

const C = {
  handsTogether: correction('upper_back_round', 'hands_together'),
  handsUp: correction('upper_back_round', 'hands_up'),
  roundMore: correction('upper_back_round', 'round_more'),
}

export const upperBackRound: StretchDetector = {
  id: 'upper_back_round',
  kind: 'hold',
  sided: false,
  correctionIds: Object.values(C),
  check(frame) {
    const cfg = VISION.stretches.upperBackRound
    const u = unit(frame)
    const ls = pt(frame, LM.leftShoulder)
    const rs = pt(frame, LM.rightShoulder)
    const lw = pt(frame, LM.leftWrist)
    const rw = pt(frame, LM.rightWrist)
    if (!ls || !rs || !lw || !rw) return { inPosition: false, corrections: [] }

    const hands = handsTogether(frame, lw, rw, cfg)
    const handHeight = Math.abs(midpoint(lw, rw).y - midpoint(ls, rs).y) / u

    const rest = frame.rest
    const narrow = rest.shoulderWidth > 0 ? 1 - dist(ls, rs) / rest.shoulderWidth : 0
    const m = frame.metrics
    const neckDrop = m && rest.neckRatio > 0 ? (rest.neckRatio - m.neckRatio) / rest.neckRatio : 0
    const rounded = narrow >= cfg.minShoulderNarrow || neckDrop >= cfg.minNeckDrop

    const corrections: string[] = []
    if (!hands.together) corrections.push(C.handsTogether)
    if (handHeight > cfg.maxHandHeightOffset) corrections.push(C.handsUp)
    if (!rounded) corrections.push(C.roundMore)

    return {
      inPosition: corrections.length === 0,
      corrections,
      debug: { wristGap: hands.wristGap, tipGap: hands.tipGap, handHeight, shoulderNarrow: narrow, neckDrop },
    }
  },
}
