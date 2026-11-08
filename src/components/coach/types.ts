/**
 * Shapes the coach UI renders. Kept free of DeepSpace and vision imports so
 * every component works in the Picture-in-Picture window and in /ui with
 * mock data.
 *
 * Stretch IDs, discomfort areas and the plan come from the server contract,
 * so the UI can't drift from what /api/coach/plan returns:
 *   - stretch-library.ts is plain data (no imports), safe to bundle;
 *   - coach-schemas.ts is zod, so only its TYPES are re-exported here.
 */

/** PLAN_STRETCH_IDS: the stretches a plan can contain (disabled ones left out). */
export { DISCOMFORT_AREAS, PLAN_STRETCH_IDS } from '@/server/stretch-library'
export type { DiscomfortArea, StretchId, StretchSides as Sides } from '@/server/stretch-library'
export type { Plan, PlanStretch } from '@/server/coach-schemas'

/** One side of the body, from the user's point of view. */
export type Side = 'left' | 'right'

export type OnboardingStepId = 'front' | 'side' | 'discomfort' | 'plan'
export type StepStatus = 'done' | 'current' | 'upcoming' | 'skipped'

/** Work-mode posture as the widget shows it. */
export type PostureStatus = 'good' | 'slouching' | 'away' | 'paused'

/** Where the user is in the loop, for the home hub. */
export type JourneyStage = 'scan' | 'plan' | 'work' | 'stretch'
