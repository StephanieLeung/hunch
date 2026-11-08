import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Cat } from './Cat'
import { CountUp } from './CountUp'
import { formatPercent } from './format'

export interface SessionSummaryProps {
  completed: number
  total: number
  /** Share of hold time spent in the correct position, 0 → 1. */
  inPositionFraction: number
  /** Posture nudges in the work-mode run before this break; omit when the session didn't come from work mode. */
  nudges?: number
  /** Gemini's recap, also spoken. Null while it is being written. */
  recap: string | null
  actions?: ReactNode
}

// The facts rise on this schedule (420ms lead-in, 70ms per row); each count starts with its row.
const FACTS_DELAY_MS = 420
const FACT_STEP_MS = 70

export function SessionSummary({ completed, total, inPositionFraction, nudges, recap, actions }: SessionSummaryProps) {
  const facts = [
    { value: `${completed} of ${total}`, label: 'stretches done' },
    { value: formatPercent(inPositionFraction), label: 'of hold time in position' },
    ...(nudges === undefined
      ? []
      : [{ value: String(nudges), label: nudges === 1 ? 'posture nudge before this break' : 'posture nudges before this break' }]),
  ]
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 sm:px-6">
      {/* The ending: the cat opening up on a sky field, saying the recap it just spoke. */}
      <section className="animate-rise flex flex-col items-center gap-6 rounded-[2rem] bg-sky-field px-6 py-8 sm:flex-row sm:items-end sm:px-10 sm:py-10">
        <Cat pose="chest_opener" className="size-44 shrink-0 sm:size-52" />
        <div className="flex w-full flex-col gap-4">
          <h1 className="text-5xl leading-none font-extrabold text-ink sm:text-6xl">Session done</h1>
          {/* Keyed on the recap, so the bubble pops when the text lands, not on the placeholder. */}
          <p
            key={recap ?? 'pending'}
            className={cn(
              'origin-bottom-left rounded-3xl rounded-bl-md border-2 border-navy bg-butter px-5 py-4 text-xl leading-relaxed text-navy',
              recap !== null && 'animate-pop',
            )}
          >
            {recap ?? 'Writing your recap…'}
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-2">
        <dl
          className={cn(
            'grid grid-cols-1 divide-y-2 divide-border border-y-2 border-border sm:divide-x-2 sm:divide-y-0',
            facts.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
          )}
        >
          {facts.map((f, i) => (
            <div
              key={f.label}
              className="animate-rise flex flex-col gap-1 py-4 sm:px-5 sm:first:pl-0"
              style={{ '--i': i, '--delay': `${FACTS_DELAY_MS}ms` } as CSSProperties}
            >
              <dt className="order-2 text-muted-foreground">{f.label}</dt>
              <dd className="order-1 font-display text-5xl leading-none font-bold text-foreground tabular-nums">
                <CountUp value={f.value} delay={FACTS_DELAY_MS + i * FACT_STEP_MS} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">Rough numbers from the camera, not a medical measure.</p>
      </div>

      {actions && <div className="flex flex-wrap justify-end gap-3">{actions}</div>}
    </div>
  )
}
