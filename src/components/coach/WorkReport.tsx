import { useId, type CSSProperties } from 'react'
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
  /** One line on what the rebuild was based on ("You drifted out of your upright posture 40%…"). */
  insight?: string
}

/**
 * After work mode: once the plan has been personalized, the plan change comes first, on a sky
 * field (the moment the demo is about: what changed and why). Then which parts of posture
 * slipped, worst first, as a share of the time. Butter bars, not gold: these are habits over a
 * session, not a sustained slouch happening now.
 */
export function WorkReport({ drift, minutesLabel, before, after, insight }: WorkReportProps) {
  const issues = postureIssues(drift)
  return (
    <div className="flex flex-col gap-6">
      {after && <PlanUpdate before={before ?? null} after={after} insight={insight} />}

      <section className="flex flex-col gap-6 rounded-3xl border-2 border-border bg-card p-6" aria-label="How you sat">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl leading-tight font-bold text-foreground">How you sat</h2>
          <p className="text-muted-foreground">
            Compared with your own upright posture{minutesLabel ? `, over ${minutesLabel}` : ''}. Rough numbers from
            your webcam, not a diagnosis.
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
          <ul className="flex flex-col gap-5">
            {issues.map((issue, i) => (
              <IssueRow key={issue.id} issue={issue} index={i} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function IssueRow({ issue, index }: { issue: PostureIssue; index: number }) {
  const pct = formatPercent(issue.share)
  return (
    <li className="animate-rise flex flex-col gap-2" style={{ '--i': index } as CSSProperties}>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{issue.label}</p>
          <p className="text-muted-foreground">{issue.detail}</p>
        </div>
        <p className="shrink-0 text-right leading-none text-foreground">
          <span className="font-display text-3xl font-bold tabular-nums">{pct}</span>
          <span className="block pt-1 text-sm text-muted-foreground">of the time</span>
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

/**
 * The plan rebuild, side by side: the starter plan (dropped stretches struck through) and the
 * plan now, every stretch with its reason. Big enough to read over someone's shoulder.
 */
function PlanUpdate({ before, after, insight }: { before: Plan | null; after: Plan; insight?: string }) {
  const change = comparePlans(before, after)
  const dropped = new Set(change.removed)
  const titleId = useId()
  return (
    <section
      className="@container flex flex-col gap-6 rounded-[2rem] bg-sky-field px-6 py-7 sm:px-8 sm:py-8"
      aria-labelledby={titleId}
    >
      <div className="flex max-w-2xl flex-col gap-2">
        <h2 id={titleId} className="text-4xl leading-none font-extrabold text-ink sm:text-5xl">
          Your plan changed
        </h2>
        {insight && <p className="pt-1 text-xl leading-snug font-semibold text-ink sm:text-2xl">{insight}</p>}
        <p className="text-lg leading-relaxed text-ink">{after.summary}</p>
        {change.same && before && (
          <p className="text-ink/80">Same stretches as your starter plan, now tuned to how you sat.</p>
        )}
      </div>

      <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @3xl:gap-8">
        {before && (
          <div className="flex flex-col gap-3">
            <h3 className="text-lg leading-tight font-bold text-ink">Starter plan</h3>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 @3xl:flex-col">
              {before.stretches.map((s) => (
                <li key={s.id} className="flex items-center gap-2.5">
                  <Cat pose={s.id} className={dropped.has(s.id) ? 'size-10 shrink-0 opacity-45' : 'size-10 shrink-0'} />
                  <span
                    className={
                      dropped.has(s.id) ? 'text-ink/70 line-through decoration-2 decoration-ink/60' : 'text-ink'
                    }
                  >
                    {STRETCHES[s.id].name}
                    {dropped.has(s.id) && <span className="sr-only"> (dropped)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <h3 className="text-lg leading-tight font-bold text-ink">Your plan now</h3>
          <ol className="flex flex-col gap-3">
            {after.stretches.map((s) => (
              <StretchNow key={s.id} stretch={s} isNew={!!before && change.added.includes(s)} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

function StretchNow({ stretch, isNew }: { stretch: PlanStretch; isNew: boolean }) {
  return (
    <li className="flex items-start gap-4 rounded-3xl border-2 border-navy bg-card px-4 py-3 dark:border-ink/40">
      <Cat pose={stretch.id} className="size-14 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-xl leading-tight font-bold text-foreground">
            {STRETCHES[stretch.id].name}
          </span>
          {isNew && (
            <span className="rounded-full border-2 border-navy bg-butter px-2.5 py-0.5 text-sm font-semibold text-navy">
              New
            </span>
          )}
        </div>
        <span className="text-foreground">{stretch.reason}</span>
      </div>
    </li>
  )
}
