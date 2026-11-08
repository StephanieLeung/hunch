import { comparePlans, postureIssues, type PostureIssue } from '@/lib/posture-report'
import type { DriftSummary } from '@/vision/calibration'
import { Cat } from './Cat'
import { formatPercent } from './format'
import { STRETCHES } from './stretches'
import type { Plan, PlanStretch } from './types'

export interface WorkReportProps {
  /** How they sat this work session vs their baseline (work mode's drift summary). */
  drift: DriftSummary | null
  /** Time tracked at the desk, for the subtitle. */
  minutesLabel?: string
  /** The plan before work mode personalized it (the starter plan). */
  before?: Plan | null
  /** The personalized plan. Leave out to show posture only. */
  after?: Plan | null
}

/**
 * After work mode: which parts of posture slipped (worst first, as a share of the time), and,
 * once the plan has been personalized, how it changed from the starter plan. Butter bars, not
 * gold: these are habits over a session, not a sustained slouch happening now.
 */
export function WorkReport({ drift, minutesLabel, before, after }: WorkReportProps) {
  const issues = postureIssues(drift)
  return (
    <section className="flex flex-col gap-6 rounded-3xl border-2 border-border bg-card p-6" aria-label="Work session report">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-2xl leading-tight font-bold text-foreground">How you sat</h2>
        <p className="text-sm text-muted-foreground">
          Compared with your own upright posture{minutesLabel ? `, over ${minutesLabel}` : ''}. Rough numbers from your
          webcam, not a diagnosis.
        </p>
      </div>

      {issues.length === 0 ? (
        <div className="flex items-center gap-4">
          <Cat pose="tall" className="size-16 shrink-0" />
          <p className="font-display text-xl leading-tight font-bold text-foreground">
            You stayed close to your upright posture. Nice.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {issues.map((issue) => (
            <IssueRow key={issue.id} issue={issue} />
          ))}
        </ul>
      )}

      {after && <PlanChanges before={before ?? null} after={after} />}
    </section>
  )
}

function IssueRow({ issue }: { issue: PostureIssue }) {
  const pct = formatPercent(issue.share)
  return (
    <li className="flex flex-col gap-2">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{issue.label}</p>
          <p className="text-sm text-muted-foreground">{issue.detail}</p>
        </div>
        <p className="shrink-0 text-right leading-none text-foreground">
          <span className="font-display text-2xl font-bold tabular-nums">{pct}</span>
          <span className="block text-xs text-muted-foreground">of the time</span>
        </p>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full border-2 border-ink bg-card"
        role="progressbar"
        aria-label={`${issue.label}: ${pct} of the time`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(issue.share * 100)}
      >
        <div className="h-full rounded-full bg-butter" style={{ width: pct }} />
      </div>
    </li>
  )
}

function PlanChanges({ before, after }: { before: Plan | null; after: Plan }) {
  const change = comparePlans(before, after)
  return (
    <div className="flex flex-col gap-3 border-t-2 border-border pt-5">
      <h3 className="font-display text-xl leading-tight font-bold text-foreground">How your plan changed</h3>
      <p className="text-base text-foreground">{after.summary}</p>
      {change.same && before && (
        <p className="text-sm text-muted-foreground">Same stretches as your starter plan, now tuned to how you sat.</p>
      )}
      <ol className="flex flex-col divide-y divide-border">
        {after.stretches.map((s) => (
          <StretchChange key={s.id} stretch={s} tag={change.added.includes(s) && before ? 'New' : 'Kept'} />
        ))}
        {change.removed.map((id) => (
          <li key={id} className="flex items-center gap-3 py-2.5">
            <Cat pose={id} className="size-11 shrink-0 opacity-50" />
            <span className="min-w-0 flex-1 truncate text-muted-foreground line-through decoration-1">
              {STRETCHES[id].name}
            </span>
            <Tag>Dropped</Tag>
          </li>
        ))}
      </ol>
    </div>
  )
}

function StretchChange({ stretch, tag }: { stretch: PlanStretch; tag: 'New' | 'Kept' }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Cat pose={stretch.id} className="size-11 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-foreground">{STRETCHES[stretch.id].name}</span>
        {tag === 'New' && <span className="text-sm text-muted-foreground">{stretch.reason}</span>}
      </div>
      <Tag tone={tag === 'New' ? 'sky' : 'lilac'}>{tag}</Tag>
    </li>
  )
}

function Tag({ tone, children }: { tone?: 'sky' | 'lilac'; children: string }) {
  return (
    <span
      className={
        tone === 'sky'
          ? 'shrink-0 rounded-full border-2 border-navy bg-sky px-2.5 py-0.5 text-xs font-semibold text-navy'
          : tone === 'lilac'
            ? 'shrink-0 rounded-full bg-lilac px-2.5 py-0.5 text-xs font-semibold text-navy'
            : 'shrink-0 rounded-full border-2 border-dashed border-input px-2.5 py-0.5 text-xs font-semibold text-muted-foreground'
      }
    >
      {children}
    </span>
  )
}
