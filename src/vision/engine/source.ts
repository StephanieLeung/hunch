/**
 * Frame sources: where the engine's PoseFrames come from.
 *
 * The camera source owns a <video> element, the webcam stream and the MediaPipe
 * detection loop. Tests use a fake source (see createManualSource) that pushes
 * synthetic frames, so the engine and its tasks run without a camera.
 *
 * Privacy: video never leaves this module; only landmark numbers do.
 */

import { VISION } from '../config'
import {
  loadPoseLandmarker,
  startCamera,
  startPoseLoop,
  stopCamera,
  type Delegate,
  type LoopDriver,
  type PoseFrame,
} from '../pose'
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { createEmitter, type Listener, type Unsubscribe } from './emitter'

export interface FrameSourceInfo {
  /** Which MediaPipe delegate is running; null for non-camera sources. */
  delegate: Delegate | null
}

export interface FrameSource {
  /** Starts producing frames. Safe to call again while starting or running. */
  start(): Promise<FrameSourceInfo>
  stop(): void
  readonly running: boolean
  subscribe(listener: Listener<PoseFrame>): Unsubscribe
  /** Caps the detection rate. Applies immediately if running. */
  setMaxFps(fps: number): void
  /**
   * Re-attaches the detection loop. Call after the video element moves to another
   * document (e.g. into a Picture-in-Picture window), whose frame callbacks it needs.
   */
  restart(): void
  /** The <video> element to display, or null for sources without one. */
  readonly video: HTMLVideoElement | null
}

function createVideoElement(): HTMLVideoElement {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.autoplay = true
  return video
}

export interface CameraSourceOptions {
  /**
   * What paces detection (see LoopDriver in pose.ts). Default `video`. Work mode uses `window`
   * because its video is hidden behind the PiP widget.
   */
  driver?: LoopDriver
}

/** Webcam + MediaPipe Pose Landmarker (self-hosted model, GPU with CPU fallback). */
export function createCameraSource({ driver = 'video' }: CameraSourceOptions = {}): FrameSource {
  const frames = createEmitter<PoseFrame>('vision:source')
  let video: HTMLVideoElement | null = null
  let stream: MediaStream | null = null
  let landmarker: PoseLandmarker | null = null
  let stopLoop: (() => void) | null = null
  let maxFps: number = VISION.maxFps
  let starting: Promise<FrameSourceInfo> | null = null
  /** The generation `starting` belongs to: after a stop(), a new start() must not reuse it. */
  let startingGen = -1
  let info: FrameSourceInfo = { delegate: null }
  /** Bumped by stop(), so a start() still in flight knows it was cancelled. */
  let generation = 0

  const getVideo = () => (video ??= createVideoElement())

  function runLoop() {
    stopLoop?.()
    stopLoop = null
    if (!video || !landmarker || !stream) return
    // Moving a media element between documents can pause it.
    video.play().catch(() => {})
    stopLoop = startPoseLoop(video, landmarker, frames.emit, { maxFps, driver })
  }

  return {
    start() {
      if (stream) return Promise.resolve(info)
      // Reuse a start in flight, unless stop() cancelled it: that one ends with the camera off.
      if (starting && startingGen === generation) return starting
      const gen = generation
      startingGen = gen
      const attempt: Promise<FrameSourceInfo> = (async () => {
        const camera = startCamera(getVideo(), () => gen === generation)
        try {
          const [loaded, s] = await Promise.all([loadPoseLandmarker(), camera])
          // stop() was called while the camera opened or the model loaded (e.g. the page
          // unmounted): turn the camera back off. (`s` is null if it was cancelled before it opened.)
          if (gen !== generation || !s) {
            stopCamera(s)
            // Only if a newer start() hasn't already put its own stream on the video.
            if (video && video.srcObject === s) video.srcObject = null
            return info
          }
          stream = s
          landmarker = loaded.landmarker
          info = { delegate: loaded.delegate }
          runLoop()
          return info
        } catch (err) {
          // The camera may have started even though the model failed: turn it back off.
          camera.then(stopCamera, () => {})
          throw err
        } finally {
          // Unless a newer start() has replaced this one.
          if (startingGen === gen) starting = null
        }
      })()
      starting = attempt
      return attempt
    },
    stop() {
      generation++
      stopLoop?.()
      stopLoop = null
      stopCamera(stream)
      stream = null
      if (video) video.srcObject = null
    },
    get running() {
      return stream !== null
    },
    subscribe: frames.on,
    setMaxFps(fps) {
      if (fps === maxFps) return
      maxFps = fps
      if (stream) runLoop()
    },
    restart: runLoop,
    get video() {
      return getVideo()
    },
  }
}

/** A source you push frames into by hand. For tests and replaying recorded fixtures. */
export interface ManualSource extends FrameSource {
  push(frame: PoseFrame): void
  readonly maxFps: number
}

export function createManualSource(): ManualSource {
  const frames = createEmitter<PoseFrame>('vision:manual')
  let running = false
  let maxFps: number = VISION.maxFps
  return {
    async start() {
      running = true
      return { delegate: null }
    },
    stop() {
      running = false
    },
    get running() {
      return running
    },
    subscribe: frames.on,
    setMaxFps(fps) {
      maxFps = fps
    },
    restart() {},
    video: null,
    push(frame) {
      if (running) frames.emit(frame)
    },
    get maxFps() {
      return maxFps
    },
  }
}
