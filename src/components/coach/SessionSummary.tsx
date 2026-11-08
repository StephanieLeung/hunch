import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Cat } from './Cat'
import { formatPercent } from './format'

export interface SessionSummaryProps {
  completed: number
  total: number
  /** Share of hold time spent in the correct position, 0 → 1. */
  inPositionFraction: number
  /** Posture nudges in the work-mode run before this break; omit when the session didn't come from work mode. */
  nudges?: number
  /** Gemini's recap, also spoken. */
  recap: string
  actions?: ReactNode
}

export function SessionSummary({ completed, total, inPositionFraction, nudges, recap, actions }: SessionSummaryProps) {
  const facts = [
    { value: `${completed} of ${total}`, label: 'stretches done' },
    { value: formatPercent(inPositionFraction), label: 'of hold time in position' },
    ...(nudges === undefined
      ? []
      : [{ value: String(nudges), label: nudges === 1 ? 'posture nudge before this break' : 'posture nudges before this break' }]),
  ]
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-end">
        <Cat pose="chest_opener" className="size-36 shrink-0" />
        <div className="flex flex-col gap-3">
          <h1 className="text-5xl leading-none font-bold text-foreground">Session done</h1>
          <p className="relative rounded-3xl rounded-bl-md bg-butter px-5 py-4 text-lg text-navy">{recap}</p>
        </div>
      </div>

      <dl
        className={cn(
          'grid grid-cols-1 divide-y divide-border rounded-3xl border-2 border-border bg-card sm:divide-x sm:divide-y-0',
          facts.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
        )}
      >
        {facts.map((f) => (
          <div key={f.label} className="flex flex-col gap-0.5 px-5 py-4">
            <dt className="order-2 text-sm text-muted-foreground">{f.label}</dt>
            <dd className="order-1 font-display text-4xl leading-none font-bold text-foreground tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
      <p className="-mt-5 text-xs text-muted-foreground">Rough numbers from the camera, not a medical measure.</p>

      {actions && <div className="flex flex-wrap justify-end gap-3">{actions}</div>}
    </div>
  )
}
