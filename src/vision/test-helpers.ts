/** Synthetic landmark builders for vision unit tests. */

import { LM, type Landmark } from './metrics'

export interface PoseSpec {
  /** Shoulder y (normalized). */
  shoulderY?: number
  /** Ear y (normalized). */
  earY?: number
  /** Half the shoulder width in normalized x. */
  shoulderHalfW?: number
  /** Half the ear-to-ear distance in normalized x. */
  earHalfW?: number
  /** Extra y added to the image-right shoulder / ear (tilt). */
  shoulderDy?: number
  earDy?: number
  /** Shift the nose sideways (image x). */
  noseDx?: number
  visibility?: number
  /** Override arm landmarks (image coords). Default: arms hanging down at the sides. `null` = not visible. */
  arms?: Partial<Record<'left' | 'right', ArmSpec>>
}

/** Image x, y and optional visibility (default: the pose's visibility). */
export type XY = [x: number, y: number, visibility?: number]

export interface ArmSpec {
  elbow?: XY | null
  wrist?: XY | null
}

/** An upright, front-facing upper body centred in the frame. */
export function makePose(spec: PoseSpec = {}): Landmark[] {
  const {
    shoulderY = 0.7,
    earY = 0.4,
    shoulderHalfW = 0.15,
    earHalfW = 0.05,
    shoulderDy = 0,
    earDy = 0,
    noseDx = 0,
    visibility = 0.99,
    arms = {},
  } = spec
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.01 })) // unused points: unseen
  const set = (i: number, x: number, y: number, vis = visibility) => (lms[i] = { x, y, z: 0, visibility: vis })
  // Unmirrored camera image: the subject's LEFT side appears on the image RIGHT.
  set(LM.leftShoulder, 0.5 + shoulderHalfW, shoulderY + shoulderDy)
  set(LM.rightShoulder, 0.5 - shoulderHalfW, shoulderY)
  set(LM.leftEar, 0.5 + earHalfW, earY + earDy)
  set(LM.rightEar, 0.5 - earHalfW, earY)
  set(LM.nose, 0.5 + noseDx, earY + 0.02)

  const hidden = (i: number) => (lms[i] = { x: 0.5, y: 0.5, z: 0, visibility: 0.01 })
  for (const side of ['left', 'right'] as const) {
    // Arms hanging down: elbow and wrist below the shoulder, just outside it.
    const sign = side === 'left' ? 1 : -1
    const sx = 0.5 + sign * (shoulderHalfW + 0.02)
    const defaults: Required<ArmSpec> = { elbow: [sx, shoulderY + 0.15], wrist: [sx, shoulderY + 0.28] }
    const arm = { ...defaults, ...arms[side] }
    const [ei, wi] = side === 'left' ? [LM.leftElbow, LM.leftWrist] : [LM.rightElbow, LM.rightWrist]
    if (arm.elbow) set(ei, ...arm.elbow)
    else hidden(ei)
    if (arm.wrist) set(wi, ...arm.wrist)
    else hidden(wi)
  }
  return lms
}
