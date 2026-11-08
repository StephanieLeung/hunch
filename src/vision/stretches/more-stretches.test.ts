import { describe, expect, it } from 'vitest'
import { computeMetrics, headYawDeg, LM, type Landmark } from '../metrics'
import type { Baseline } from '../slouch'
import { makePose, type PoseSpec } from '../test-helpers'
import { STRETCH_DETECTORS } from './index'
import { elbowAngleDeg } from './wrist-prayer'
import type { FrameInput } from './types'

// makePose: shoulders at y 0.7, x 0.35 / 0.65 (width 0.3); ears at y 0.4, x 0.45 / 0.55; nose (0.5, 0.42).
const rest: Baseline = computeMetrics(makePose())!

function frame(spec: PoseSpec, edit?: (lms: Landmark[]) => void): FrameInput {
  const landmarks = makePose(spec)
  edit?.(landmarks)
  return { landmarks, aspect: 1, metrics: computeMetrics(landmarks, 1), rest }
}

describe('slightly off-frame points (all stretches)', () => {
  const tip = (x: number, y: number, visibility: number) => (lms: Landmark[]) => {
    lms[LM.leftWrist] = { x, y, z: 0, visibility }
  }
  const s = STRETCH_DETECTORS.wrist_prayer

  it('uses a low-visibility point just outside the frame', () => {
    // Prayer hands lowered past the bottom edge: wrists estimated at y 1.05.
    const spec: PoseSpec = {
      shoulderY: 0.55,
      arms: { left: { elbow: [0.75, 0.9], wrist: [0.51, 1.05, 0.1] }, right: { elbow: [0.25, 0.9], wrist: [0.49, 1.05, 0.1] } },
    }
    expect(s.check(frame(spec), null).inPosition).toBe(true)
  })

  it('ignores points far outside the frame, and hidden points inside it', () => {
    const base: PoseSpec = { arms: { right: { elbow: [0.25, 0.9], wrist: [0.49, 0.85] } } }
    expect(s.check(frame(base, tip(0.51, 1.5, 0.1)), null)).toEqual({ inPosition: false, corrections: [] }) // too far
    expect(s.check(frame(base, tip(0.51, 0.85, 0.1)), null)).toEqual({ inPosition: false, corrections: [] }) // hidden
  })
})

describe('headYawDeg', () => {
  it('is 0 facing the camera and tan⁻¹((dr − dl)/(dr + dl)) when turned', () => {
    const ears = { left: { x: 0.55, y: 0.4 }, right: { x: 0.45, y: 0.4 } }
    expect(headYawDeg(ears.left, ears.right, { x: 0.5, y: 0.42 })).toBeCloseTo(0)
    expect(headYawDeg(ears.left, ears.right, { x: 0.55, y: 0.42 })).toBeCloseTo(45) // nose at the left ear
    expect(headYawDeg(ears.left, ears.right, { x: 0.45, y: 0.42 })).toBeCloseTo(-45)
    expect(rest.headYaw).toBeCloseTo(0)
  })
})

describe('neck_rotation', () => {
  const s = STRETCH_DETECTORS.neck_rotation

  it('is in position looking over the target shoulder', () => {
    expect(s.check(frame({ noseDx: 0.05 }), 'left')).toMatchObject({ inPosition: true, corrections: [] })
    expect(s.check(frame({ noseDx: -0.05 }), 'right').inPosition).toBe(true)
  })

  it('asks to turn further, or the other way', () => {
    expect(s.check(frame({ noseDx: 0.01 }), 'left').corrections).toEqual(['neck_rotation.turn_more'])
    expect(s.check(frame({ noseDx: 0.022 }), 'left').corrections).toEqual(['neck_rotation.turn_more']) // ~24°: under 35
    expect(s.check(frame({ noseDx: 0.05 }), 'right').corrections).toEqual(['neck_rotation.wrong_side'])
  })

  it('fails when the torso twists instead of the neck', () => {
    const r = s.check(frame({ noseDx: 0.05, shoulderHalfW: 0.12 }), 'left') // shoulders 20% narrower
    expect(r.inPosition).toBe(false)
    expect(r.corrections).toEqual(['neck_rotation.shoulders_still'])
  })

  it('still reads the turn when the far ear is hidden (uses its estimate)', () => {
    const f = frame({ noseDx: 0.05 }, (lms) => {
      lms[LM.leftEar] = { ...lms[LM.leftEar], visibility: 0.1 } // turning left hides the left ear
    })
    expect(s.check(f, 'left').inPosition).toBe(true)
  })
})

describe('wrist_prayer', () => {
  const s = STRETCH_DETECTORS.wrist_prayer
  // Palms together at mid-chest, elbows out to the sides.
  const prayer = (overrides: Partial<Record<'lw' | 'rw' | 'le' | 're', [number, number]>> = {}): PoseSpec => ({
    arms: {
      left: { elbow: overrides.le ?? [0.75, 0.9], wrist: overrides.lw ?? [0.51, 0.85] },
      right: { elbow: overrides.re ?? [0.25, 0.9], wrist: overrides.rw ?? [0.49, 0.85] },
    },
  })

  it('is in position with palms together at chest height and elbows out', () => {
    expect(s.check(frame(prayer()), null)).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('asks for hands together, lower, and elbows out', () => {
    expect(s.check(frame(prayer({ lw: [0.62, 0.95], rw: [0.38, 0.95] })), null).corrections).toEqual([
      'wrist_prayer.hands_together',
    ])
    expect(s.check(frame(prayer({ lw: [0.51, 0.68], rw: [0.49, 0.68] })), null).corrections).toEqual([
      'wrist_prayer.hands_lower',
    ])
    expect(s.check(frame(prayer({ le: [0.55, 0.95], re: [0.45, 0.95], lw: [0.51, 1.05], rw: [0.49, 1.05] })), null).corrections).toEqual([
      'wrist_prayer.elbows_out',
    ])
  })

  it('counts the hands as together when the fingertips touch, even with the wrists apart', () => {
    const f = frame(prayer({ lw: [0.6, 0.85], rw: [0.4, 0.85] }), (lms) => {
      lms[LM.leftIndex] = { x: 0.505, y: 0.7, z: 0, visibility: 0.9 }
      lms[LM.rightIndex] = { x: 0.495, y: 0.7, z: 0, visibility: 0.9 }
    })
    expect(s.check(f, null)).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('measures the elbow angle between upper arm and forearm', () => {
    const elbow = { x: 0, y: 0 }
    expect(elbowAngleDeg({ x: 0, y: -1 }, elbow, { x: 1, y: 0 })).toBeCloseTo(90)
    expect(elbowAngleDeg({ x: 0, y: -1 }, elbow, { x: 0, y: 1 })).toBeCloseTo(180)
    expect(elbowAngleDeg({ x: 0, y: -1 }, elbow, { x: 0.1, y: -1 })).toBeLessThan(10)
    expect(elbowAngleDeg(null, elbow, { x: 1, y: 0 })).toBeNaN()
  })

  it('asks to lower the hands by elbow angle, not height: palms by the chin fold the arms', () => {
    const r = s.check(frame(prayer({ lw: [0.51, 0.68], rw: [0.49, 0.68] })), null)
    expect(r.corrections).toEqual(['wrist_prayer.hands_lower'])
    expect(r.debug?.elbowAngle).toBeLessThan(45)
    expect(s.check(frame(prayer()), null).debug?.elbowAngle).toBeGreaterThan(45) // mid-chest passes
  })

  it('accepts hands lowered well down the chest (the deeper stretch)', () => {
    // 1.67 shoulder widths below the shoulder line: failed at the old 1.3 limit.
    expect(s.check(frame(prayer({ lw: [0.51, 1.2], rw: [0.49, 1.2] })), null).corrections).not.toContain(
      'wrist_prayer.hands_higher',
    )
  })

  it('asks for fingers up when the fingertips point down', () => {
    const f = frame(prayer(), (lms) => {
      lms[LM.leftIndex] = { x: 0.51, y: 0.95, z: 0, visibility: 0.9 }
    })
    expect(s.check(f, null).corrections).toEqual(['wrist_prayer.fingers_up'])
  })
})

describe('upper_back_round', () => {
  const s = STRETCH_DETECTORS.upper_back_round
  const clasped = (wristY = 0.7, shoulderHalfW = 0.15): PoseSpec => ({
    shoulderHalfW,
    arms: { left: { elbow: [0.6, 0.75], wrist: [0.51, wristY] }, right: { elbow: [0.4, 0.75], wrist: [0.49, wristY] } },
  })

  it('is in position with hands clasped in front and the shoulders drawn forward', () => {
    expect(s.check(frame(clasped(0.7, 0.135)), null)).toMatchObject({ inPosition: true, corrections: [] }) // 10% narrower
  })

  it('asks to round more when the back stays flat', () => {
    expect(s.check(frame(clasped()), null).corrections).toEqual(['upper_back_round.round_more'])
  })

  it('also counts the head dropping as rounding', () => {
    expect(s.check(frame({ ...clasped(), earY: 0.46 }), null).inPosition).toBe(true) // neck 20% shorter
  })

  it('asks for the hands at shoulder height', () => {
    expect(s.check(frame(clasped(0.95, 0.135)), null).corrections).toEqual(['upper_back_round.hands_up'])
  })
})

describe('triceps_overhead', () => {
  const s = STRETCH_DETECTORS.triceps_overhead
  /** Left elbow raised; by default the right hand holds it (wrist just above-beside the elbow). */
  const arm = (
    elbow: [number, number, number?] | null,
    wrist: [number, number] | null,
    hold = true,
  ): PoseSpec => ({
    arms: {
      left: { elbow, wrist },
      ...(hold && elbow
        ? { right: { elbow: [0.42, 0.45] as [number, number], wrist: [elbow[0] + 0.02, elbow[1] + 0.03, elbow[2]] as [number, number, number?] } }
        : {}),
    },
  })

  it('counts an elbow raised above its shoulder, even below the ears', () => {
    // Elbow 0.5 shoulder widths above its shoulder; both wrists hidden behind the head.
    const spec: PoseSpec = {
      arms: {
        left: { elbow: [0.6, 0.55], wrist: [0.52, 0.45, 0.1] },
        right: { elbow: [0.4, 0.75], wrist: [0.48, 0.45, 0.1] },
      },
    }
    expect(s.check(frame(spec), 'left')).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('accounts for both hands behind the head: the hold counts even when the hand is not on the elbow', () => {
    // The other hand is hidden behind the head, over 0.9 shoulder widths from the elbow.
    const spec: PoseSpec = {
      arms: {
        left: { elbow: [0.66, 0.5], wrist: [0.55, 0.45, 0.1] },
        right: { elbow: [0.3, 0.75], wrist: [0.36, 0.45, 0.1] },
      },
    }
    const r = s.check(frame(spec), 'left')
    expect(r).toMatchObject({ inPosition: true, corrections: [] })
    expect(r.debug?.behindHead).toBe(1)
  })

  it('does not mistake the chest opener (hands behind head, elbows wide at shoulder height) for it', () => {
    const spec: PoseSpec = {
      arms: {
        left: { elbow: [0.82, 0.68], wrist: [0.53, 0.42, 0.1] },
        right: { elbow: [0.18, 0.68], wrist: [0.47, 0.42, 0.1] },
      },
    }
    expect(s.check(frame(spec), 'left').corrections).toEqual(['triceps_overhead.elbow_up'])
  })

  it('asks the other hand to hold the elbow', () => {
    expect(s.check(frame(arm([0.58, 0.3], null, false)), 'left').corrections).toEqual(['triceps_overhead.hold_elbow'])
  })

  it('is in position with the elbow up and the hand hidden behind the head', () => {
    expect(s.check(frame(arm([0.58, 0.3], null)), 'left')).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('accepts a visible hand dropped behind the head', () => {
    expect(s.check(frame(arm([0.58, 0.3], [0.52, 0.42])), 'left').inPosition).toBe(true)
  })

  it('counts an elbow that left the top of the frame', () => {
    expect(s.check(frame(arm([0.58, -0.05, 0.1], null)), 'left').inPosition).toBe(true)
  })

  it('does not require the hand behind the head (a visible hand above the elbow still counts)', () => {
    expect(s.check(frame(arm([0.58, 0.3], [0.6, 0.15])), 'left')).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('asks for the elbow up, or in (only when it points far out)', () => {
    expect(s.check(frame({}), 'left').corrections).toEqual(['triceps_overhead.elbow_up'])
    expect(s.check(frame(arm([0.85, 0.35], null)), 'left').inPosition).toBe(true) // 1.17 out: allowed now
    expect(s.check(frame(arm([0.9, 0.35], null)), 'left').corrections).toEqual(['triceps_overhead.elbow_in']) // 1.33
  })
})
