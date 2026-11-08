/**
 * Time-based exponential moving average. alpha = 1 - exp(-dt / tau), so the
 * result doesn't depend on frame rate.
 */

import { VISION } from './config'
import { mapMetrics, type PostureMetrics } from './metrics'

export function emaAlpha(dtMs: number, tauMs: number): number {
  if (dtMs <= 0) return 0
  if (tauMs <= 0) return 1
  return 1 - Math.exp(-dtMs / tauMs)
}

export function ema(prev: number, next: number, alpha: number): number {
  return prev + alpha * (next - prev)
}

export interface MetricsSmoother {
  update(metrics: PostureMetrics, nowMs: number): PostureMetrics
  reset(): void
  readonly current: PostureMetrics | null
}

export function createMetricsSmoother(tauMs: number = VISION.emaTimeConstantMs): MetricsSmoother {
  let current: PostureMetrics | null = null
  let lastMs = 0

  return {
    update(m, nowMs) {
      const dt = nowMs - lastMs
      // After a long gap (no frames), restart from the next value instead of easing from stale data.
      if (!current || dt > tauMs * VISION.emaStaleFactor) {
        current = { ...m }
      } else {
        const a = emaAlpha(dt, tauMs)
        const prev = current
        current = mapMetrics((k) => ema(prev[k], m[k], a))
      }
      lastMs = nowMs
      return current
    },
    reset() {
      current = null
    },
    get current() {
      return current
    },
  }
}
