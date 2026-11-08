/** Shared fixtures for the coach unit tests. Test-only: never import from app code. */

import type { DriftSummary } from '../vision/calibration'
import type { GeminiPlan, PlanRequest, SummaryRequest } from './coach-schemas'

export const FRONT: DriftSummary = {
  samples: 240,
  slouchFraction: 0.42,
  metrics: {
    neckRatio: { meanDeviation: 0.15, maxDeviation: 0.3, fractionPast: 0.4 },
    headSizeRatio: { meanDeviation: 0.06, maxDeviation: 0.12, fractionPast: 0.2 },
    shoulderTilt: { meanDeviation: 2.4, maxDeviation: 6.1, fractionPast: 0.05 },
    headTilt: { meanDeviation: 0.5, maxDeviation: 4, fractionPast: 0 },
    shoulderY: { meanDeviation: 0.04, maxDeviation: 0.09, fractionPast: 0.25 },
    shoulderWidth: { meanDeviation: 0.01, maxDeviation: 0.03, fractionPast: 0 },
    shoulderShrug: { meanDeviation: 0.02, maxDeviation: 0.07, fractionPast: 0.1 },
  },
}

export const PLAN_REQUEST: PlanRequest = {
  front: FRONT,
  side: { cvaDropDeg: 12, headPitchRiseDeg: 8 },
  discomfortAreas: ['neck', 'shoulders'],
}

export const GEMINI_PLAN: GeminiPlan = {
  stretches: [
    { id: 'neck_tilt', reason: 'Your head drifts forward when you relax.', holdSeconds: 25 },
    { id: 'chest_opener', reason: 'Opens the chest that rounds as you lean in.', holdSeconds: 20 },
    { id: 'shoulder_shrug', reason: 'Releases the shoulder tension you reported.', holdSeconds: 20 },
    { id: 'side_reach', reason: 'Stretches the sides that stiffen while you sit.', holdSeconds: 30 },
  ],
  summary: 'Your neck drops about 15% when you relax, so we start there.',
}

export const SUMMARY_REQUEST: SummaryRequest = {
  stretches: [
    { id: 'neck_tilt', completed: true, inPositionFraction: 0.85, corrections: 2 },
    { id: 'shoulder_shrug', completed: true, inPositionFraction: 1, corrections: 0, reps: 10 },
    { id: 'side_reach', completed: false, inPositionFraction: 0.3, corrections: 4 },
  ],
  durationSeconds: 250,
  workMode: { minutes: 52, nudges: 3 },
}
