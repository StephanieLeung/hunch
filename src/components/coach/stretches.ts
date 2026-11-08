/**
 * UI helpers over the stretch library. Names, instructions and rep counts live
 * in src/server/stretch-library.ts (shared with the worker and the Gemini
 * prompts), so the screen and the voice always say the same thing.
 */

import { DISCOMFORT_AREA_LABELS, DISCOMFORT_AREAS, STRETCHES } from '@/server/stretch-library'
import type { DiscomfortArea, Side, Sides } from './types'

export { STRETCHES }

/** "Upper back", … for checkbox labels (the library's labels are lowercase, for sentences). */
export const DISCOMFORT_LABELS = Object.fromEntries(
  DISCOMFORT_AREAS.map((a) => [a, DISCOMFORT_AREA_LABELS[a].charAt(0).toUpperCase() + DISCOMFORT_AREA_LABELS[a].slice(1)]),
) as Record<DiscomfortArea, string>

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
