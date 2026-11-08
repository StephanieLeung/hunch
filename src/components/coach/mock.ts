/**
 * Mock data for /ui and for screens that render before the data layer exists.
 * Numbers are illustrative only, never a real user's measurements.
 */

import { SHOULDER_SHRUG_REPS } from '@/server/stretch-library'
import type { DriftSummary } from '@/vision/calibration'
import type { Plan } from './types'

export const MOCK_PLAN: Plan = {
  summary:
    'Your head drifts forward when you focus, and your shoulders creep up. We start by easing your neck, then open up your chest and shoulders.',
  stretches: [
    {
      id: 'neck_tilt',
      reason: 'Your head sits further forward when you relax, which loads your neck.',
      holdSeconds: 20,
      sides: 'both',
    },
    {
      id: 'chest_opener',
      reason: 'Opens the chest that tightens when you lean in toward the screen.',
      holdSeconds: 25,
      sides: 'none',
    },
    {
      id: 'shoulder_shrug',
      reason: 'You said your shoulders get tense; a few shrugs release them.',
      holdSeconds: 20,
      sides: 'none',
      reps: SHOULDER_SHRUG_REPS,
    },
    {
      id: 'side_reach',
      reason: 'Lengthens your sides after sitting still for a long time.',
      holdSeconds: 15,
      sides: 'both',
    },
  ],
}

/** What lib/scan-insight.ts says after a front scan. */
export const MOCK_INSIGHT = 'You drifted out of your upright posture 18% of the time you sat naturally.'

export const MOCK_SUMMARY = {
  completed: 3,
  total: 4,
  inPositionFraction: 0.86,
  nudges: 3,
  recap:
    'Nice work. You held your stretches well, especially the chest opener. Your posture drifted a few times this afternoon, so try one more break before you log off.',
}

/** The starter plan from onboarding (discomfort areas only), before work mode personalized it. */
export const MOCK_STARTER_PLAN: Plan = {
  summary: "Here's a starter plan focused on your neck and shoulders.",
  stretches: [
    { id: 'neck_tilt', reason: 'Eases a stiff neck.', holdSeconds: 20, sides: 'both' },
    { id: 'shoulder_shrug', reason: 'Releases tense shoulders.', holdSeconds: 20, sides: 'none', reps: SHOULDER_SHRUG_REPS },
    { id: 'neck_rotation', reason: 'Loosens your neck side to side.', holdSeconds: 20, sides: 'both' },
  ],
}

const metric = (fractionPast: number, meanDeviation = fractionPast / 3) => ({
  meanDeviation,
  maxDeviation: meanDeviation * 3,
  fractionPast,
})

/** A work session's drift: head forward and shoulders creeping up, a little sinking. */
export const MOCK_WORK_DRIFT: DriftSummary = {
  samples: 6_000,
  slouchFraction: 0.41,
  metrics: {
    neckRatio: metric(0.32),
    headSizeRatio: metric(0.18),
    shoulderTilt: metric(0.02, 1),
    headTilt: metric(0.03, 1),
    shoulderY: metric(0.12),
    shoulderWidth: metric(0),
    shoulderShrug: metric(0.24),
  },
}

/** A drift where posture held. */
export const MOCK_STEADY_DRIFT: DriftSummary = {
  ...MOCK_WORK_DRIFT,
  slouchFraction: 0.02,
  metrics: Object.fromEntries(Object.keys(MOCK_WORK_DRIFT.metrics).map((k) => [k, metric(0.01)])) as DriftSummary['metrics'],
}
