/**
 * What the coach says when Gemini can't: no key, a failed call, or output that
 * didn't validate. Pure and deterministic, so the demo never dead-ends.
 */

import type { IntroRequest, Plan, PlanStretch, SummaryRequest } from './coach-schemas'
import { DISCOMFORT_AREA_LABELS, PLAN_STRETCH_IDS, STRETCHES, type DiscomfortArea, type StretchId } from './stretch-library'

/** Fills `sides` and `reps` from the library. Shared with the Gemini path in coach-routes. */
export function toPlanStretch(id: StretchId, reason: string, holdSeconds: number): PlanStretch {
  const def = STRETCHES[id]
  return {
    id,
    reason,
    holdSeconds,
    sides: def.sides,
    ...(def.kind === 'reps' ? { reps: def.reps } : {}),
  }
}

/** Order used when nothing else decides (and to break ties). Disabled stretches are dropped. */
const DEFAULT_ORDER: readonly StretchId[] = (
  [
    'neck_tilt',
    'chest_opener',
    'shoulder_shrug',
    'upper_back_round',
    'neck_rotation',
    'wrist_prayer',
    'triceps_overhead',
    'cross_body',
    'side_reach',
  ] as const
).filter((id) => PLAN_STRETCH_IDS.includes(id))
const FALLBACK_PLAN_SIZE = 4

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/**
 * Every picked area gets a stretch first (wrists' one stretch would otherwise lose to two-area
 * ones), then the best of the rest. Stretches that help more of the areas come first; ties keep
 * DEFAULT_ORDER.
 */
export function fallbackPlan(areas: readonly DiscomfortArea[]): Plan {
  const wanted = new Set(areas)
  const score = (id: StretchId) => STRETCHES[id].areas.filter((a) => wanted.has(a)).length
  const ranked = [...DEFAULT_ORDER].sort((a, b) => score(b) - score(a))
  const picked = new Set<StretchId>()
  for (const area of areas) {
    if ([...picked].some((id) => STRETCHES[id].areas.includes(area))) continue
    const best = ranked.find((id) => STRETCHES[id].areas.includes(area))
    if (best) picked.add(best)
  }
  for (const id of ranked) if (picked.size < FALLBACK_PLAN_SIZE) picked.add(id)
  const ids = ranked.filter((id) => picked.has(id)).slice(0, FALLBACK_PLAN_SIZE)

  // Name only the areas the chosen stretches actually help.
  const helps = (a: DiscomfortArea) => ids.some((id) => STRETCHES[id].areas.includes(a))
  const covered = areas.filter(helps).map((a) => DISCOMFORT_AREA_LABELS[a])
  let summary = covered.length
    ? `Here's a starter plan focused on your ${joinWords(covered)}.`
    : `Here's a balanced starter plan for desk posture.`
  if (wanted.has('wrists') && !helps('wrists')) {
    summary += ' None of these stretches target your wrists, so try keeping your keyboard and mouse at elbow height.'
  }

  return {
    stretches: ids.map((id) => toPlanStretch(id, STRETCHES[id].defaultReason, STRETCHES[id].holdSeconds)),
    summary,
  }
}

export function fallbackIntro(req: IntroRequest): string {
  const first = STRETCHES[req.stretches[0]].name.toLowerCase()
  const greeting = req.sessionNumber && req.sessionNumber > 1 ? 'Welcome back!' : "Let's take a quick stretch break."
  return `${greeting} First up: ${first}.`
}

export function fallbackSummary(req: SummaryRequest): string {
  const done = req.stretches.filter((s) => s.completed)
  if (done.length === 0) {
    return "Thanks for giving it a go. Even a short break helps, so let's go a little further next time."
  }
  const holds = done.filter((s) => STRETCHES[s.id].kind === 'hold')
  const form = holds.length ? holds.reduce((sum, s) => sum + s.inPositionFraction, 0) / holds.length : null
  const formText = form === null ? '' : ` and held good form ${Math.round(Math.min(1, form) * 100)}% of the time`
  const tip =
    form !== null && form < 0.6
      ? 'Next time, settle into each position before the timer starts.'
      : 'Keep it up, and take your next break in about an hour.'
  return `Nice work! You finished ${done.length} of ${req.stretches.length} stretches${formText}. ${tip}`
}
