import { describe, expect, it } from 'vitest'
import type { PostureMetrics } from './metrics'
import { createMetricsSmoother, emaAlpha } from './smoothing'

const m = (v: number): PostureMetrics => ({
  neckRatio: v,
  headSizeRatio: v,
  shoulderTilt: v,
  headTilt: v,
  shoulderY: v,
  earY: v,
  noseX: v,
  headYaw: v,
  shoulderWidth: v,
})

describe('emaAlpha', () => {
  it('handles edge cases', () => {
    expect(emaAlpha(0, 400)).toBe(0)
    expect(emaAlpha(10, 0)).toBe(1)
  })
})

describe('createMetricsSmoother', () => {
  it('starts at the first value and converges on a step', () => {
    const s = createMetricsSmoother(400)
    expect(s.update(m(0), 0).neckRatio).toBe(0)
    let out = 0
    for (let t = 33; t <= 2000; t += 33) out = s.update(m(1), t).neckRatio
    expect(out).toBeGreaterThan(0.98)
  })

  it('gives the same result at 15 fps and 30 fps', () => {
    const run = (dt: number) => {
      const s = createMetricsSmoother(400)
      s.update(m(0), 0)
      let out = 0
      for (let t = dt; t <= 400 + 1e-9; t += dt) out = s.update(m(1), t).neckRatio
      return out
    }
    expect(run(1000 / 15)).toBeCloseTo(run(1000 / 30), 2)
    expect(run(1000 / 30)).toBeCloseTo(1 - Math.exp(-1), 2) // one time constant
  })

  it('restarts after a long gap', () => {
    const s = createMetricsSmoother(400)
    s.update(m(0), 0)
    expect(s.update(m(5), 10_000).neckRatio).toBe(5)
  })
})
