/**
 * Cross-body shoulder stretch: one arm across the chest toward the opposite shoulder.
 * `side` = the arm that crosses (the shoulder being stretched).
 *
 * Signal: how far the wrist has travelled from the body midline to the opposite
 * shoulder (0 = midline, 1 = level with it), at roughly chest height, without
 * the shoulders hiking up.
 */

import { VISION } from '../config'
import { LM } from '../metrics'
import { deviations } from '../slouch'
import { correction, otherSide, pt, SIDE_LANDMARKS, unit } from './geometry'
import type { StretchDetector } from './types'

const C = {
  acrossMore: correction('cross_body', 'across_more'),
  armHigher: correction('cross_body', 'arm_higher'),
  shouldersDown: correction('cross_body', 'shoulders_down'),
}

export const crossBody: StretchDetector = {
  id: 'cross_body',
  kind: 'hold',
  sided: true,
  correctionIds: Object.values(C),
  check(frame, side) {
    if (!side) return { inPosition: false, corrections: [] }
    const cfg = VISION.stretches.crossBody
    const ls = pt(frame, LM.leftShoulder)
    const rs = pt(frame, LM.rightShoulder)
    const wrist = pt(frame, SIDE_LANDMARKS[side].wrist)
    if (!ls || !rs || !wrist) return { inPosition: false, corrections: [] }

    const opposite = otherSide(side) === 'left' ? ls : rs
    const midX = (ls.x + rs.x) / 2
    const midY = (ls.y + rs.y) / 2
    const span = opposite.x - midX
    const progress = Math.abs(span) > 1e-6 ? (wrist.x - midX) / span : 0
    const tooLow = (wrist.y - midY) / unit(frame) > cfg.maxWristBelow
    const shrug = frame.metrics ? deviations(frame.metrics, frame.rest).shoulderShrug > cfg.maxShrug : false

    const corrections: string[] = []
    if (progress < cfg.minCross) corrections.push(C.acrossMore)
    if (tooLow) corrections.push(C.armHigher)
    if (shrug) corrections.push(C.shouldersDown)

    return { inPosition: progress >= cfg.minCross && !tooLow && !shrug, corrections }
  },
}
