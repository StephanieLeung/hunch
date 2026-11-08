/**
 * Display copy for each stretch in the library.
 *
 * TEMPORARY: feat/coach-api adds src/server/stretch-library.ts as the shared
 * source of stretch IDs and names. Once it merges, import names from there
 * and keep only UI-only copy (instruction, cue) here.
 */

import type { DiscomfortArea, Side, Sides, StretchId } from './types'

export interface StretchCopy {
  name: string
  /** What to do, spoken-style, one sentence. */
  instruction: string
  /** Shorter cue for tight spaces (widget, up-next). */
  cue: string
  /** Counted in reps instead of a hold (shoulder shrugs). */
  reps?: number
}

export const STRETCH_COPY: Record<StretchId, StretchCopy> = {
  neck_tilt: {
    name: 'Neck side tilt',
    instruction: 'Let your ear drop toward your shoulder. Keep both shoulders low and relaxed.',
    cue: 'Ear toward shoulder',
  },
  side_reach: {
    name: 'Overhead side reach',
    instruction: 'Reach one arm up and over your head, and lean gently the other way.',
    cue: 'Reach up and over',
  },
  chest_opener: {
    name: 'Chest opener',
    instruction: 'Lace your hands behind your head and open your elbows out wide.',
    cue: 'Elbows wide',
  },
  cross_body: {
    name: 'Cross-body shoulder stretch',
    instruction: 'Bring one arm across your chest and hug it in with the other hand.',
    cue: 'Arm across, hug it in',
  },
  shoulder_shrug: {
    name: 'Shoulder shrugs',
    instruction: 'Lift your shoulders up to your ears, then let them drop all the way down.',
    cue: 'Up to your ears, then drop',
    reps: 8,
  },
}

export const DISCOMFORT_LABELS: Record<DiscomfortArea, string> = {
  neck: 'Neck',
  shoulders: 'Shoulders',
  upper_back: 'Upper back',
  wrists: 'Wrists',
}

/** "Both sides", "Left side", … for plan rows. */
export function sidesLabel(sides: Sides): string | null {
  switch (sides) {
    case 'both':
      return 'Both sides'
    case 'left':
      return 'Left side'
    case 'right':
      return 'Right side'
    case 'none':
      return null
  }
}

/** Always the user's side: "Your left". */
export function sideLabel(side: Side): string {
  return side === 'left' ? 'Your left' : 'Your right'
}
