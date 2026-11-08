import { describe, expect, it } from 'vitest'
import { VISION } from '../config'
import type { VisionEvent } from '../events'
import { computeMetrics, type Landmark } from '../metrics'
import { makePose } from '../test-helpers'
import { STRETCH_DETECTORS } from './index'
import { createStretchRunner, type StretchRunner } from './runner'

const baseline = computeMetrics(makePose())!
const tilt = (deg: number) => makePose({ earDy: 0.1 * Math.tan((deg * Math.PI) / 180) })
const IN = tilt(20) // neck_tilt left: in position
const OUT = tilt(5) // not tilted enough: neck_tilt.tilt_more

/** Feeds `lms` at 10 Hz over [from, to] ms and collects events with timestamps. */
function feed(r: StretchRunner, lms: Landmark[] | null, from: number, to: number) {
  const out: { t: number; e: VisionEvent }[] = []
  for (let t = from; t <= to; t += 100) for (const e of r.update(lms, 1, t)) out.push({ t, e })
  return out
}

const neck = (holdMs = 5_000) =>
  createStretchRunner({ stretch: STRETCH_DETECTORS.neck_tilt, side: 'left', holdMs, baseline })

describe('hold stretches', () => {
  it('enters position after the debounce and finishes the hold', () => {
    const r = neck(2_000)
    const evs = feed(r, IN, 0, 3_000)
    expect(evs[0]).toEqual({ t: VISION.stretches.enterMs, e: { type: 'in_position', stretchId: 'neck_tilt', side: 'left' } })
    expect(r.state.done).toBe(true)
    expect(r.state.heldMs).toBe(2_000)
  })

  it('only counts hold time while in position, and forgives a short wobble', () => {
    const r = neck()
    feed(r, IN, 0, 1_300) // in at 300 → 1.0 s held
    const wobble = feed(r, OUT, 1_400, 1_700) // 400 ms < exitMs
    expect(wobble).toEqual([])
    feed(r, IN, 1_800, 2_000)
    expect(r.state.inPosition).toBe(true)
    const out = feed(r, OUT, 2_100, 3_000)
    expect(out[0].e).toEqual({ type: 'out_of_position', stretchId: 'neck_tilt', side: 'left' })
    const heldAtOut = r.state.heldMs
    feed(r, OUT, 3_100, 4_000)
    expect(r.state.heldMs).toBe(heldAtOut)
  })

  it('does not credit a long frame gap', () => {
    const r = neck()
    feed(r, IN, 0, 500)
    const before = r.state.heldMs
    r.update(IN, 1, 5_500) // 5 s stall
    expect(r.state.heldMs - before).toBe(VISION.stretches.maxCreditGapMs)
  })

  it('corrects after a delay, then respects both cooldowns', () => {
    const r = neck(60_000)
    const evs = feed(r, OUT, 0, 20_000).filter((x) => x.e.type === 'correction')
    const times = evs.map((x) => x.t)
    expect(times[0]).toBe(VISION.stretches.correctionDelayMs)
    // Only one failing correction, so it repeats every sameCorrectionCooldownMs.
    expect(times[1] - times[0]).toBe(VISION.stretches.sameCorrectionCooldownMs)
    expect(evs[0].e).toEqual({ type: 'correction', stretchId: 'neck_tilt', correctionId: 'neck_tilt.tilt_more' })
  })

  it('captures rest at the start when there is no baseline', () => {
    const r = createStretchRunner({ stretch: STRETCH_DETECTORS.neck_tilt, side: 'left', holdMs: 1_000 })
    feed(r, makePose(), 0, 900) // 10 neutral frames
    expect(r.state.ready).toBe(true)
    feed(r, IN, 1_000, 3_000)
    expect(r.state.done).toBe(true)
  })

  it('needs a side for sided stretches', () => {
    expect(() => createStretchRunner({ stretch: STRETCH_DETECTORS.neck_tilt, side: null })).toThrow()
  })
})

describe('rep stretches (shoulder_shrug rolls)', () => {
  const up = makePose({ shoulderY: 0.65 }) // level ≈ 0.17
  // Mid-roll: level ≈ 0.10, shoulders 10% narrower than rest (on camera rolls swung +0.01 to −0.10).
  const upRoll = makePose({ shoulderY: 0.67, shoulderHalfW: 0.135 })
  const half = makePose({ shoulderY: 0.68 }) // level ≈ 0.07: partial
  const down = makePose()
  const shrugs = (targetReps = 3) =>
    createStretchRunner({ stretch: STRETCH_DETECTORS.shoulder_shrug, side: null, targetReps, baseline })

  /** One roll starting at t: up, roll (width swings), down (400 ms each). */
  const roll = (r: StretchRunner, t: number) => [
    ...feed(r, up, t, t + 300),
    ...feed(r, upRoll, t + 400, t + 700),
    ...feed(r, down, t + 800, t + 1_100),
  ]

  it('counts a rep per full roll: up, width swing, down', () => {
    const r = shrugs()
    const evs = [...roll(r, 0), ...roll(r, 1_200)]
    expect(evs.map((x) => x.e)).toEqual([
      { type: 'rep', stretchId: 'shoulder_shrug', count: 1 },
      { type: 'rep', stretchId: 'shoulder_shrug', count: 2 },
    ])
  })

  it('counts plain up-and-down shrugs too (requireRoll is off)', () => {
    expect(VISION.stretches.shoulderShrug.requireRoll).toBe(false)
    // On camera, shoulders narrow as they rise: the path is a line, not a loop. Still a rep.
    const upNarrow = makePose({ shoulderY: 0.65, shoulderHalfW: 0.135 })
    const r = shrugs()
    const evs = [...feed(r, up, 0, 300), ...feed(r, down, 400, 700), ...feed(r, upNarrow, 800, 1_100), ...feed(r, down, 1_200, 1_500)]
    expect(evs.map((x) => x.e)).toEqual([
      { type: 'rep', stretchId: 'shoulder_shrug', count: 1 },
      { type: 'rep', stretchId: 'shoulder_shrug', count: 2 },
    ])
    // The loop measure still tells a line apart, for if requireRoll is turned back on.
    expect(r.state.measures?.loop).toBeLessThan(0.05)
  })

  it('asks for a higher lift after a partial one, without counting it', () => {
    const r = shrugs()
    const evs = [...feed(r, half, 0, 300), ...feed(r, down, 400, 600)]
    expect(evs.map((x) => x.e)).toEqual([
      { type: 'correction', stretchId: 'shoulder_shrug', correctionId: 'shoulder_shrug.higher' },
    ])
    expect(r.state.reps).toBe(0)
  })

  it('finishes at the target', () => {
    const r = shrugs(1)
    roll(r, 0)
    expect(r.state.done).toBe(true)
    expect(roll(r, 1_200)).toEqual([])
  })
})
