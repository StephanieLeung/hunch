import { describe, expect, it } from 'vitest'
import voiceLines from '../../voice/voice-lines.json'
import { computeMetrics, LM, type Landmark } from '../metrics'
import type { Baseline } from '../slouch'
import { makePose, type PoseSpec } from '../test-helpers'
import { ALL_CORRECTION_IDS, ENABLED_STRETCH_IDS, STRETCH_DETECTORS } from './index'
import type { FrameInput } from './types'

// makePose: shoulders at y 0.7, x 0.35 (user's right) and 0.65 (user's left); width 0.3. Ears at y 0.4.
const rest: Baseline = computeMetrics(makePose())!

function frame(spec: PoseSpec): FrameInput {
  const landmarks: Landmark[] = makePose(spec)
  return { landmarks, aspect: 1, metrics: computeMetrics(landmarks, 1), rest }
}

/** earDy that tilts the 0.1-wide ear line by `deg` (+ = user's left ear lower). */
const earTilt = (deg: number) => 0.1 * Math.tan((deg * Math.PI) / 180)
const shoulderTilt = (deg: number) => 0.3 * Math.tan((deg * Math.PI) / 180)

describe('neck_tilt', () => {
  const s = STRETCH_DETECTORS.neck_tilt

  it('is in position when tilted far enough toward the target side', () => {
    expect(s.check(frame({ earDy: earTilt(20) }), 'left')).toMatchObject({ inPosition: true, corrections: [] })
    expect(s.check(frame({ earDy: earTilt(-20) }), 'right').inPosition).toBe(true)
  })

  it('asks for more tilt, or the other side', () => {
    expect(s.check(frame({ earDy: earTilt(8) }), 'left').corrections).toEqual(['neck_tilt.tilt_more'])
    expect(s.check(frame({ earDy: earTilt(20) }), 'right').corrections).toEqual(['neck_tilt.wrong_side'])
  })

  it('fails when the shoulder hikes up to meet the ear', () => {
    const r = s.check(frame({ earDy: earTilt(20), shoulderDy: shoulderTilt(12) }), 'left')
    expect(r.inPosition).toBe(false)
    expect(r.corrections).toEqual(['neck_tilt.shoulders_down'])
  })
})

describe('chest_opener', () => {
  const s = STRETCH_DETECTORS.chest_opener
  // Elbows at shoulder height (wrists hidden behind the head); x positions of the left / right elbow.
  const elbows = (left: number, right: number): PoseSpec => ({
    arms: { left: { elbow: [left, 0.68], wrist: null }, right: { elbow: [right, 0.68], wrist: null } },
  })
  const open = elbows(0.82, 0.18) // spread 0.64 / 0.3 = 2.1 shoulder widths

  it('is in position with elbows up, wide and back', () => {
    const r = s.check(frame(open), null)
    expect(r.inPosition).toBe(true)
    expect(r.corrections).toEqual([])
  })

  it('does not accept half-open elbows', () => {
    expect(s.check(frame(elbows(0.75, 0.25)), null).corrections).toEqual(['chest_opener.elbows_wide']) // 1.67
    expect(s.check(frame(elbows(0.6, 0.4)), null).corrections).toEqual(['chest_opener.elbows_wide']) // forward
  })

  it('fails when one elbow lags behind the other', () => {
    const r = s.check(frame(elbows(0.82, 0.27)), null) // spread ok (1.83) but right elbow barely outside
    expect(r.corrections).toEqual(['chest_opener.elbows_wide'])
  })

  it('asks to draw the elbows back when they sit in front of the shoulders', () => {
    const f = frame(open)
    const landmarks = f.landmarks.map((l, i) => (i === LM.leftElbow || i === LM.rightElbow ? { ...l, z: -0.15 } : l))
    expect(s.check({ ...f, landmarks }, null).corrections).toEqual(['chest_opener.elbows_back'])
  })

  it('asks for hands behind the head first when the arms are down', () => {
    expect(s.check(frame({}), null).corrections[0]).toBe('chest_opener.hands_behind_head')
  })
})

describe('side_reach', () => {
  const s = STRETCH_DETECTORS.side_reach
  // Left arm up (elbow above the ears), head shifted toward the user's right (image left).
  const reach: PoseSpec = { arms: { left: { elbow: [0.62, 0.3], wrist: null } }, noseDx: -0.08 }

  it('is in position with the arm up and a lean to the other side', () => {
    expect(s.check(frame(reach), 'left')).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('asks to raise the arm, then to lean', () => {
    expect(s.check(frame({ noseDx: -0.08 }), 'left').corrections).toEqual(['side_reach.arm_up'])
    expect(s.check(frame({ ...reach, noseDx: 0.08 }), 'left').corrections).toEqual(['side_reach.lean_more'])
  })

  it('counts an arm just past the top of the frame as seen (slightly off-frame points count)', () => {
    const offTop: PoseSpec = { arms: { left: { elbow: [0.62, -0.05, 0.1], wrist: [0.6, -0.2, 0.06] } }, noseDx: -0.08 }
    const r = s.check(frame(offTop), 'left')
    expect(r).toMatchObject({ inPosition: true, corrections: [] })
    expect(r.debug?.armSource).toBe(2)
  })

  it('still counts an arm far beyond the top of the frame, from the estimate', () => {
    const farOff: PoseSpec = { arms: { left: { elbow: [0.62, -0.4, 0.1], wrist: [0.6, -0.6, 0.06] } }, noseDx: -0.08 }
    const r = s.check(frame(farOff), 'left')
    expect(r.inPosition).toBe(true)
    expect(r.debug?.armSource).toBe(1)
  })

  it('does not count an arm hanging out of the bottom of the frame', () => {
    const offBottom: PoseSpec = { arms: { left: { elbow: [0.67, 1.05, 0.1], wrist: [0.67, 1.3, 0.06] } }, noseDx: -0.08 }
    expect(s.check(frame(offBottom), 'left').corrections).toEqual(['side_reach.arm_up'])
  })

  it('counts a visible elbow well above the shoulder, even below the ears', () => {
    // Shoulder at y 0.7, ears at 0.4; elbow at 0.48 = 0.73 shoulder widths up.
    const raised: PoseSpec = { arms: { left: { elbow: [0.68, 0.48], wrist: null } }, noseDx: -0.08 }
    expect(s.check(frame(raised), 'left').inPosition).toBe(true)
  })
})

describe('cross_body', () => {
  const s = STRETCH_DETECTORS.cross_body
  const across = (wrist: [number, number]): PoseSpec => ({ arms: { left: { elbow: [0.5, 0.78], wrist } } })

  it('is in position when the wrist reaches the opposite shoulder at chest height', () => {
    expect(s.check(frame(across([0.33, 0.75])), 'left')).toMatchObject({ inPosition: true, corrections: [] })
  })

  it('asks to bring the arm further across, or higher', () => {
    expect(s.check(frame(across([0.45, 0.75])), 'left').corrections).toEqual(['cross_body.across_more'])
    expect(s.check(frame(across([0.33, 1.0])), 'left').corrections).toEqual(['cross_body.arm_higher'])
  })
})

describe('shoulder_shrug', () => {
  it('reports the shrug height as level', () => {
    const r = STRETCH_DETECTORS.shoulder_shrug.check(frame({ shoulderY: 0.65 }), null)
    expect(r.level).toBeCloseTo(0.05 / 0.3)
    expect(r.inPosition).toBe(true)
  })

  it('reports shoulders drawn back (wider) as axis2', () => {
    const r = STRETCH_DETECTORS.shoulder_shrug.check(frame({ shoulderHalfW: 0.158 }), null)
    expect(r.axis2).toBeCloseTo(0.016 / 0.3)
  })
})

describe('enabled stretches', () => {
  it('cross_body is turned off but its detector still exists', () => {
    expect(ENABLED_STRETCH_IDS).not.toContain('cross_body')
    expect(ENABLED_STRETCH_IDS).toContain('neck_tilt')
    expect(STRETCH_DETECTORS.cross_body).toBeDefined()
  })
})

describe('correction voice lines', () => {
  it('every correction ID has a line in voice-lines.json', () => {
    const missing = ALL_CORRECTION_IDS.filter((id) => !(id in voiceLines))
    expect(missing).toEqual([])
  })

  it('correction IDs follow <stretchId>.<problem>', () => {
    for (const [id, s] of Object.entries(STRETCH_DETECTORS)) {
      for (const c of s.correctionIds) expect(c).toMatch(new RegExp(`^${id}\\.[a-z0-9_]+$`))
    }
  })
})
