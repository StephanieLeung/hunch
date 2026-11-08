import type { CSSProperties, ReactNode } from 'react'
import { Cat } from './Cat'
import { sidesLabel, STRETCHES } from './stretches'
import type { Plan, PlanStretch } from './types'

function Meta({ stretch }: { stretch: PlanStretch }) {
  const sides = sidesLabel(stretch.sides)
  // The plan carries its own rep target (rep stretches only), so it matches what the session counts to.
  const amount = stretch.reps ? `${stretch.reps} reps` : `${stretch.holdSeconds}s hold`
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className="rounded-full bg-sky px-3 py-0.5 text-sm font-semibold text-navy">{amount}</span>
      {sides && <span className="rounded-full bg-lilac px-3 py-0.5 text-sm font-semibold text-navy">{sides}</span>}
    </span>
  )
}

export interface PlanViewProps {
  plan: Plan | null
  /** One line above the plan, e.g. the starter-plan note or a rough number about how they sit. */
  insight?: string
  /** Small print under the insight, e.g. "A rough number, not a diagnosis." when it holds a number. */
  insightNote?: string
  /** Short preview for the home hub. */
  compact?: boolean
  actions?: ReactNode
}

export function PlanView({ plan, insight, insightNote, compact = false, actions }: PlanViewProps) {
  if (!plan || plan.stretches.length === 0) {
    return (
      <div className="flex items-center gap-4 rounded-3xl border-2 border-dashed border-input px-5 py-6">
        <Cat pose="rest" className="size-16 shrink-0" />
        <div>
          <p className="font-display text-xl leading-tight font-bold text-foreground">No plan yet</p>
          <p className="text-sm text-muted-foreground">Your stretches show up here after your posture scan.</p>
        </div>
      </div>
    )
  }

  if (compact) {
    // Every stretch; a long plan scrolls inside the list (about four rows) instead of being cut.
    return (
      <div className="flex flex-col gap-3">
        <ol
          className="@container flex max-h-72 flex-col divide-y divide-border overflow-y-auto overscroll-contain pr-1"
          tabIndex={0}
          aria-label="Stretches in your plan"
        >
          {plan.stretches.map((s, i) => (
            // Narrow (a phone): the chips go under the name instead of squeezing it to "Nec…".
            <li
              key={s.id}
              className="animate-rise grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-2.5 @sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              style={{ '--i': i } as CSSProperties}
            >
              <Cat pose={s.id} className="row-span-2 size-11 shrink-0 @sm:row-span-1" />
              <span className="min-w-0 font-semibold text-foreground">
                <span className="sr-only">{i + 1}. </span>
                {STRETCHES[s.id].name}
              </span>
              <Meta stretch={s} />
            </li>
          ))}
        </ol>
        {actions && <div className="flex flex-wrap gap-3 pt-1">{actions}</div>}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-2xl text-lg text-foreground">{plan.summary}</p>
      {insight && (
        <div className="animate-rise flex max-w-2xl items-center gap-4 rounded-3xl bg-butter px-5 py-4">
          <span className="flex shrink-0 items-end" aria-hidden>
            <Cat pose="slouch" className="size-14" />
            <Cat pose="tall" className="-ml-3 size-14" />
          </span>
          <div className="flex flex-col">
            <p className="font-display text-xl leading-tight font-bold text-navy">{insight}</p>
            {insightNote && <p className="text-sm text-navy">{insightNote}</p>}
          </div>
        </div>
      )}
      <ol className="flex flex-col divide-y divide-border rounded-3xl border-2 border-border bg-card">
        {plan.stretches.map((s, i) => (
          <li key={s.id} className="animate-rise flex items-start gap-4 px-5 py-4" style={{ '--i': i } as CSSProperties}>
            <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink font-display text-base font-bold text-ink">
              {i + 1}
            </span>
            <Cat pose={s.id} className="size-16 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="font-display text-xl leading-tight font-bold text-foreground">{STRETCHES[s.id].name}</p>
              <p className="text-sm text-muted-foreground">{s.reason}</p>
              <Meta stretch={s} />
            </div>
          </li>
        ))}
      </ol>
      {actions && <div className="flex flex-wrap justify-end gap-3">{actions}</div>}
    </div>
  )
}
