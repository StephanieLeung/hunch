/**
 * The stretch library: the only stretches the app can coach, because they're
 * the only ones src/vision/stretches/ can detect. Gemini picks from these IDs
 * and never invents new ones (CLAUDE.md rule 6).
 *
 * The single source for stretch names, instructions, sides and reps: the
 * coach UI (src/components/coach) and the worker both import it. Plain data
 * with no imports at all (not even zod; the schemas live in coach-schemas.ts),
 * so it costs the client bundle nothing.
 */

export const STRETCH_IDS = [
  'neck_tilt',
  'side_reach',
  'chest_opener',
  'cross_body',
  'shoulder_shrug',
  'neck_rotation',
  'wrist_prayer',
  'upper_back_round',
  'triceps_overhead',
] as const
export type StretchId = (typeof STRETCH_IDS)[number]

/**
 * Stretches the camera can't coach reliably yet, so no plan includes them. Mirrors
 * DISABLED_STRETCH_IDS in src/vision/stretches/index.ts (a test keeps them equal).
 * Their entries below stay, so re-enabling one is deleting its ID here and there.
 */
export const DISABLED_STRETCH_IDS: readonly StretchId[] = ['cross_body']

/** What a plan can contain: Gemini's enum, the prompt's library and the fallback plan. */
export const PLAN_STRETCH_IDS: readonly StretchId[] = STRETCH_IDS.filter((id) => !DISABLED_STRETCH_IDS.includes(id))

/** Where the user says they feel discomfort (onboarding checkboxes). */
export const DISCOMFORT_AREAS = ['neck', 'shoulders', 'upper_back', 'wrists'] as const
export type DiscomfortArea = (typeof DISCOMFORT_AREAS)[number]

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
    instruction: 'Let your ear drop toward your shoulder. Keep both shoulders low and relaxed.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['neck'],
    defaultReason: 'Eases the neck tension that builds up from looking at a screen.',
  },
  side_reach: {
    id: 'side_reach',
    name: 'Overhead side reach',
    instruction: 'Reach one arm up and over your head, and lean gently the other way.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['upper_back', 'shoulders'],
    defaultReason: 'Stretches the sides of your back that stiffen from sitting still.',
  },
  chest_opener: {
    id: 'chest_opener',
    name: 'Chest opener',
    instruction: 'Lace your hands behind your head and open your elbows out wide.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'none',
    areas: ['upper_back', 'shoulders'],
    defaultReason: 'Opens up your chest and counters rounded shoulders from typing.',
  },
  cross_body: {
    id: 'cross_body',
    name: 'Cross-body shoulder stretch',
    instruction: 'Bring one arm across your chest and hug it in with the other hand.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['shoulders', 'upper_back'],
    defaultReason: 'Loosens the back of your shoulders after long stretches at the keyboard.',
  },
  shoulder_shrug: {
    id: 'shoulder_shrug',
    name: 'Shoulder shrugs',
    instruction: 'Lift your shoulders up to your ears, then let them drop all the way down.',
    kind: 'reps',
    holdSeconds: 20,
    reps: SHOULDER_SHRUG_REPS,
    sides: 'none',
    areas: ['shoulders', 'neck'],
    defaultReason: 'Releases tension that creeps into your shoulders and neck while you work.',
  },
  neck_rotation: {
    id: 'neck_rotation',
    name: 'Neck rotation',
    instruction: 'Turn your head to look over your shoulder. Keep your shoulders facing forward.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['neck'],
    defaultReason: 'Loosens the stiffness that builds up from facing one screen all day.',
  },
  wrist_prayer: {
    id: 'wrist_prayer',
    name: 'Prayer wrist stretch',
    instruction: 'Press your palms together in front of your chest, then slowly lower your hands with your elbows out.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'none',
    areas: ['wrists'],
    defaultReason: 'Stretches the wrists and forearms that work hard on the keyboard and mouse.',
  },
  upper_back_round: {
    id: 'upper_back_round',
    name: 'Upper-back stretch',
    instruction: 'Clasp your hands out in front, push them away and round your upper back.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'none',
    areas: ['upper_back', 'shoulders'],
    defaultReason: 'Opens up the space between your shoulder blades after hours of sitting.',
  },
  triceps_overhead: {
    id: 'triceps_overhead',
    name: 'Overhead triceps stretch',
    instruction: 'Raise one elbow up beside your head and gently hold it with your other hand.',
    kind: 'hold',
    holdSeconds: 20,
    sides: 'both',
    areas: ['shoulders', 'upper_back'],
    defaultReason: 'Stretches the backs of your arms and shoulders that tighten from typing.',
  },
}
