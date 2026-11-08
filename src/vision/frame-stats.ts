/**
 * Background-detection test: measures whether detection keeps running at a
 * useful rate while the main tab is hidden (the PiP window drives the loop).
 * Pure: time is passed in.
 *
 * Call `frame()` on every detection and `setHidden()` on visibilitychange.
 * The loop may stall completely while hidden, so a run is only judged when the
 * tab becomes visible again: the gap from the last detection to that moment counts.
 */

import { VISION } from './config'

export type BackgroundTestConfig = typeof VISION.debug.background

export interface HiddenRun {
  durationMs: number
  frames: number
  /** Average detections per second while hidden. */
  fps: number
  /** Longest stretch without a detection while hidden, including the tail up to un-hiding. */
  maxGapMs: number
  /** fps in each `bucketMs` slice of the run (the last slice may be partial), to show a trend. */
  bucketFps: number[]
  /** Hidden for at least passHiddenMs. */
  complete: boolean
  /** complete AND fast enough AND no long stalls. */
  passed: boolean
}

export interface FrameStats {
  frame(nowMs: number): void
  /** Returns the finished run when the tab becomes visible again, otherwise null. */
  setHidden(hidden: boolean, nowMs: number): HiddenRun | null
  /** The run in progress, or null when the tab is visible. */
  current(nowMs: number): HiddenRun | null
}

export function createFrameStats(cfg: BackgroundTestConfig = VISION.debug.background): FrameStats {
  let run: { startedAt: number; lastAt: number; frames: number; maxGapMs: number; buckets: number[] } | null = null

  function summarize(nowMs: number): HiddenRun | null {
    if (!run) return null
    const durationMs = nowMs - run.startedAt
    const maxGapMs = Math.max(run.maxGapMs, nowMs - run.lastAt)
    const fps = durationMs > 0 ? (run.frames * 1000) / durationMs : 0
    const complete = durationMs >= cfg.passHiddenMs
    const bucketFps: number[] = []
    for (let i = 0; i * cfg.bucketMs < durationMs; i++) {
      const spanMs = Math.min(cfg.bucketMs, durationMs - i * cfg.bucketMs)
      bucketFps.push(((run.buckets[i] ?? 0) * 1000) / spanMs)
    }
    return {
      durationMs,
      frames: run.frames,
      fps,
      maxGapMs,
      bucketFps,
      complete,
      passed: complete && fps >= cfg.minFps && maxGapMs <= cfg.maxGapMs,
    }
  }

  return {
    frame(nowMs) {
      if (!run) return
      run.maxGapMs = Math.max(run.maxGapMs, nowMs - run.lastAt)
      run.lastAt = nowMs
      run.frames++
      const bucket = Math.floor((nowMs - run.startedAt) / cfg.bucketMs)
      run.buckets[bucket] = (run.buckets[bucket] ?? 0) + 1
    },
    setHidden(hidden, nowMs) {
      if (hidden) {
        run ??= { startedAt: nowMs, lastAt: nowMs, frames: 0, maxGapMs: 0, buckets: [] }
        return null
      }
      const result = summarize(nowMs)
      run = null
      return result
    },
    current: summarize,
  }
}
