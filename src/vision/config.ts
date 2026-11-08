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

  /** Cap detection rate to save CPU; the lite model is fine at 30. The default rate: scan, stretch sessions, /debug, idle. */
  maxFps: 30,
  /**
   * Work mode only needs slouch detection, which smooths over ~0.4 s and acts
   * after 30 s, so a few fps is plenty. Capping it saves battery and leaves
   * headroom when Chrome deprioritizes the hidden tab. The work-mode task asks for it.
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
    /** "Sit naturally" capture (/debug only now: the plan's drift comes from work mode). */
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

  /**
   * Stretch detection. Distances are in BASELINE shoulder widths (camera-distance independent),
   * angles in degrees relative to the baseline, unless a comment says otherwise.
   */
  stretches: {
    /** Raw "in position" must hold this long to count as in (debounce: no flicker). */
    enterMs: 300,
    /** Raw "out of position" must hold this long to count as out (forgives a wobble). */
    exitMs: 600,
    /** Stay out of position this long before the first correction plays. */
    correctionDelayMs: 1_500,
    /** Minimum gap between any two correction lines (CLAUDE.md: ≥ 4 s). */
    correctionCooldownMs: 4_000,
    /** Minimum gap before repeating the SAME correction line. */
    sameCorrectionCooldownMs: 8_000,
    /** A frame gap longer than this credits only this much hold time (a stalled loop can't finish a hold). */
    maxCreditGapMs: 250,
    /** Without a calibrated baseline, the runner captures this many frames at the start as "rest". */
    restSamples: 10,
    /**
     * Points slightly OUTSIDE the camera view still count. MediaPipe keeps estimating a hand or
     * elbow that leaves the frame (low visibility, x/y past 0..1); within `margin` of the edge
     * (in frame widths/heights) that estimate is used if its visibility is at least
     * `minVisibility`. Points inside the frame still need normal visibility (hidden ≠ off-frame).
     */
    offscreen: { margin: 0.2, minVisibility: 0.05 },

    neckTilt: {
      /** Head tilt toward the target side, vs baseline, to count as in position. Loosened from 15 after testing. */
      minTiltDeg: 12,
      /** Tilting this far the WRONG way triggers neck_tilt.wrong_side. */
      wrongSideDeg: 8,
      /** Shoulders must stay level (vs baseline) and not shrug: the classic cheat. */
      maxShoulderTiltDeg: 8,
      maxShrug: 0.08,
    },
    chestOpener: {
      /**
       * Elbow-to-elbow distance ÷ baseline shoulder width. Elbows pointing forward read ~1,
       * half-open ~1.4, fully open and drawn back ~1.8–2.2. 1.5 let half-open elbows count.
       */
      minElbowSpread: 1.8,
      /** EACH elbow must sit at least this far outside its own shoulder, so one lagging arm fails. */
      minElbowOut: 0.3,
      /** How far an elbow may sit BELOW its shoulder (baseline shoulder widths). */
      maxElbowDrop: 0.25,
      /**
       * Depth check: elbows must not be in front of the shoulders. Uses MediaPipe z (smaller =
       * closer to the camera), which is noisy, so it's a loose bound: an elbow may be at most
       * this far in front of its shoulder (shoulder widths). Set useDepth false if it flickers.
       */
      useDepth: true,
      maxElbowForward: 0.25,
    },
    sideReach: {
      /** Head (nose) shift toward the lean side, vs baseline. Shoulder tilt is unreliable: raising the arm lifts that shoulder. */
      minLean: 0.2,
      /**
       * An overhead arm often leaves the top of the frame. MediaPipe still estimates those points
       * (low visibility, y can go below 0), so an elbow/wrist at least this visible counts when its
       * estimate is above the head. Arms hanging out of the BOTTOM of the frame estimate y > 1, so
       * they never pass. 0 = trust any estimate.
       */
      offscreenMinVisibility: 0.05,
      /** Also counts as "arm up": a visible elbow at least this far above its shoulder (baseline shoulder widths), even if still below the ears. */
      minElbowAboveShoulder: 0.6,
    },
    neckRotation: {
      /**
       * Head yaw toward the target side vs baseline, degrees (from where the nose sits between
       * the ears). The estimate under-reads big turns as the far ear hides: a full look over the
       * shoulder (head in profile) measured ~30° on camera. Set to 35 by choice: stricter than that
       * reference reading, so it needs a turn the estimate reads past 35. Lower it if full turns fail.
       */
      minTurnDeg: 35,
      /** Turning this far the WRONG way triggers neck_rotation.wrong_side. */
      wrongSideDeg: 15,
      /** Shoulders must stay square: a torso twist narrows them. Max narrowing vs baseline (fraction). */
      maxShoulderNarrow: 0.12,
    },
    wristPrayer: {
      /**
       * Hands together: wrist-to-wrist distance (baseline shoulder widths), OR the index fingertips
       * within maxTipGap when both are seen. Palms pressed together still leave the wrist points a
       * hand-width apart, so 0.35 failed real prayer hands.
       */
      maxWristGap: 0.6,
      maxTipGap: 0.3,
      /** Hands centred on the body: wrist midpoint's sideways offset from the shoulder midpoint. */
      maxCenterOffset: 0.35,
      /**
       * Hands lowered far enough to stretch the wrists: the elbow angle (shoulder → elbow → wrist,
       * in the image) must be at least this. Hands up by the chin fold the arm (~10–25°); palms at
       * mid-chest read ~50°; lowered further ~70–90°. Replaced a "wrists below the shoulders" check.
       * Both elbows must pass; skipped when an elbow or shoulder isn't seen. Tune on /debug (`elbowAngle`).
       */
      minElbowAngleDeg: 45,
      /** Not too low: wrist midpoint at most this far below the shoulder line (shoulder widths). */
      maxBelowShoulders: 1.8, // raised from 1.3: lowered hands (the deeper stretch) failed as "too low"
      /** Elbows out to the sides (forearms roughly level): elbow spread ÷ shoulder width. */
      minElbowSpread: 1.1,
    },
    upperBackRound: {
      /** Hands clasped together in front: wrist-to-wrist distance, OR index fingertips within maxTipGap. Loosened from 0.4. */
      maxWristGap: 0.7,
      maxTipGap: 0.3,
      /** Hands at about shoulder height: |wrist midpoint − shoulder line|. */
      maxHandHeightOffset: 0.6,
      /**
       * The rounding itself: the shoulders draw forward (narrower vs baseline, fraction) and/or the
       * head drops (neckRatio drop, fraction). Either one counts.
       */
      minShoulderNarrow: 0.05,
      minNeckDrop: 0.1,
    },
    /** Loosened after testing: the hand doesn't have to be behind the head, and every limit is wider. */
    tricepsOverhead: {
      /** Elbow points/off-frame estimates down to this visibility count (seen, or above the top edge). */
      offscreenMinVisibility: 0.05,
      /**
       * Elbow up: above ear level, OR at least this far above its own shoulder (shoulder widths).
       * The chest opener (elbows wide at shoulder height) still fails: its elbows aren't raised.
       */
      minElbowAboveShoulder: 0.2,
      /** Elbow points up, not out: max sideways distance from the head centre (shoulder widths). Was 0.9. */
      maxElbowOut: 1.2,
      /**
       * Optional: also require the hand dropped behind the head (a visible wrist below the elbow and
       * near the head). Off: the hand can be anywhere; a hand behind the head is still accounted for
       * (see inferFromHandsBehindHead).
       */
      requireHandBehindHead: false,
      minWristBelowElbow: 0.15,
      maxWristOut: 0.7,
      /**
       * The OTHER hand holds the raised elbow: its wrist (or index fingertip) within this distance of
       * the elbow (shoulder widths; was 0.6). Off-frame estimates count. requireHold false = no assist.
       */
      requireHold: true,
      maxHoldDistance: 0.9,
      /**
       * Account for hands behind the head, where they're usually hidden: if the stretched hand and
       * the other hand are both near/behind the head (seen there, or MediaPipe's low-visibility
       * estimate puts them there), that counts as holding the elbow.
       */
      inferFromHandsBehindHead: true,
      /** "Near/behind the head": within this of the head centre sideways, between ear level − this and the shoulders. Was 0.7. */
      behindHeadRadius: 0.9,
    },
    crossBody: {
      /** How far the wrist travels from the body midline to the opposite shoulder (1 = level with it). */
      minCross: 0.6,
      /** Lowest the wrist may be below the shoulder line (baseline shoulder widths). */
      maxWristBelow: 0.8,
      maxShrug: 0.08,
    },
    /**
     * Shoulder rolls, tracked as a circle on two axes:
     * - up/down: the shoulderShrug deviation (fraction of shoulder width)
     * - back/forward: shoulder width change vs rest. Measured on camera during rolls it ranged
     *   about +0.01 to −0.10, but plain shrugs move it too (width narrows as shoulders rise),
     *   so neither direction nor size works. What differs is timing: see minLoop.
     * A rep = rise past `up` along a loop (not a line), then return below `down`.
     * Set requireRoll false to count plain up-down shrugs.
     */
    shoulderShrug: {
      /** Rise that counts as "up". A deliberate shrug is far bigger than the 5% slouch threshold. */
      up: 0.12,
      /** Back below this = the circle is complete (hysteresis gap avoids double counts). */
      down: 0.04,
      /** Started a rep (rose past this) but never reached `up`: "lift higher". */
      partial: 0.06,
      /**
       * Roll vs shrug by SHAPE, not size. Plot (height, width) over one cycle:
       * - a shrug goes up and back down the same line (width narrows as the shoulders rise and
       *   widens as they drop: on camera that swing was > 0.05 too, so size can't separate them)
       * - a roll traces a loop (width changes out of step with height)
       * `loop` = enclosed area ÷ bounding-box area: ~0 for a line, ~0.5 for a triangle,
       * ~0.79 for an ellipse. Tune on /debug: watch `loop` for a few shrugs vs rolls.
       */
      minLoop: 0.3,
      /** The width must move at least this much in the cycle, or `loop` is just noise. */
      minWidthRange: 0.03,
      /**
       * false = any up-then-down counts as a rep (plain shrugs and rolls alike). Turned off after
       * testing: shrugs should count too. true = only rolls count (by loop shape, see minLoop).
       */
      requireRoll: false,
      /** Light EMA on both axes inside the counter so single-frame noise can't fake a phase. */
      smoothingMs: 150,
    },
  },

  debug: {
    /** How often the debug page re-renders its readouts. */
    readoutIntervalMs: 100,
    fixtureRecordMs: 5_000,
    maxEventLog: 20,
    /** Stretch test on /debug: hold length and rep target (real sessions take these from the plan). */
    stretchHoldMs: demo(20_000, 8_000),
    stretchTargetReps: demo(10, 3),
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
