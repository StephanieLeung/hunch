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
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }))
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

export interface SidePoseSpec {
  /** +1 = facing the image's right, −1 = its left. */
  facing?: 1 | -1
  /** Which of the user's sides faces the camera. */
  nearSide?: 'left' | 'right'
  /** Near shoulder position. */
  shoulderX?: number
  shoulderY?: number
  /** Vertical shoulder → ear distance. */
  earHeight?: number
  /** How far the ear sits in FRONT of the shoulder (toward the face). 0 = straight above. */
  earForward?: number
  /** Nose position relative to the ear: forward and down. */
  noseForward?: number
  noseDrop?: number
  /** Horizontal offset of the far shoulder behind the near one (side-on they nearly overlap). */
  farShoulderOffset?: number
  nearVisibility?: number
  farVisibility?: number
}

/** A seated side profile: near ear + shoulder visible, far side mostly hidden behind them. */
export function makeSidePose(spec: SidePoseSpec = {}): Landmark[] {
  const {
    facing = 1,
    nearSide = 'left',
    shoulderX = 0.5,
    shoulderY = 0.7,
    earHeight = 0.3,
    earForward = 0,
    noseForward = 0.06,
    noseDrop = 0.02,
    farShoulderOffset = 0.03,
    nearVisibility = 0.95,
    farVisibility = 0.2,
  } = spec
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.05 }))
  const set = (i: number, x: number, y: number, visibility: number) => (lms[i] = { x, y, z: 0, visibility })
  const near = nearSide === 'left' ? { ear: LM.leftEar, shoulder: LM.leftShoulder, eye: LM.leftEye } : { ear: LM.rightEar, shoulder: LM.rightShoulder, eye: LM.rightEye }
  const far = nearSide === 'left' ? { ear: LM.rightEar, shoulder: LM.rightShoulder, eye: LM.rightEye } : { ear: LM.leftEar, shoulder: LM.leftShoulder, eye: LM.leftEye }

  const earX = shoulderX + facing * earForward
  const earY = shoulderY - earHeight
  set(near.shoulder, shoulderX, shoulderY, nearVisibility)
  set(near.ear, earX, earY, nearVisibility)
  set(LM.nose, earX + facing * noseForward, earY + noseDrop, nearVisibility)
  set(near.eye, earX + facing * noseForward * 0.7, earY - 0.01, nearVisibility)
  set(far.shoulder, shoulderX - facing * farShoulderOffset, shoulderY, farVisibility)
  set(far.ear, earX - facing * 0.01, earY, farVisibility)
  set(far.eye, earX + facing * noseForward * 0.6, earY - 0.01, farVisibility)
  return lms
}
