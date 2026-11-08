/**
 * The engine's display: a self-contained element with the <video> and a skeleton
 * canvas on top. Built with plain DOM (no React, inline styles), so it can move
 * anywhere, including into a Picture-in-Picture window, without React losing track.
 */

import { drawSkeleton } from '../DebugOverlay'
import type { Landmark } from '../metrics'

export const SKELETON_COLORS = {
  default: '#22d3ee',
  inPosition: '#22c55e',
  outOfPosition: '#f97316',
} as const

export interface ViewOptions {
  /** Draw the skeleton over the video. */
  skeleton: boolean
  /** Selfie view. Detection always runs on the unmirrored frames; this is display only. */
  mirrored: boolean
  /**
   * `contain`: full frame at its natural height. `cover`: fill the parent (which needs a
   * height) and crop like object-fit: cover. The canvas has the video's size and the same
   * fit, so the skeleton crops identically and stays aligned.
   */
  fit: 'contain' | 'cover'
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = { skeleton: true, mirrored: true, fit: 'contain' }

export interface VisionView {
  readonly element: HTMLDivElement
  setOptions(options: Partial<ViewOptions>): void
  readonly options: ViewOptions
  draw(landmarks: readonly Landmark[] | null, color?: string): void
}

export function createVisionView(video: HTMLVideoElement, initial: ViewOptions = DEFAULT_VIEW_OPTIONS): VisionView {
  let options = { ...initial }

  const element = document.createElement('div')
  element.dataset.visionView = ''
  Object.assign(element.style, {
    position: 'relative',
    overflow: 'hidden',
    background: '#000',
    width: '100%',
    lineHeight: '0',
  })

  Object.assign(video.style, { display: 'block', width: '100%', height: 'auto' })
  const canvas = document.createElement('canvas')
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  })
  element.appendChild(video)
  element.appendChild(canvas)

  function applyOptions() {
    const flip = options.mirrored ? 'scaleX(-1)' : 'none'
    video.style.transform = flip
    canvas.style.transform = flip
    canvas.style.display = options.skeleton ? 'block' : 'none'
    const cover = options.fit === 'cover'
    element.style.height = cover ? '100%' : ''
    video.style.height = cover ? '100%' : 'auto'
    video.style.objectFit = cover ? 'cover' : ''
    canvas.style.objectFit = cover ? 'cover' : ''
  }
  applyOptions()

  return {
    element,
    setOptions(next) {
      options = { ...options, ...next }
      applyOptions()
    },
    get options() {
      return options
    },
    draw(landmarks, color) {
      if (!options.skeleton) return
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (ctx) drawSkeleton(ctx, landmarks, { color: color ?? SKELETON_COLORS.default })
    },
  }
}
