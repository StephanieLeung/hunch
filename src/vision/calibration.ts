/**
 * Calibration: collect metrics while the user sits up straight → baseline
 * (per-metric median, robust to the odd bad frame). Then collect while they
 * sit naturally → drift summary (numbers only) for the Gemini plan.
 */

import { VISION, type SlouchMetricKey } from './config'
import type { PostureMetrics } from './metrics'
import { deviations, SLOUCH_METRICS, slouchReasons, type Baseline } from './slouch'

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Per-metric median, or null if there aren't enough samples to trust it. */
export function baselineFromSamples(
  samples: readonly PostureMetrics[],
  minSamples: number = VISION.calibration.minSamples,
): Baseline | null {
  if (samples.length < minSamples) return null
  return {
    neckRatio: median(samples.map((s) => s.neckRatio)),
    headSizeRatio: median(samples.map((s) => s.headSizeRatio)),
    shoulderTilt: median(samples.map((s) => s.shoulderTilt)),
    headTilt: median(samples.map((s) => s.headTilt)),
    shoulderWidth: median(samples.map((s) => s.shoulderWidth)),
  }
}

export interface MetricDrift {
  /** Mean deviation from baseline (positive = worse). */
  meanDeviation: number
  maxDeviation: number
  /** Fraction of samples past this metric's threshold. */
  fractionPast: number
}

export interface DriftSummary {
  samples: number
  /** Fraction of samples where ANY enabled metric was past threshold. */
  slouchFraction: number
  metrics: Record<SlouchMetricKey, MetricDrift>
}

export function summarizeDrift(samples: readonly PostureMetrics[], baseline: Baseline): DriftSummary {
  const n = samples.length
  const metrics = Object.fromEntries(
    SLOUCH_METRICS.map((k) => [k, { meanDeviation: 0, maxDeviation: 0, fractionPast: 0 }]),
  ) as Record<SlouchMetricKey, MetricDrift>
  let slouched = 0

  for (const s of samples) {
    const d = deviations(s, baseline)
    const reasons = slouchReasons(s, baseline)
    if (reasons.length) slouched++
    for (const k of SLOUCH_METRICS) {
      metrics[k].meanDeviation += d[k] / n
      metrics[k].maxDeviation = Math.max(metrics[k].maxDeviation, d[k])
      if (reasons.includes(k)) metrics[k].fractionPast += 1 / n
    }
  }

  return { samples: n, slouchFraction: n ? slouched / n : 0, metrics }
}
