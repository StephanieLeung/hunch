/**
 * The stretch library: the only stretches the app can coach, because they're
 * the only ones src/vision/stretches/ can detect. Gemini picks from these IDs
 * and never invents new ones (CLAUDE.md rule 6).
 *
 * Pure data with no DeepSpace or Hono imports: the client, src/vision and the
 * worker all import it.
 */

import { z } from 'zod'

export const STRETCH_IDS = ['neck_tilt', 'side_reach', 'chest_opener', 'cross_body', 'shoulder_shrug'] as const
export type StretchId = (typeof STRETCH_IDS)[number]
export const StretchIdSchema = z.enum(STRETCH_IDS)

/** Where the user says they feel discomfort (onboarding checkboxes). */
export const DISCOMFORT_AREAS = ['neck', 'shoulders', 'upper_back', 'wrists'] as const
export type DiscomfortArea = (typeof DISCOMFORT_AREAS)[number]
export const DiscomfortAreaSchema = z.enum(DISCOMFORT_AREAS)

export const DISCOMFORT_AREA_LABELS: Record<DiscomfortArea, string> = {
  neck: 'neck',
  shoulders: 'shoulders',
  upper_back: 'upper back',
  wrists: 'wrists',
}

/** Sane bounds for a hold, in seconds per side. Gemini's picks are validated against these. */
export const HOLD_SECONDS = { min: 10, max: 60 } as const

/**
 * - `both`: do the left side, then the right (`holdSeconds` is per side).
 * - `none`: symmetric, done once.
 * - `left` / `right`: one side only (the user's left/right).
 */
export type StretchSides = 'left' | 'right' | 'both' | 'none'

export interface StretchDef {
  id: StretchId
  name: string
  /** One line, shown and spoken. */
  instruction: string
  /** `hold`: the timer counts down while in position. `reps`: count reps instead. */
  kind: 'hold' | 'reps'
  /** Default hold per side. Ignored for `reps` stretches. */
  holdSeconds: number
  /** Target rep count, `reps` stretches only. */
  reps?: number
  sides: StretchSides
  /** Discomfort areas this stretch helps. Drives the fallback plan and the Gemini prompt. */
  areas: readonly DiscomfortArea[]
  /** Used as the plan reason when Gemini is unavailable. */
  defaultReason: string
}

/**
 * Shoulder-shrug rep target: Stephanie's rep detector fires `rep` events and
 * the session ends the stretch at this count. 10 for now; tune after testing.
 */
export const SHOULDER_SHRUG_REPS = 10

export const STRETCHES: Record<StretchId, StretchDef> = {
  neck_tilt: {
    id: 'neck_tilt',
    name: 'Neck side tilt',
    instruction: 'Keep your shoulders down and slowly tilt your ear toward your shoulder.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['neck'],
    defaultReason: 'Eases the neck tension that builds up from looking at a screen.',
  },
  side_reach: {
    id: 'side_reach',
    name: 'Seated overhead side reach',
    instruction: 'Reach one arm overhead and lean gently to the opposite side.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['upper_back', 'shoulders'],
    defaultReason: 'Stretches the sides of your back that stiffen from sitting still.',
  },
  chest_opener: {
    id: 'chest_opener',
    name: 'Chest opener',
    instruction: 'Put your hands behind your head and open your elbows wide.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'none',
    areas: ['upper_back', 'shoulders'],
    defaultReason: 'Opens up your chest and counters rounded shoulders from typing.',
  },
  cross_body: {
    id: 'cross_body',
    name: 'Cross-body shoulder stretch',
    instruction: 'Bring one arm across your chest and hold it near the opposite shoulder.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['shoulders', 'upper_back'],
    defaultReason: 'Loosens the back of your shoulders after long stretches at the keyboard.',
  },
  shoulder_shrug: {
    id: 'shoulder_shrug',
    name: 'Shoulder shrugs',
    instruction: 'Lift your shoulders up toward your ears, then let them drop.',
    kind: 'reps',
    holdSeconds: 20,
    reps: SHOULDER_SHRUG_REPS,
    sides: 'none',
    areas: ['shoulders', 'neck'],
    defaultReason: 'Releases tension that creeps into your shoulders and neck while you work.',
  },
}
