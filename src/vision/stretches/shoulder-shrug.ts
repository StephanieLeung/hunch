/**
 * Shoulder rolls (reps): lift the shoulders toward the ears, roll them back, let them drop.
 * Symmetric. Tracked on two axes (see VISION.stretches.shoulderShrug):
 * - level (up/down): the shoulderShrug deviation the slouch detector uses (shoulders rose
 *   AND the gap to the ears shrank), so sitting up taller doesn't count
 * - axis2: shoulder width vs rest
 *
 * Roll vs shrug is told apart by the SHAPE of the (height, width) path over one cycle,
 * not its size: a shrug goes up and down the same line (width moves in step with height),
 * a roll traces a loop (width moves out of step). `loop` = enclosed area ÷ bounding box.
 *
 * A rep = up past `up`, then back down; with `requireRoll` (off for now), also along a
 * loop, and a plain shrug plays shoulder_shrug.roll_back. A small lift plays
 * shoulder_shrug.higher.
 */

import { VISION } from '../config'
import { deviations } from '../slouch'
import { ema, emaAlpha } from '../smoothing'
import { correction } from './geometry'
import type { RepCounter, StretchDetector } from './types'

const C = {
  higher: correction('shoulder_shrug', 'higher'),
  rollBack: correction('shoulder_shrug', 'roll_back'),
}

type PathPoint = [up: number, width: number]

export interface LoopStats {
  /** |enclosed area| ÷ bounding-box area: ~0 for a line, ~0.79 for an ellipse. */
  loop: number
  /** Sign of the area: which way round the path went (+ / −). Not used yet; for tuning. */
  direction: number
  upRange: number
  widthRange: number
}

/** Shoelace area of the path closed back to its start, normalized by its bounding box. */
export function loopStats(path: readonly PathPoint[]): LoopStats {
  if (path.length < 3) return { loop: 0, direction: 0, upRange: 0, widthRange: 0 }
  let twiceArea = 0
  let [minU, maxU, minW, maxW] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < path.length; i++) {
    const [u, w] = path[i]
    const [u2, w2] = path[(i + 1) % path.length]
    twiceArea += u * w2 - u2 * w
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minW = Math.min(minW, w)
    maxW = Math.max(maxW, w)
  }
  const upRange = maxU - minU
  const widthRange = maxW - minW
  const box = upRange * widthRange
  return {
    loop: box > 0 ? Math.abs(twiceArea / 2) / box : 0,
    direction: Math.sign(twiceArea),
    upRange,
    widthRange,
  }
}

function createRollCounter(): RepCounter {
  const cfg = VISION.stretches.shoulderShrug
  let up = 0
  let width = 0
  let lastMs: number | null = null
  let path: PathPoint[] = []
  let peakUp = 0
  /** The last finished cycle's numbers stay on /debug until the next one starts. */
  let lastDebug: Record<string, number> | undefined

  return {
    update(check, now) {
      if (check.level === undefined) return { rep: false }
      const a = lastMs === null ? 1 : emaAlpha(now - lastMs, cfg.smoothingMs)
      lastMs = now
      up = ema(up, check.level, a)
      width = ema(width, check.axis2 ?? 0, a)

      // A cycle is everything while the shoulders are off rest, so the path includes the
      // low parts of the circle too.
      if (up > cfg.down) {
        path.push([up, width])
        peakUp = Math.max(peakUp, up)
        const s = loopStats(path)
        return { rep: false, debug: { loop: s.loop, widthRange: s.widthRange } }
      }
      if (path.length === 0) return { rep: false, debug: lastDebug }

      // Back at rest: the cycle is over.
      path.push([up, width])
      const s = loopStats(path)
      const peak = peakUp
      path = []
      peakUp = 0
      const debug = { loop: s.loop, widthRange: s.widthRange, direction: s.direction }
      lastDebug = debug

      if (peak < cfg.partial) return { rep: false, debug } // a wobble, not an attempt
      if (peak < cfg.up) return { rep: false, correction: C.higher, debug }
      const rolled = s.loop >= cfg.minLoop && s.widthRange >= cfg.minWidthRange
      if (cfg.requireRoll && !rolled) return { rep: false, correction: C.rollBack, debug }
      return { rep: true, debug }
    },
  }
}

export const shoulderShrug: StretchDetector = {
  id: 'shoulder_shrug',
  kind: 'reps',
  sided: false,
  correctionIds: Object.values(C),
  createRepCounter: createRollCounter,
  check(frame) {
    const m = frame.metrics
    if (!m) return { inPosition: false, corrections: [] }
    const rest = frame.rest
    const level = deviations(m, rest).shoulderShrug
    const axis2 = rest.shoulderWidth > 0 ? (m.shoulderWidth - rest.shoulderWidth) / rest.shoulderWidth : 0
    return {
      inPosition: level >= VISION.stretches.shoulderShrug.up,
      corrections: [],
      level,
      axis2,
      debug: { up: level, width: axis2 },
    }
  },
}
