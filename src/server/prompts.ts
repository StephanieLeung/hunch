/**
 * Every Gemini prompt, in one place. Pure functions: numbers and enums in,
 * prompt text out. Never images, never free text from the client.
 */

import type { DriftSummary } from '../vision/calibration'
import { PLAN_STRETCHES, type IntroRequest, type PlanRequest, type SideChange, type SummaryRequest } from './coach-schemas'
import { DISCOMFORT_AREA_LABELS, DISCOMFORT_AREAS, PLAN_STRETCH_IDS, STRETCHES, type DiscomfortArea } from './stretch-library'

export interface Prompt {
  system: string
  user: string
}

const pct = (x: number) => `${Math.round(Math.max(0, x) * 100)}%`
const deg = (x: number) => `${Math.max(0, x).toFixed(1)}°`

function listAreas(areas: readonly DiscomfortArea[]): string {
  return areas.map((a) => DISCOMFORT_AREA_LABELS[a]).join(', ')
}

const SPOKEN_RULES = [
  'It is spoken aloud by a voice coach: plain spoken English, no markdown, emoji, lists or stage directions.',
  'You are not a doctor: no diagnoses and no medical claims.',
  'Return JSON: {"text": "..."}.',
]

// ---- Plan -------------------------------------------------------------------

/** How each front-view metric reads in words, and its unit. */
const FRONT_METRICS: Record<keyof DriftSummary['metrics'], { what: string; format: (x: number) => string }> = {
  neckRatio: { what: 'Neck looked shorter (head dropping forward or shoulders creeping up)', format: pct },
  headSizeRatio: { what: 'Head looked closer to the screen', format: pct },
  shoulderTilt: { what: 'Shoulders tilted off level', format: deg },
  headTilt: { what: 'Head tilted to one side', format: deg },
  shoulderY: { what: 'Shoulders sank lower (slumping into the chair or hunching over the keyboard)', format: pct },
  shoulderWidth: { what: 'Leaned back, away from the screen (shoulders looked narrower)', format: pct },
  shoulderShrug: { what: 'Shoulders crept up toward the ears (tension)', format: pct },
}

function describeFront(front: DriftSummary | undefined): string[] {
  if (!front || front.samples === 0) {
    return [
      'Front view: no posture numbers yet. This is a starter plan from the discomfort areas alone, made before the app has watched them work.',
      'In the summary, say it is a starter plan and that it adapts once Hunch has watched them work for a while. Don’t guess how they sit.',
    ]
  }
  const lines = [
    `Front view, while they worked at their desk, compared with their own upright baseline (${front.samples} frames):`,
    `- Slouched ${pct(front.slouchFraction)} of the time.`,
  ]
  for (const key of Object.keys(FRONT_METRICS) as (keyof typeof FRONT_METRICS)[]) {
    const m = front.metrics[key]
    const { what, format } = FRONT_METRICS[key]
    lines.push(
      `- ${what}: ${format(m.meanDeviation)} on average, ${format(m.maxDeviation)} at worst, past the slouch threshold ${pct(m.fractionPast)} of the time.`,
    )
  }
  return lines
}

function describeSide(side: SideChange | undefined): string[] {
  const lines: string[] = []
  if (side?.cvaDropDeg !== undefined) {
    const dir = side.cvaDropDeg >= 0 ? 'further forward' : 'further back'
    lines.push(`- Head sits ${Math.abs(side.cvaDropDeg).toFixed(0)}° ${dir} when relaxed than when sitting up straight.`)
  }
  if (side?.headPitchRiseDeg !== undefined) {
    const dir = side.headPitchRiseDeg >= 0 ? 'more' : 'less'
    lines.push(`- Looks down ${Math.abs(side.headPitchRiseDeg).toFixed(0)}° ${dir} when relaxed.`)
  }
  return lines.length ? ['Side view (profile scan):', ...lines] : []
}

/** Discomfort areas no plan stretch helps (wrists, if wrist_prayer is ever switched off). */
const UNCOVERED_AREAS = DISCOMFORT_AREAS.filter((a) => !PLAN_STRETCH_IDS.some((id) => STRETCHES[id].areas.includes(a)))

/** Plan stretches only: Gemini never sees a disabled one. */
function describeLibrary(): string[] {
  return PLAN_STRETCH_IDS.map((id) => {
    const s = STRETCHES[id]
    const dose = s.kind === 'reps' ? `${s.reps} reps, holdSeconds is ignored` : `hold, ${s.sides === 'both' ? 'each side' : 'once'}`
    return `- ${id}: ${s.name}. Helps: ${listAreas(s.areas)}. (${dose})`
  })
}

export function buildPlanPrompt(req: PlanRequest): Prompt {
  const system = [
    `You are a friendly posture coach in a desk-stretch app. From the user’s posture numbers and discomfort areas, choose ${PLAN_STRETCHES.min} or ${PLAN_STRETCHES.max} stretches for a short guided session.`,
    'Rules:',
    '- Use only stretch ids from the library below, each at most once. Never invent stretches.',
    '- Put the most relevant stretch first.',
    '- reason: one sentence, at most 20 words, speaking to the user as "you", tied to their numbers or discomfort.',
    `- holdSeconds: seconds per side, usually 20–30, longer when the drift is stronger.`,
    '- summary: 1–2 friendly sentences about what you noticed and what the plan focuses on.',
    '- The numbers come from a webcam and are relative to the user’s own upright posture. Treat them as rough, never as a diagnosis.',
    '- You are not a doctor: no diagnoses, no medical claims, no promises to fix or cure anything.',
    '- Only say a stretch helps an area listed under "Helps" for it.',
    ...(UNCOVERED_AREAS.length
      ? [
          `- No stretch in the library helps the ${listAreas(UNCOVERED_AREAS)}. If the user reports discomfort there, don’t claim a stretch helps it; suggest a desk-setup tip in the summary instead (for wrists: keyboard and mouse at elbow height).`,
        ]
      : []),
    '',
    'Stretch library:',
    ...describeLibrary(),
  ].join('\n')

  const areas = req.discomfortAreas.length
    ? `Discomfort reported: ${listAreas(req.discomfortAreas)}.`
    : 'No discomfort reported.'
  const user = [...describeFront(req.front), ...describeSide(req.side), areas].join('\n')

  return { system, user }
}

// ---- Intro ------------------------------------------------------------------

export function buildIntroPrompt(req: IntroRequest): Prompt {
  const system = [
    'You are a warm, upbeat posture coach. Write the spoken intro for a short guided stretch session.',
    '- 1 or 2 short sentences, under 35 words in total.',
    '- Name the first stretch so the user knows what is coming.',
    ...SPOKEN_RULES.map((r) => `- ${r}`),
  ].join('\n')

  const lines = [`Stretches in order: ${req.stretches.map((id) => STRETCHES[id].name).join(', ')}.`]
  lines.push(
    req.discomfortAreas.length
      ? `Discomfort reported: ${listAreas(req.discomfortAreas)}.`
      : 'No discomfort reported.',
  )
  if (req.sessionNumber !== undefined) {
    lines.push(req.sessionNumber === 1 ? 'This is their first session.' : `This is session number ${req.sessionNumber}.`)
  }
  return { system, user: lines.join('\n') }
}

// ---- Summary ----------------------------------------------------------------

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} seconds`
  const minutes = Math.round(seconds / 60)
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

export function buildSummaryPrompt(req: SummaryRequest): Prompt {
  const system = [
    'You are a warm, encouraging posture coach. Write the spoken recap at the end of a guided stretch session.',
    '- 2 or 3 short sentences, under 50 words in total.',
    '- Mention one thing they did well and one gentle tip for next time.',
    '- Use only the numbers given. Never invent stats.',
    ...SPOKEN_RULES.map((r) => `- ${r}`),
  ].join('\n')

  const done = req.stretches.filter((s) => s.completed).length
  const lines = [
    `Session: ${done} of ${req.stretches.length} stretches completed in ${formatDuration(req.durationSeconds)}.`,
  ]
  for (const s of req.stretches) {
    const def = STRETCHES[s.id]
    const parts = [s.completed ? 'completed' : 'not completed']
    // No "of N": the session's target can be lower than the library's (?demo=1 stops at 3).
    if (def.kind === 'reps') parts.push(`${s.reps ?? 0} rep${s.reps === 1 ? '' : 's'}`)
    else parts.push(`in the correct position ${pct(s.inPositionFraction)} of the hold`)
    parts.push(`${s.corrections} form correction${s.corrections === 1 ? '' : 's'}`)
    lines.push(`- ${def.name}: ${parts.join('; ')}.`)
  }
  if (req.workMode) {
    lines.push(
      `Work mode before this break: ${Math.round(req.workMode.minutes)} minutes, ${req.workMode.nudges} posture nudge${req.workMode.nudges === 1 ? '' : 's'}.`,
    )
  }
  return { system, user: lines.join('\n') }
}
