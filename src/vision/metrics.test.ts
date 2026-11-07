import { describe, expect, it } from 'vitest'
import { computeMetrics, lineAngleDeg, LM } from './metrics'
import { makePose } from './test-helpers'

describe('computeMetrics', () => {
  it('computes ratios normalized by shoulder width', () => {
    const m = computeMetrics(makePose())!
    expect(m.shoulderWidth).toBeCloseTo(0.3)
    expect(m.neckRatio).toBeCloseTo(0.3 / 0.3) // (0.7 - 0.4) / 0.3
    expect(m.headSizeRatio).toBeCloseTo(0.1 / 0.3)
    expect(m.shoulderTilt).toBeCloseTo(0)
    expect(m.headTilt).toBeCloseTo(0)
  })

  it('applies the aspect correction to x', () => {
    const m = computeMetrics(makePose(), 4 / 3)!
    expect(m.shoulderWidth).toBeCloseTo(0.4)
    expect(m.neckRatio).toBeCloseTo(0.3 / 0.4)
    // A ratio of two horizontal distances is unaffected by aspect.
    expect(m.headSizeRatio).toBeCloseTo(0.1 / 0.3)
  })

  it('is invariant to distance from the camera (uniform scale)', () => {
    const near = computeMetrics(makePose({ shoulderY: 0.8, earY: 0.2, shoulderHalfW: 0.3, earHalfW: 0.1 }))!
    const far = computeMetrics(makePose({ shoulderY: 0.65, earY: 0.5, shoulderHalfW: 0.075, earHalfW: 0.025 }))!
    expect(near.neckRatio).toBeCloseTo(far.neckRatio)
    expect(near.headSizeRatio).toBeCloseTo(far.headSizeRatio)
  })

  it('neckRatio drops when the head drops toward the shoulders', () => {
    const up = computeMetrics(makePose())!
    const down = computeMetrics(makePose({ earY: 0.5 }))!
    expect(down.neckRatio).toBeLessThan(up.neckRatio)
  })

  it('reports tilt in degrees, + when the image-right side is lower', () => {
    const m = computeMetrics(makePose({ shoulderDy: 0.3 * Math.tan(Math.PI / 18) }))! // 10°
    expect(m.shoulderTilt).toBeCloseTo(10, 1)
    const h = computeMetrics(makePose({ earDy: -0.1 * Math.tan(Math.PI / 12) }))! // -15°
    expect(h.headTilt).toBeCloseTo(-15, 1)
  })

  it('returns null when a key landmark has low visibility', () => {
    const lms = makePose()
    lms[LM.leftEar] = { ...lms[LM.leftEar], visibility: 0.2 }
    expect(computeMetrics(lms)).toBeNull()
  })
})

describe('lineAngleDeg', () => {
  it('does not depend on point order', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 1, y: 0.2 }
    expect(lineAngleDeg(a, b)).toBeCloseTo(lineAngleDeg(b, a))
  })
})
