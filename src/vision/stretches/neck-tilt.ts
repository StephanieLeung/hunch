/**
 * Neck side tilt: ear toward shoulder, shoulders staying down and level.
 * `side` = the shoulder the ear moves toward (user's left/right).
 *
 * Signal: ear-line angle (headTilt) vs baseline. headTilt is + when the image-right
 * ear is lower; the image right is the user's LEFT, so + = tilting to the user's left.
 */

import { VISION } from '../config'
import { deviations } from '../slouch'
import { correction } from './geometry'
import type { StretchDetector } from './types'

const C = {
  wrongSide: correction('neck_tilt', 'wrong_side'),
  shouldersDown: correction('neck_tilt', 'shoulders_down'),
  tiltMore: correction('neck_tilt', 'tilt_more'),
}

export const neckTilt: StretchDetector = {
  id: 'neck_tilt',
  kind: 'hold',
  sided: true,
  correctionIds: Object.values(C),
  check(frame, side) {
    const m = frame.metrics
    if (!m || !side) return { inPosition: false, corrections: [] }
    const cfg = VISION.stretches.neckTilt

    const tilt = (m.headTilt - frame.rest.headTilt) * (side === 'left' ? 1 : -1)
    // The classic cheat: hiking the shoulder up to meet the ear.
    const shoulderTiltOff = Math.abs(m.shoulderTilt - frame.rest.shoulderTilt)
    const shrug = deviations(m, frame.rest).shoulderShrug
    const shouldersOff = shoulderTiltOff > cfg.maxShoulderTiltDeg || shrug > cfg.maxShrug

    const corrections: string[] = []
    if (tilt <= -cfg.wrongSideDeg) corrections.push(C.wrongSide)
    if (shouldersOff) corrections.push(C.shouldersDown)
    if (tilt > -cfg.wrongSideDeg && tilt < cfg.minTiltDeg) corrections.push(C.tiltMore)

    return {
      inPosition: tilt >= cfg.minTiltDeg && !shouldersOff,
      corrections,
      debug: { tiltDeg: tilt, shoulderTiltDeg: shoulderTiltOff, shrug },
    }
  },
}
