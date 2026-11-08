/**
 * Slouch detection: per-metric deviation from baseline, plus a sustained-
 * duration state machine with cooldown and hysteresis. Pure: time is passed in.
 */

import { VISION, type SlouchConfig, type SlouchMetricKey } from './config'
import type { VisionEvent } from './events'
import type { PostureMetrics } from './metrics'

export type Baseline = PostureMetrics

/** Every metric in VISION.slouch.metrics, in config order, so a new metric can't be silently skipped. */
export const SLOUCH_METRICS = Object.keys(VISION.slouch.metrics) as readonly SlouchMetricKey[]

/** Metrics whose deviation is in degrees; the rest are fractions. */
export const DEGREE_METRICS: readonly SlouchMetricKey[] = ['shoulderTilt', 'headTilt']

/**
 * How far each metric is from baseline, oriented so POSITIVE = worse posture.
 * Ratios are fractional (0.1 = 10%); tilts are absolute degrees.
 */
export function deviations(m: PostureMetrics, b: Baseline): Record<SlouchMetricKey, number> {
  const width = b.shoulderWidth > 0 ? b.shoulderWidth : 0
  // y grows downward: a rise is a negative change.
  const shoulderRise = b.shoulderY - m.shoulderY
  const neckShrink = m.earY - b.earY - (m.shoulderY - b.shoulderY)
  return {
    neckRatio: b.neckRatio > 0 ? (b.neckRatio - m.neckRatio) / b.neckRatio : 0,
    headSizeRatio: b.headSizeRatio > 0 ? (m.headSizeRatio - b.headSizeRatio) / b.headSizeRatio : 0,
    shoulderTilt: Math.abs(m.shoulderTilt - b.shoulderTilt),
    headTilt: Math.abs(m.headTilt - b.headTilt),
    // Sinking: shoulder drop in units of the baseline shoulder width, so it's camera-distance independent.
    shoulderY: width ? (m.shoulderY - b.shoulderY) / width : 0,
    // Reclining: shoulders shrink as they move away from the camera.
    shoulderWidth: width ? (width - m.shoulderWidth) / width : 0,
    // Shrug: shoulders rose AND the gap to the ears shrank. Taking the smaller of the two
    // ignores sitting up taller (both rise, gap unchanged) and head-forward (ears drop).
    shoulderShrug: width ? Math.min(Math.max(0, shoulderRise), Math.max(0, neckShrink)) / width : 0,
  }
}

/** Enabled metrics whose deviation (from `deviations`) exceeds threshold × scale. */
export function pastThreshold(
  d: Record<SlouchMetricKey, number>,
  cfg: SlouchConfig = VISION.slouch,
  scale = 1,
): SlouchMetricKey[] {
  return SLOUCH_METRICS.filter((k) => cfg.metrics[k].enabled && d[k] > cfg.metrics[k].threshold * scale)
}

/** Enabled metrics whose deviation from baseline exceeds threshold × scale. */
export function slouchReasons(
  m: PostureMetrics,
  b: Baseline,
  cfg: SlouchConfig = VISION.slouch,
  scale = 1,
): SlouchMetricKey[] {
  return pastThreshold(deviations(m, b), cfg, scale)
}

export interface SlouchState {
  /** True between slouch_start and slouch_end. */
  slouching: boolean
  /** Metrics currently past threshold (not yet sustained). */
  reasons: SlouchMetricKey[]
  /** How long the current bad stretch has lasted; 0 when posture is fine. */
  badForMs: number
}

export interface SlouchDetector {
  update(metrics: PostureMetrics, nowMs: number): VisionEvent[]
  readonly state: SlouchState
  reset(): void
}

export function createSlouchDetector(
  baseline: Baseline,
  cfg: SlouchConfig = VISION.slouch,
): SlouchDetector {
  let slouching = false
  let badSince: number | null = null
  let goodSince: number | null = null
  let lastStartAt = -Infinity
  let reasons: SlouchMetricKey[] = []
  let lastUpdateMs: number | null = null

  return {
    update(m, now) {
      // Only frames with metrics reach here. After a long gap (turned away, out of frame) the
      // posture in between is unknown, so a bad or good run can't count as sustained across it.
      if (lastUpdateMs !== null && now - lastUpdateMs > cfg.maxGapMs) {
        badSince = null
        goodSince = null
      }
      lastUpdateMs = now
      const events: VisionEvent[] = []
      const d = deviations(m, baseline)
      reasons = pastThreshold(d, cfg)
      // Hysteresis: once slouching, posture must be clearly better to count as recovered.
      const bad = slouching ? pastThreshold(d, cfg, cfg.recoverFraction).length > 0 : reasons.length > 0

      if (bad) {
        goodSince = null
        badSince ??= now
        if (now - badSince >= cfg.sustainMs && now - lastStartAt >= cfg.cooldownMs) {
          slouching = true
          lastStartAt = now
          events.push({ type: 'slouch_start' })
        }
      } else {
        badSince = null
        goodSince ??= now
        if (slouching && now - goodSince >= cfg.recoverMs) {
          slouching = false
          events.push({ type: 'slouch_end' })
        }
      }
      return events
    },
    get state() {
      return {
        slouching,
        reasons,
        badForMs: badSince === null || lastUpdateMs === null ? 0 : lastUpdateMs - badSince,
      }
    },
    reset() {
      slouching = false
      badSince = null
      goodSince = null
      lastStartAt = -Infinity
      reasons = []
      lastUpdateMs = null
    },
  }
}
