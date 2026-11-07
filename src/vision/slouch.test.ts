import { describe, expect, it } from 'vitest'
import type { SlouchConfig } from './config'
import type { VisionEvent } from './events'
import type { PostureMetrics } from './metrics'
import { createSlouchDetector, deviations, slouchReasons } from './slouch'

const base: PostureMetrics = { neckRatio: 1, headSizeRatio: 0.33, shoulderTilt: 0, headTilt: 0, shoulderWidth: 0.3 }
const good = base
const bad: PostureMetrics = { ...base, neckRatio: 0.8 } // 20% drop
const borderline: PostureMetrics = { ...base, neckRatio: 0.89 } // 11%: under 12% but over 0.8 × 12%

const cfg: SlouchConfig = {
  metrics: {
    neckRatio: { enabled: true, threshold: 0.12 },
    headSizeRatio: { enabled: true, threshold: 0.1 },
    shoulderTilt: { enabled: true, threshold: 7 },
    headTilt: { enabled: false, threshold: 10 },
  },
  sustainMs: 5_000,
  cooldownMs: 15_000,
  recoverFraction: 0.8,
  recoverMs: 1_500,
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
