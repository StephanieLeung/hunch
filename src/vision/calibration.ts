/**
 * Calibration: collect metrics while the user sits up straight → baseline
 * (per-metric median, robust to the odd bad frame). Then, optionally, collect
 * while they sit naturally → drift summary (numbers only) for the Gemini plan.
 * Onboarding captures the baseline only; work mode builds the drift summary
 * from real work with createDriftAccumulator.
 *
 * `createCapture` runs that two-phase flow frame by frame. It's generic over
 * the sample type so the side-view scan can reuse it with side metrics;
 * `createFrontCalibration` is the front-view version. Pure: time is passed in.
 */

import { VISION, type SlouchConfig, type SlouchMetricKey } from './config'
import { mapMetrics, type PostureMetrics } from './metrics'
import { deviations, pastThreshold, SLOUCH_METRICS, type Baseline } from './slouch'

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
  return mapMetrics((k) => median(samples.map((s) => s[k])))
}

export interface MetricDrift {
  /** Mean deviation from baseline (positive = worse). */
  meanDeviation: number
  /** Largest deviation seen; 0 if the metric never got worse than baseline. */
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

/**
 * Streaming drift summary: add samples one at a time, read the summary any time. Work mode
 * feeds it every readable frame, so the plan can be built from real work instead of a short
 * "sit naturally" capture. Memory stays constant however long it runs (sums and counts only).
 */
export interface DriftAccumulator {
  readonly baseline: Baseline
  readonly samples: number
  add(sample: PostureMetrics): void
  summary(): DriftSummary
}

export function createDriftAccumulator(baseline: Baseline, cfg: SlouchConfig = VISION.slouch): DriftAccumulator {
  let n = 0
  let slouched = 0
  const sum = mapByMetric(() => 0)
  const max = mapByMetric(() => 0)
  const past = mapByMetric(() => 0)

  return {
    baseline,
    get samples() {
      return n
    },
    add(sample) {
      const d = deviations(sample, baseline)
      const reasons = pastThreshold(d, cfg)
      n++
      if (reasons.length) slouched++
      for (const k of SLOUCH_METRICS) {
        sum[k] += d[k]
        max[k] = Math.max(max[k], d[k])
      }
      for (const k of reasons) past[k]++
    },
    summary() {
      const frac = (count: number) => (n ? count / n : 0)
      const metrics = mapByMetric((k) => ({ meanDeviation: frac(sum[k]), maxDeviation: max[k], fractionPast: frac(past[k]) }))
      return { samples: n, slouchFraction: frac(slouched), metrics }
    },
  }
}

/** Drift of the natural-sitting samples from the upright baseline (numbers only, for the plan). */
export function summarizeDrift(
  samples: readonly PostureMetrics[],
  baseline: Baseline,
  cfg: SlouchConfig = VISION.slouch,
): DriftSummary {
  const acc = createDriftAccumulator(baseline, cfg)
  for (const s of samples) acc.add(s)
  return acc.summary()
}

function mapByMetric<V>(fn: (k: SlouchMetricKey) => V): Record<SlouchMetricKey, V> {
  return Object.fromEntries(SLOUCH_METRICS.map((k) => [k, fn(k)])) as Record<SlouchMetricKey, V>
}

export type CapturePhase = 'upright' | 'natural'

export interface CaptureTiming {
  /** "Sit up straight" phase → baseline. */
  uprightMs: number
  /** "Sit naturally" phase → summary. */
  naturalMs: number
  /** Ignore samples at the start of each phase while the user settles. */
  settleMs: number
  /** Fewest usable samples per phase: fewer can't make a trustworthy baseline or summary. */
  minSamples: number
}

export type CaptureEvent<B, S> =
  /** Upright phase finished; the natural phase starts now. */
  | { type: 'baseline'; baseline: B }
  /** Too few usable samples in `phase` (ears/shoulders not visible). The capture stops. */
  | { type: 'failed'; phase: CapturePhase; samples: number }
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
          return [{ type: 'failed', phase: 'upright', samples: samples.length }]
        }
        phase = 'natural'
        phaseStart = now
        samples = []
        return [{ type: 'baseline', baseline }]
      }

      // A summary of (almost) no frames would tell the plan "never slouched".
      if (samples.length < timing.minSamples) {
        phase = 'failed'
        return [{ type: 'failed', phase: 'natural', samples: samples.length }]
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

/**
 * Front view: upright → baseline (drives the slouch detector), natural → drift summary.
 * Feed it SMOOTHED metrics, the same values the slouch detector sees: the thresholds were
 * tuned on smoothed data, and raw frame noise would inflate the summary's fractions.
 */
export function createFrontCalibration(timing: CaptureTiming = VISION.calibration): FrontCalibration {
  return createCapture({
    timing,
    toBaseline: (samples) => baselineFromSamples(samples, timing.minSamples),
    summarize: summarizeDrift,
  })
}
