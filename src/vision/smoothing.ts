/**
 * Time-based exponential moving average. alpha = 1 - exp(-dt / tau), so the
 * result doesn't depend on frame rate.
 */

import { VISION } from './config'
import type { PostureMetrics } from './metrics'

export function emaAlpha(dtMs: number, tauMs: number): number {
  if (dtMs <= 0) return 0
  if (tauMs <= 0) return 1
  return 1 - Math.exp(-dtMs / tauMs)
}

export function ema(prev: number, next: number, alpha: number): number {
  return prev + alpha * (next - prev)
}

/** If no frame arrives for tau × this, restart smoothing from the next value. */
const STALE_FACTOR = 5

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
      if (!current || dt > tauMs * STALE_FACTOR) {
        current = { ...m }
      } else {
        const a = emaAlpha(dt, tauMs)
        current = {
          neckRatio: ema(current.neckRatio, m.neckRatio, a),
          headSizeRatio: ema(current.headSizeRatio, m.headSizeRatio, a),
          shoulderTilt: ema(current.shoulderTilt, m.shoulderTilt, a),
          headTilt: ema(current.headTilt, m.headTilt, a),
          shoulderWidth: ema(current.shoulderWidth, m.shoulderWidth, a),
        }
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
