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

  /** Cap detection rate to save CPU; the lite model is fine at 30. Used for stretch sessions and /debug. */
  maxFps: 30,
  /**
   * Work mode only needs slouch detection, which smooths over ~0.4 s and acts
   * after 30 s, so a few fps is plenty. Capping it saves battery and leaves
   * headroom when Chrome deprioritizes the hidden tab. Pass to startPoseLoop.
   */
  workModeMaxFps: 10,

  /** Landmarks below this visibility are treated as missing. */
  minVisibility: 0.5,

  /**
   * EMA time constant in ms. Time-based (alpha = 1 - exp(-dt / tau)) so the
   * smoothing behaves the same at 15 fps and 30 fps.
   */
  emaTimeConstantMs: 400,
  /** If no frame arrives for emaTimeConstantMs × this, smoothing restarts from the next value. */
  emaStaleFactor: 5,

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
      /**
       * Lower-back slouch (sinking into the chair): how far the shoulders dropped in the frame,
       * as a fraction of baseline shoulder width (0.05 = dropped 5% of a shoulder width). Also
       * catches hunching down over the keyboard. Moving the camera/laptop lid shifts it too:
       * recalibrate after. Sitting still in upright.json: p95 0.7%, max 5.9% raw, but max 0.3%
       * after the EMA (which is what the detector sees). Tuned on camera to 4–6%.
       */
      shoulderY: { enabled: true, threshold: 0.05 },
      /**
       * Reclining back: fractional SHRINK of shoulder width vs baseline (0.06 = shoulders look
       * 6% narrower, i.e. ~6% farther from the camera). Moving the chair back trips it too.
       * Sitting still in upright.json: p95 1.7%, max 3.3% raw.
       */
      shoulderWidth: { enabled: true, threshold: 0.06 },
      /**
       * Shrugging (tense shoulders creeping up to the ears), as a fraction of baseline shoulder
       * width (0.05 ≈ a 2 cm shrug). Counts only the part where the shoulders rose AND the
       * shoulder-to-ear gap shrank, so sitting up taller (both rise) and head-forward (ears drop)
       * don't count. Sitting still in upright.json: max 0.8% raw, 0.2% smoothed.
       */
      shoulderShrug: { enabled: true, threshold: 0.05 },
    },
    /** A metric must stay past threshold this long before we nudge. */
    sustainMs: demo(30_000, 5_000),
    /** Minimum gap between nudges (slouch_start events). */
    cooldownMs: demo(5 * 60_000, 15_000),
    /** While slouching, must be under threshold × recoverFraction for recoverMs to end it. */
    recoverFraction: 0.8,
    recoverMs: demo(3_000, 1_500),
    /**
     * A gap this long with no usable frame (turned to a side monitor, left the frame) breaks a
     * "sustained" run, so timing starts over. Detection gaps in a 10-min PiP run peaked at
     * 420 ms; a throttled tab gives ~1000 ms.
     */
    maxGapMs: 2_000,
  },

  debug: {
    /** How often the debug page re-renders its readouts. */
    readoutIntervalMs: 100,
    fixtureRecordMs: 5_000,
    maxEventLog: 20,
    /** Background test: detection must keep up while the main tab is hidden (PiP open). */
    background: {
      /** How long the main tab must stay hidden for the test to count (CLAUDE.md: 10 min). */
      passHiddenMs: 10 * 60_000,
      /**
       * Minimum average detection rate while hidden. Slouch detection needs only ~2–3 fps
       * (0.4 s EMA, 30 s sustain), so 5 leaves a margin. maxGapMs is the real "did the loop
       * survive" check. First 10-min PiP run: 6.8 fps, max gap 420 ms (visible: ~6–7 fps too).
       */
      minFps: 5,
      /** Per-minute fps buckets in the run report, to show whether the rate keeps falling. */
      bucketMs: 60_000,
      /** Longest allowed gap between detections while hidden (a throttled tab gives ~1000 ms+). */
      maxGapMs: 1_500,
      pipWidth: 360,
      pipHeight: 300,
    },
  },
}

export type SlouchMetricKey = keyof typeof VISION.slouch.metrics
export type SlouchConfig = typeof VISION.slouch
