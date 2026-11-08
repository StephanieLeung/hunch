/**
 * MediaPipe Pose Landmarker (lite, VIDEO mode) + camera + detection loop.
 *
 * Privacy: frames are processed in-browser only. Nothing here sends video
 * anywhere; only landmark numbers leave this module.
 *
 * Background-safe loop: driven by the video element's own
 * requestVideoFrameCallback (or its window's rAF), so moving the <video> into
 * a Document Picture-in-Picture window keeps detection running while the main
 * tab is hidden.
 */

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { VISION } from './config'
import type { Landmark } from './metrics'

export type Delegate = 'GPU' | 'CPU'

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  delegate: Delegate
}

let landmarkerPromise: Promise<LoadedLandmarker> | null = null

async function createLandmarker(delegate: Delegate): Promise<LoadedLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(VISION.assets.wasmBase)
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: VISION.assets.poseModel, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  })
  return { landmarker, delegate }
}

/** Singleton: the model loads once per page. Falls back to CPU if GPU fails. */
export function loadPoseLandmarker(): Promise<LoadedLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createLandmarker('GPU').catch((err) => {
      console.warn('[pose] GPU delegate failed, falling back to CPU', err)
      return createLandmarker('CPU')
    })
    landmarkerPromise.catch(() => {
      landmarkerPromise = null // allow a retry
    })
  }
  return landmarkerPromise
}

/**
 * Opens the webcam onto `video`. `isCurrent` is checked once the camera opens: a start that was
 * cancelled meanwhile (a newer start may own the video by now) turns its camera off, leaves the
 * video alone and resolves null.
 */
export async function startCamera(
  video: HTMLVideoElement,
  isCurrent: () => boolean = () => true,
): Promise<MediaStream | null> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: VISION.camera.width },
      height: { ideal: VISION.camera.height },
      facingMode: 'user',
    },
    audio: false,
  })
  if (!isCurrent()) {
    stopCamera(stream)
    return null
  }
  video.srcObject = stream
  video.muted = true
  video.playsInline = true
  try {
    await video.play()
  } catch (err) {
    // The caller never gets the stream on failure, so turn the camera back off here.
    stopCamera(stream)
    // Only if a newer start hasn't already put its own stream on the video (clearing it would
    // abort that start's play() too).
    if (video.srcObject === stream) video.srcObject = null
    throw err
  }
  return stream
}

export function stopCamera(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop())
}

export interface PoseFrame {
  /** null when no person was detected. */
  landmarks: Landmark[] | null
  /** performance.now() at detection. */
  timestampMs: number
  /** video width / height, for aspect-correcting x. */
  aspect: number
  /** Smoothed detection rate. */
  fps: number
}

/**
 * What paces the detection loop:
 * - `video`: the video's requestVideoFrameCallback (one tick per new camera frame). Needs the
 *   video to be shown.
 * - `window`: the video's window's requestAnimationFrame. Use it when the video sits hidden in
 *   a visible window (work mode's PiP widget): that window keeps animating, and detection
 *   reads the playing video whether or not it's drawn.
 */
export type LoopDriver = 'video' | 'window'

export interface PoseLoopOptions {
  maxFps?: number
  driver?: LoopDriver
}

/**
 * Runs detection on each new video frame until the returned stop function is
 * called. Capped at `maxFps` (default VISION.maxFps; work mode passes
 * VISION.workModeMaxFps).
 */
export function startPoseLoop(
  video: HTMLVideoElement,
  landmarker: PoseLandmarker,
  onFrame: (frame: PoseFrame) => void,
  { maxFps = VISION.maxFps, driver = 'video' }: PoseLoopOptions = {},
): () => void {
  let stopped = false
  let lastTs = 0
  let fps = 0
  let cancelPending: (() => void) | null = null
  const minInterval = 1000 / maxFps

  // Use the video's own window so the loop follows the element into a PiP window.
  const schedule = () => {
    if (driver === 'video' && typeof video.requestVideoFrameCallback === 'function') {
      const id = video.requestVideoFrameCallback(tick)
      cancelPending = () => video.cancelVideoFrameCallback(id)
    } else {
      const win = video.ownerDocument.defaultView ?? window
      const id = win.requestAnimationFrame(tick)
      cancelPending = () => win.cancelAnimationFrame(id)
    }
  }

  function tick() {
    if (stopped) return
    schedule()
    const now = performance.now()
    if (now - lastTs < minInterval * 0.9) return
    if (video.readyState < 2 || video.videoWidth === 0) return

    if (lastTs) {
      const inst = 1000 / (now - lastTs)
      fps = fps ? fps * 0.9 + inst * 0.1 : inst
    }
    lastTs = now

    let landmarks: Landmark[] | null
    try {
      landmarks = landmarker.detectForVideo(video, now).landmarks[0] ?? null
    } catch (err) {
      console.error('[pose] detection failed', err)
      return
    }
    onFrame({ landmarks, timestampMs: now, aspect: video.videoWidth / video.videoHeight, fps })
  }

  schedule()
  return () => {
    stopped = true
    cancelPending?.()
    cancelPending = null
  }
}
