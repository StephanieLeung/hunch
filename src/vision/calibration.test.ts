import { describe, expect, it } from 'vitest'
import { baselineFromSamples, median, summarizeDrift } from './calibration'
import type { PostureMetrics } from './metrics'

const base: PostureMetrics = { neckRatio: 1, headSizeRatio: 0.33, shoulderTilt: 0, headTilt: 0, shoulderWidth: 0.3 }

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
})
