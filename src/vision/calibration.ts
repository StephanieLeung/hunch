/**
 * Calibration: collect metrics while the user sits up straight → baseline
 * (per-metric median, robust to the odd bad frame). Then collect while they
 * sit naturally → drift summary (numbers only) for the Gemini plan.
 *
 * `createCapture` runs that two-phase flow frame by frame. It's generic over
 * the sample type so the side-view scan can reuse it with side metrics;
 * `createFrontCalibration` is the front-view version. Pure: time is passed in.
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

export type CapturePhase = 'upright' | 'natural'

export interface CaptureTiming {
  /** "Sit up straight" phase → baseline. */
  uprightMs: number
  /** "Sit naturally" phase → summary. */
  naturalMs: number
  /** Ignore samples at the start of each phase while the user settles. */
  settleMs: number
  /** Fewest usable upright samples that make a trustworthy baseline. */
  minSamples: number
}

export type CaptureEvent<B, S> =
  /** Upright phase finished; the natural phase starts now. */
  | { type: 'baseline'; baseline: B }
  /** Too few usable upright samples (ears/shoulders not visible). The capture stops. */
  | { type: 'failed'; samples: number }
  /** Natural phase finished. The capture stops. */
  | { type: 'done'; baseline: B; summary: S }

export interface CaptureState {
  phase: CapturePhase | 'done' | 'failed'
  /** Time left in the current phase; 0 once done or failed. */
  remainingMs: number
  /** Usable samples collected so far in the current phase. */
  samples: number
}

export interface Capture<T, B, S> {
  /**
   * Call on every frame. `sample` is null when this frame had no usable
   * metrics; time still advances. The clock starts at the first call.
   */
  update(sample: T | null, nowMs: number): CaptureEvent<B, S>[]
  readonly state: CaptureState
}

export interface CaptureOptions<T, B, S> {
  timing: CaptureTiming
  /** null = not enough good samples to trust a baseline. */
  toBaseline(samples: T[]): B | null
  summarize(samples: T[], baseline: B): S
}

export function createCapture<T, B, S>({
  timing,
  toBaseline,
  summarize,
}: CaptureOptions<T, B, S>): Capture<T, B, S> {
  let phase: CaptureState['phase'] = 'upright'
  let phaseStart: number | null = null
  let lastNow = 0
  let samples: T[] = []
  let baseline: B | null = null

  const phaseMs = () => (phase === 'upright' ? timing.uprightMs : timing.naturalMs)

  return {
    update(sample, now) {
      if (phase === 'done' || phase === 'failed') return []
      phaseStart ??= now
      lastNow = now
      const elapsed = now - phaseStart
      if (sample !== null && elapsed >= timing.settleMs) samples.push(sample)
      if (elapsed < phaseMs()) return []

      if (phase === 'upright') {
        baseline = toBaseline(samples)
        if (baseline === null) {
          phase = 'failed'
          return [{ type: 'failed', samples: samples.length }]
        }
        phase = 'natural'
        phaseStart = now
        samples = []
        return [{ type: 'baseline', baseline }]
      }

      phase = 'done'
      // baseline is always set once the natural phase has started.
      return baseline === null ? [] : [{ type: 'done', baseline, summary: summarize(samples, baseline) }]
    },
    get state() {
      if (phase === 'done' || phase === 'failed') return { phase, remainingMs: 0, samples: 0 }
      const elapsed = phaseStart === null ? 0 : lastNow - phaseStart
      return { phase, remainingMs: Math.max(0, phaseMs() - elapsed), samples: samples.length }
    },
  }
}

export type FrontCalibration = Capture<PostureMetrics, Baseline, DriftSummary>

/** Front view: upright → baseline (drives the slouch detector), natural → drift summary. */
export function createFrontCalibration(timing: CaptureTiming = VISION.calibration): FrontCalibration {
  return createCapture({
    timing,
    toBaseline: (samples) => baselineFromSamples(samples, timing.minSamples),
    summarize: summarizeDrift,
  })
}
