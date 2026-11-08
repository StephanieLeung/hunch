import { describe, expect, it } from 'vitest'
import type { SlouchConfig } from './config'
import type { VisionEvent } from './events'
import { computeMetrics, type PostureMetrics } from './metrics'
import { createSlouchDetector, deviations, slouchReasons } from './slouch'
import { makePose } from './test-helpers'

const base: PostureMetrics = { neckRatio: 1, headSizeRatio: 0.33, shoulderTilt: 0, headTilt: 0, shoulderY: 0.7, earY: 0.4, noseX: 0.5, headYaw: 0, shoulderWidth: 0.3 }
const good = base
const bad: PostureMetrics = { ...base, neckRatio: 0.8 } // 20% drop
const borderline: PostureMetrics = { ...base, neckRatio: 0.89 } // 11%: under 12% but over 0.8 × 12%

const cfg: SlouchConfig = {
  metrics: {
    neckRatio: { enabled: true, threshold: 0.12 },
    headSizeRatio: { enabled: true, threshold: 0.1 },
    shoulderTilt: { enabled: true, threshold: 7 },
    headTilt: { enabled: false, threshold: 10 },
    shoulderY: { enabled: true, threshold: 0.15 },
    shoulderWidth: { enabled: true, threshold: 0.1 },
    shoulderShrug: { enabled: true, threshold: 0.05 },
  },
  sustainMs: 5_000,
  cooldownMs: 15_000,
  recoverFraction: 0.8,
  recoverMs: 1_500,
  maxGapMs: 2_000,
}

/** Feeds `metrics` at 10 Hz from `from` to `to` ms and collects events. */
function feed(d: ReturnType<typeof createSlouchDetector>, metrics: PostureMetrics, from: number, to: number) {
  const out: { t: number; e: VisionEvent }[] = []
  for (let t = from; t <= to; t += 100) for (const e of d.update(metrics, t)) out.push({ t, e })
  return out
}

describe('deviations / slouchReasons', () => {
  it('orients deviations so positive is worse', () => {
    const d = deviations({ ...base, neckRatio: 0.9, headSizeRatio: 0.363, headTilt: -5 }, base)
    expect(d.neckRatio).toBeCloseTo(0.1)
    expect(d.headSizeRatio).toBeCloseTo(0.1)
    expect(d.headTilt).toBeCloseTo(5)
  })

  it('ignores disabled metrics', () => {
    expect(slouchReasons({ ...base, headTilt: 30 }, base, cfg)).toEqual([])
    expect(slouchReasons({ ...base, shoulderTilt: 8 }, base, cfg)).toEqual(['shoulderTilt'])
  })
})

describe('reclining back into the chair', () => {
  // Upright baseline vs the same body sunk ~0.1 frame heights and ~13% farther from the camera.
  const upright = computeMetrics(makePose())!
  const reclined = computeMetrics(
    makePose({ shoulderY: 0.8, earY: 0.55, shoulderHalfW: 0.13, earHalfW: 0.05 * (0.13 / 0.15) }),
  )!

  it('is invisible to the shoulder-width-normalized ratios', () => {
    const reasons = slouchReasons(reclined, upright, cfg)
    expect(reasons).not.toContain('neckRatio')
    expect(reasons).not.toContain('headSizeRatio')
  })

  it('is caught by the sink and lean-back metrics', () => {
    const d = deviations(reclined, upright)
    expect(d.shoulderY).toBeCloseTo(0.1 / 0.3) // dropped a third of a shoulder width
    expect(d.shoulderWidth).toBeCloseTo(0.04 / 0.3) // 13% narrower
    expect(slouchReasons(reclined, upright, cfg)).toEqual(['shoulderY', 'shoulderWidth'])
  })

  it('does not flag leaning toward the camera as reclining', () => {
    const closer = computeMetrics(makePose({ shoulderHalfW: 0.18, earHalfW: 0.06 }))!
    expect(deviations(closer, upright).shoulderWidth).toBeLessThan(0)
  })
})

describe('shoulder shrug', () => {
  // makePose: shoulders at y 0.7, ears at 0.4, shoulder width 0.3.
  const upright = computeMetrics(makePose())!

  it('catches shoulders rising toward the ears', () => {
    const shrug = computeMetrics(makePose({ shoulderY: 0.67 }))! // up 0.03 = 10% of shoulder width
    expect(deviations(shrug, upright).shoulderShrug).toBeCloseTo(0.1)
    expect(slouchReasons(shrug, upright, cfg)).toContain('shoulderShrug')
  })

  it('ignores sitting up taller (shoulders and ears rise together)', () => {
    const taller = computeMetrics(makePose({ shoulderY: 0.65, earY: 0.35 }))!
    expect(deviations(taller, upright).shoulderShrug).toBeCloseTo(0)
  })

  it('ignores head-forward (ears drop, shoulders stay)', () => {
    const headDown = computeMetrics(makePose({ earY: 0.45 }))!
    expect(deviations(headDown, upright).shoulderShrug).toBe(0)
    expect(slouchReasons(headDown, upright, cfg)).toContain('neckRatio')
  })

  it('counts only the part of the rise that also shortened the neck', () => {
    // Sat up 0.03 AND shrugged 0.02 on top: shoulders up 0.05, ears up 0.03.
    const both = computeMetrics(makePose({ shoulderY: 0.65, earY: 0.37 }))!
    expect(deviations(both, upright).shoulderShrug).toBeCloseTo(0.02 / 0.3)
  })
})

describe('createSlouchDetector', () => {
  it('does not fire before the slouch is sustained', () => {
    const d = createSlouchDetector(base, cfg)
    expect(feed(d, bad, 0, 4_900)).toEqual([])
    expect(d.state.slouching).toBe(false)
    expect(d.state.badForMs).toBe(4_900)
  })

  it('fires slouch_start after sustainMs and slouch_end after recovery', () => {
    const d = createSlouchDetector(base, cfg)
    const start = feed(d, bad, 0, 6_000)
    expect(start).toEqual([{ t: 5_000, e: { type: 'slouch_start' } }])
    expect(d.state.slouching).toBe(true)
    const end = feed(d, good, 6_100, 9_000)
    expect(end).toEqual([{ t: 7_600, e: { type: 'slouch_end' } }])
  })

  it('a brief good moment resets the sustain timer', () => {
    const d = createSlouchDetector(base, cfg)
    feed(d, bad, 0, 4_000)
    feed(d, good, 4_100, 4_100)
    expect(feed(d, bad, 4_200, 8_000)).toEqual([])
  })

  it('a long gap with no frames restarts the sustain timer', () => {
    const d = createSlouchDetector(base, cfg)
    feed(d, bad, 0, 3_000)
    // Turned away for 3 s (> maxGapMs): no frames reach the detector.
    expect(feed(d, bad, 6_000, 10_900)).toEqual([])
    expect(feed(d, bad, 11_000, 11_000)).toEqual([{ t: 11_000, e: { type: 'slouch_start' } }])
  })

  it('a short dropout does not restart the sustain timer', () => {
    const d = createSlouchDetector(base, cfg)
    feed(d, bad, 0, 2_000)
    // 1.5 s without frames (< maxGapMs), then still slouched.
    expect(feed(d, bad, 3_500, 5_000)).toEqual([{ t: 5_000, e: { type: 'slouch_start' } }])
  })

  it('uses hysteresis: borderline posture does not end a slouch', () => {
    const d = createSlouchDetector(base, cfg)
    feed(d, bad, 0, 5_000)
    expect(feed(d, borderline, 5_100, 10_000)).toEqual([])
    expect(d.state.slouching).toBe(true)
  })

  it('respects the cooldown between nudges, and repeats while still slouched', () => {
    const d = createSlouchDetector(base, cfg)
    feed(d, bad, 0, 5_000) // start at 5s
    feed(d, good, 5_100, 7_000) // end
    // Slouch again, sustained by 12.1s, but cooldown runs until 20s.
    const again = feed(d, bad, 7_100, 21_000)
    expect(again).toEqual([{ t: 20_000, e: { type: 'slouch_start' } }])
    // Still slouched: reminder after another cooldown.
    expect(feed(d, bad, 21_100, 35_000)).toEqual([{ t: 35_000, e: { type: 'slouch_start' } }])
  })
})
