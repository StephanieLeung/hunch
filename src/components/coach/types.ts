/**
 * Shapes the coach UI renders. Kept free of DeepSpace and vision imports so
 * every component works in the Picture-in-Picture window and in /ui with
 * mock data.
 */

export const STRETCH_IDS = ['neck_tilt', 'side_reach', 'chest_opener', 'cross_body', 'shoulder_shrug'] as const
export type StretchId = (typeof STRETCH_IDS)[number]

/** Which sides a stretch runs on. `left` / `right` are always the USER's sides. */
export type Sides = 'left' | 'right' | 'both' | 'none'

/** One side of the body, from the user's point of view. */
export type Side = 'left' | 'right'

export interface PlanStretch {
  id: StretchId
  /** One line from Gemini on why this stretch is in the plan. */
  reason: string
  holdSeconds: number
  sides: Sides
}

/** The plan as /api/coach/plan returns it. */
export interface Plan {
  stretches: PlanStretch[]
  summary: string
}

export const DISCOMFORT_AREAS = ['neck', 'shoulders', 'upper_back', 'wrists'] as const
export type DiscomfortArea = (typeof DISCOMFORT_AREAS)[number]

export type OnboardingStepId = 'front' | 'side' | 'discomfort' | 'plan'
export type StepStatus = 'done' | 'current' | 'upcoming' | 'skipped'

/** Work-mode posture as the widget shows it. */
export type PostureStatus = 'good' | 'slouching' | 'away' | 'paused'

/** Where the user is in the loop, for the home hub. */
export type JourneyStage = 'scan' | 'plan' | 'work' | 'stretch'
