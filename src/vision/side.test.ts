import { describe, expect, it } from 'vitest'
import { computeSideMetrics, detectSideView, sideBaselineFromSamples, summarizeSide, type SideMetrics } from './side'
import { makePose, makeSidePose } from './test-helpers'

// makeSidePose: near shoulder at (0.5, 0.7), ear 0.3 above it.
const forwardDeg = (earForward: number) => (Math.atan2(0.3, earForward) * 180) / Math.PI

describe('detectSideView', () => {
  it('is not sideways when facing the camera', () => {
    const view = detectSideView(makePose())! // shoulders 0.3 apart, ears 0.3 above: spread 1.0
    expect(view.spread).toBeCloseTo(1)
    expect(view.sideways).toBe(false)
  })

  it('is sideways side-on, and finds the near side and facing direction', () => {
    expect(detectSideView(makeSidePose({ facing: 1, nearSide: 'left' }))).toMatchObject({
      nearSide: 'left',
      facing: 1,
      sideways: true,
    })
    expect(detectSideView(makeSidePose({ facing: -1, nearSide: 'right' }))).toMatchObject({
      nearSide: 'right',
      facing: -1,
      sideways: true,
    })
  })

  it('returns null when the near ear or shoulder is hidden', () => {
    expect(detectSideView(makeSidePose({ nearVisibility: 0.2 }))).toBeNull()
  })
})

describe('computeSideMetrics', () => {
  it('reads 90° CVA with the ear straight above the shoulder', () => {
    expect(computeSideMetrics(makeSidePose())!.cva).toBeCloseTo(90)
  })

  it('reads a smaller CVA as the head moves forward, whichever way the user faces', () => {
    const right = computeSideMetrics(makeSidePose({ facing: 1, earForward: 0.1 }))!
    const left = computeSideMetrics(makeSidePose({ facing: -1, nearSide: 'right', earForward: 0.1 }))!
    expect(right.cva).toBeCloseTo(forwardDeg(0.1)) // ~71.6°
    expect(left.cva).toBeCloseTo(right.cva)
  })

  it('reads a larger head pitch when looking down', () => {
    const level = computeSideMetrics(makeSidePose({ noseDrop: 0 }))!
    const down = computeSideMetrics(makeSidePose({ noseDrop: 0.04 }))!
    expect(level.headPitch).toBeCloseTo(0)
    expect(down.headPitch).toBeGreaterThan(30)
  })
})

describe('side summary', () => {
  const at = (earForward: number, noseDrop = 0.02) => computeSideMetrics(makeSidePose({ earForward, noseDrop }))!
  const upright: SideMetrics[] = Array.from({ length: 15 }, () => at(0))
  const relaxed: SideMetrics[] = Array.from({ length: 15 }, () => at(0.1, 0.05))

  it('needs enough samples for a baseline', () => {
    expect(sideBaselineFromSamples(upright.slice(0, 3), 15)).toBeNull()
  })

  it('reports how far the head drops forward when relaxed', () => {
    const baseline = sideBaselineFromSamples(upright, 15)!
    const s = summarizeSide(relaxed, baseline, 5)
    expect(s.uprightCva).toBeCloseTo(90)
    expect(s.cvaDrop).toBeCloseTo(90 - forwardDeg(0.1)) // ~18.4°
    expect(s.headPitchChange).toBeGreaterThan(0)
    expect(s.forwardHeadFraction).toBe(1)
  })
})
