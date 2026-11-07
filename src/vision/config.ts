/**
 * Every vision threshold, smoothing constant and duration lives here.
 * No magic numbers anywhere else in src/vision/. Tune with the /debug page.
 *
 * Thresholds are RELATIVE to the user's calibrated baseline, never absolute.
 */

import { DEMO_MODE } from '../config'

function demo<T>(normal: T, demoValue: T): T {
  return DEMO_MODE ? demoValue : normal
}

export const VISION = {
  /** Self-hosted assets (public/mediapipe/) so the demo survives bad Wi-Fi. */
  assets: {
    wasmBase: '/mediapipe/wasm',
    poseModel: '/mediapipe/pose_landmarker_lite.task',
  },

  camera: { width: 640, height: 480 },

  /** Cap detection rate to save CPU; the lite model is fine at 30. */
  maxFps: 30,

  /** Landmarks below this visibility are treated as missing. */
  minVisibility: 0.5,

  /**
   * EMA time constant in ms. Time-based (alpha = 1 - exp(-dt / tau)) so the
   * smoothing behaves the same at 15 fps and 30 fps.
   */
  emaTimeConstantMs: 400,

  calibration: {
    /** "Sit up straight" capture → baseline. */
    uprightMs: demo(5_000, 3_000),
    /** "Sit naturally" capture → drift summary for the Gemini plan. */
    naturalMs: demo(30_000, 8_000),
    /** Ignore the start of each capture while the user settles. */
    settleMs: 1_000,
    /** Need at least this many frames to trust a baseline. */
    minSamples: 20,
  },

  slouch: {
    /** Per-metric thresholds vs baseline. Set enabled:false to drop a noisy metric. */
    metrics: {
      /** Fractional DROP vs baseline (0.12 = neck looks 12% shorter). */
      neckRatio: { enabled: true, threshold: 0.12 },
      /** Fractional RISE vs baseline (0.10 = head looks 10% bigger, i.e. closer). */
      headSizeRatio: { enabled: true, threshold: 0.1 },
      /** Absolute offset vs baseline, degrees. */
      shoulderTilt: { enabled: true, threshold: 7 },
      /** Absolute offset vs baseline, degrees. */
      headTilt: { enabled: true, threshold: 10 },
    },
    /** A metric must stay past threshold this long before we nudge. */
    sustainMs: demo(30_000, 5_000),
    /** Minimum gap between nudges (slouch_start events). */
    cooldownMs: demo(5 * 60_000, 15_000),
    /** While slouching, must be under threshold × recoverFraction for recoverMs to end it. */
    recoverFraction: 0.8,
    recoverMs: demo(3_000, 1_500),
  },

  debug: {
    /** How often the debug page re-renders its readouts. */
    readoutIntervalMs: 100,
    fixtureRecordMs: 5_000,
    maxEventLog: 20,
  },
}

export type SlouchMetricKey = keyof typeof VISION.slouch.metrics
export type SlouchConfig = typeof VISION.slouch
