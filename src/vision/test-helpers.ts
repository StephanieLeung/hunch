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
  visibility?: number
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
    visibility = 0.99,
  } = spec
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }))
  const set = (i: number, x: number, y: number) => (lms[i] = { x, y, z: 0, visibility })
  // Unmirrored camera image: the subject's LEFT side appears on the image RIGHT.
  set(LM.leftShoulder, 0.5 + shoulderHalfW, shoulderY + shoulderDy)
  set(LM.rightShoulder, 0.5 - shoulderHalfW, shoulderY)
  set(LM.leftEar, 0.5 + earHalfW, earY + earDy)
  set(LM.rightEar, 0.5 - earHalfW, earY)
  set(LM.nose, 0.5, earY + 0.02)
  return lms
}
