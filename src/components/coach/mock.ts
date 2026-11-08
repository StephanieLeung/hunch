/**
 * Mock data for /ui and for screens that render before the data layer exists.
 * Numbers are illustrative only, never a real user's measurements.
 */

import { SHOULDER_SHRUG_REPS } from '@/server/stretch-library'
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
      id: 'cross_body',
      reason: 'Loosens the back of the shoulder after long stretches of typing.',
      holdSeconds: 20,
      sides: 'both',
    },
    {
      id: 'side_reach',
      reason: 'Lengthens your sides after sitting still for a long time.',
      holdSeconds: 15,
      sides: 'both',
    },
  ],
}

export const MOCK_INSIGHT = 'Your head sits about 12° further forward when you relax.'

export const MOCK_SUMMARY = {
  completed: 4,
  total: 5,
  inPositionFraction: 0.86,
  nudges: 3,
  recap:
    'Nice work. You held your stretches well, especially the chest opener. Your posture drifted a few times this afternoon, so try one more break before you log off.',
}
