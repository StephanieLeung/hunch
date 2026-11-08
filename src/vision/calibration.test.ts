import { describe, expect, it } from 'vitest'
import {
  baselineFromSamples,
  createDriftAccumulator,
  createFrontCalibration,
  median,
  summarizeDrift,
  type CaptureTiming,
  type FrontCalibration,
} from './calibration'
import type { PostureMetrics } from './metrics'

const base: PostureMetrics = { neckRatio: 1, headSizeRatio: 0.33, shoulderTilt: 0, headTilt: 0, shoulderY: 0.7, earY: 0.4, noseX: 0.5, headYaw: 0, shoulderWidth: 0.3 }

describe('median', () => {
  it('works for odd, even and empty', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNaN()
  })
})

describe('baselineFromSamples', () => {
  it('needs enough samples', () => {
    expect(baselineFromSamples([base], 5)).toBeNull()
  })

  it('takes the per-metric median, ignoring an outlier frame', () => {
    const samples = [base, base, base, { ...base, neckRatio: 0.2, shoulderTilt: 40 }, base]
    const b = baselineFromSamples(samples, 5)!
    expect(b.neckRatio).toBe(1)
    expect(b.shoulderTilt).toBe(0)
  })
})

describe('summarizeDrift', () => {
  it('reports how often and how far posture drifts', () => {
    const slouched = { ...base, neckRatio: 0.7 } // 30% drop, past the 12% threshold
    const samples = [base, base, slouched, slouched]
    const d = summarizeDrift(samples, base)
    expect(d.samples).toBe(4)
    expect(d.slouchFraction).toBeCloseTo(0.5)
    expect(d.metrics.neckRatio.fractionPast).toBeCloseTo(0.5)
    expect(d.metrics.neckRatio.maxDeviation).toBeCloseTo(0.3)
    expect(d.metrics.neckRatio.meanDeviation).toBeCloseTo(0.15)
    expect(d.metrics.headTilt.fractionPast).toBe(0)
  })

  it('returns zeros, not NaN, for no samples', () => {
    const d = summarizeDrift([], base)
    expect(d.samples).toBe(0)
    expect(d.slouchFraction).toBe(0)
    expect(d.metrics.neckRatio).toEqual({ meanDeviation: 0, maxDeviation: 0, fractionPast: 0 })
  })
})

describe('createDriftAccumulator', () => {
  it('matches summarizeDrift sample for sample, readable at any point', () => {
    const slouched = { ...base, neckRatio: 0.7 }
    const samples = [base, slouched, base, slouched, slouched]
    const acc = createDriftAccumulator(base)
    expect(acc.summary().samples).toBe(0)
    samples.forEach((s, i) => {
      acc.add(s)
      expect(acc.summary()).toEqual(summarizeDrift(samples.slice(0, i + 1), base))
    })
    expect(acc.samples).toBe(5)
    expect(acc.baseline).toBe(base)
  })
})

describe('createFrontCalibration', () => {
  const timing: CaptureTiming = { uprightMs: 1_000, naturalMs: 2_000, settleMs: 200, minSamples: 5 }

  /** Feeds `sample` at 10 Hz from `from` to `to` ms and collects events. */
  function feed(cap: FrontCalibration, sample: PostureMetrics | null, from: number, to: number) {
    const out: { t: number; e: ReturnType<FrontCalibration['update']>[number] }[] = []
    for (let t = from; t <= to; t += 100) for (const e of cap.update(sample, t)) out.push({ t, e })
    return out
  }

  it('produces a baseline after the upright phase, then a drift summary', () => {
    const cap = createFrontCalibration(timing)
    const slouched = { ...base, neckRatio: 0.7 }

    expect(feed(cap, base, 0, 900)).toEqual([])
    expect(cap.state).toEqual({ phase: 'upright', remainingMs: 100, samples: 8 }) // 200..900 ms

    expect(feed(cap, base, 1_000, 1_000)).toEqual([{ t: 1_000, e: { type: 'baseline', baseline: base } }])
    expect(cap.state).toEqual({ phase: 'natural', remainingMs: 2_000, samples: 0 })

    const done = feed(cap, slouched, 1_100, 3_000)
    expect(done).toHaveLength(1)
    expect(done[0].t).toBe(3_000)
    const ev = done[0].e
    if (ev.type !== 'done') throw new Error(`expected done, got ${ev.type}`)
    expect(ev.baseline).toEqual(base)
    expect(ev.summary.samples).toBe(19) // 1_200..3_000 ms; the settle window is skipped
    expect(ev.summary.slouchFraction).toBe(1)
    expect(cap.state).toEqual({ phase: 'done', remainingMs: 0, samples: 0 })
    expect(feed(cap, base, 3_100, 4_000)).toEqual([])
  })

  it('ignores the settle window at the start of the upright phase', () => {
    const cap = createFrontCalibration(timing)
    const leaning = { ...base, neckRatio: 0.5 }
    feed(cap, leaning, 0, 100) // still settling: must not drag the baseline down
    // Asserted directly: 2 leaning frames among 9 upright ones wouldn't move the median anyway.
    expect(cap.state.samples).toBe(0)
    const [ev] = feed(cap, base, 200, 1_000)
    expect(ev?.e).toEqual({ type: 'baseline', baseline: base })
  })

  it('fails when too few usable frames arrive, and keeps time through null frames', () => {
    const cap = createFrontCalibration(timing)
    feed(cap, base, 0, 300) // 2 usable samples (200, 300)
    expect(feed(cap, null, 400, 700)).toEqual([])
    expect(cap.state).toEqual({ phase: 'upright', remainingMs: 300, samples: 2 })
    expect(feed(cap, null, 800, 1_000)).toEqual([{ t: 1_000, e: { type: 'failed', phase: 'upright', samples: 2 } }])
    expect(cap.state.phase).toBe('failed')
    expect(feed(cap, base, 1_100, 5_000)).toEqual([])
  })

  it('fails instead of summarizing when the natural phase has too few usable frames', () => {
    const cap = createFrontCalibration(timing)
    feed(cap, base, 0, 1_000) // baseline at 1 s
    feed(cap, base, 1_100, 1_200) // 1 usable sample (1_200), then the user leaves the frame
    expect(feed(cap, null, 1_300, 3_000)).toEqual([{ t: 3_000, e: { type: 'failed', phase: 'natural', samples: 1 } }])
    expect(cap.state.phase).toBe('failed')
  })
})
