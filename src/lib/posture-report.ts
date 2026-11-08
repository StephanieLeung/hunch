/**
 * The after-work report: which parts of posture slipped (from the work-mode
 * drift summary) and how the plan changed from the starter plan. Pure, no
 * DeepSpace imports, so the coach components and /ui can use it.
 *
 * Numbers are relative to the user's own upright baseline and rough (a
 * webcam), so the copy describes habits, never a diagnosis.
 */

import type { Plan, PlanStretch } from '@/server/coach-schemas'
import type { StretchId } from '@/server/stretch-library'
import type { SlouchMetricKey } from '@/vision/config'
import type { DriftSummary } from '@/vision/calibration'

export type PostureIssueId = 'head_forward' | 'sinking' | 'leaning_back' | 'shrugging' | 'uneven_shoulders' | 'head_tilt'

export interface PostureIssue {
  id: PostureIssueId
  /** Short title, e.g. "Head drifting forward". */
  label: string
  /** One plain line on what it looks like. */
  detail: string
  /** Share of the tracked time it was past the slouch threshold (0..1). */
  share: number
}

/** Each issue and the metrics that show it; a grouped issue takes its worst metric. */
const ISSUES: { id: PostureIssueId; label: string; detail: string; metrics: SlouchMetricKey[] }[] = [
  {
    id: 'head_forward',
    label: 'Head drifting forward',
    detail: 'Your head crept toward the screen or dropped down.',
    metrics: ['neckRatio', 'headSizeRatio'],
  },
  { id: 'sinking', label: 'Sinking into your chair', detail: 'Your shoulders sank lower than when you sat tall.', metrics: ['shoulderY'] },
  { id: 'leaning_back', label: 'Leaning back', detail: 'You reclined away from the screen.', metrics: ['shoulderWidth'] },
  { id: 'shrugging', label: 'Shoulders creeping up', detail: 'Your shoulders rose toward your ears.', metrics: ['shoulderShrug'] },
  { id: 'uneven_shoulders', label: 'Leaning to one side', detail: 'One shoulder sat lower than the other.', metrics: ['shoulderTilt'] },
  { id: 'head_tilt', label: 'Head tilted', detail: 'Your head leaned to one side.', metrics: ['headTilt'] },
]

/** Below this share an issue is noise, not a habit. */
export const ISSUE_MIN_SHARE = 0.05

/** The issues that showed up, worst first. Empty when posture held or there's no data. */
export function postureIssues(drift: DriftSummary | null | undefined, minShare: number = ISSUE_MIN_SHARE): PostureIssue[] {
  if (!drift || drift.samples === 0) return []
  return ISSUES.map(({ metrics, ...issue }) => ({
    ...issue,
    share: Math.max(...metrics.map((k) => drift.metrics[k].fractionPast)),
  }))
    .filter((i) => i.share >= minShare)
    .sort((a, b) => b.share - a.share)
}

export interface PlanChange {
  /** In the new plan, not the old one (new plan order). */
  added: PlanStretch[]
  /** In both (new plan order). */
  kept: PlanStretch[]
  /** In the old plan only (old plan order). */
  removed: StretchId[]
  /** Nothing added or removed: the same stretches (maybe re-ordered or re-timed). */
  same: boolean
}

export function comparePlans(before: Plan | null | undefined, after: Plan): PlanChange {
  const old = new Set(before?.stretches.map((s) => s.id) ?? [])
  const next = new Set(after.stretches.map((s) => s.id))
  const added = after.stretches.filter((s) => !old.has(s.id))
  const kept = after.stretches.filter((s) => old.has(s.id))
  const removed = (before?.stretches ?? []).map((s) => s.id).filter((id) => !next.has(id))
  return { added, kept, removed, same: added.length === 0 && removed.length === 0 }
}
