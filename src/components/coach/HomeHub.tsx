import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Cat, type CatPose } from './Cat'
import { PlanView } from './PlanView'
import type { JourneyStage, Plan } from './types'

const STAGES: { id: JourneyStage; label: string; pose: CatPose }[] = [
  { id: 'scan', label: 'Scan', pose: 'tall' },
  { id: 'plan', label: 'Plan', pose: 'chest_opener' },
  { id: 'work', label: 'Work mode', pose: 'tall' },
  { id: 'stretch', label: 'Stretch', pose: 'side_reach' },
]

const NEXT: Record<JourneyStage, { title: string; body: string }> = {
  scan: {
    title: 'Start with a posture scan',
    body: 'Sit tall for five seconds, then tell us where it aches. That is all it takes to get a plan.',
  },
  plan: { title: 'Your plan is ready', body: 'Three or four stretches picked for how you sit. Take a look before you start.' },
  work: {
    title: 'Start work mode',
    body: 'A tiny window sits on top of your work and nudges you gently when you slouch.',
  },
  stretch: { title: 'Time for a stretch', body: "You've been sitting a while. Your next stretch break is ready." },
}

export interface HomeHubProps {
  stage: JourneyStage
  plan: Plan | null
  name?: string
  /** The next-step call to action (a link or button). */
  action: ReactNode
  /** Secondary actions under the plan preview. */
  planActions?: ReactNode
}

export function HomeHub({ stage, plan, name, action, planActions }: HomeHubProps) {
  const at = STAGES.findIndex((s) => s.id === stage)
  const next = NEXT[stage]
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">{name ? `Hi, ${name}` : 'Welcome'}</h1>

      {/* The loop, with the cat sitting on the current step */}
      <ol className="grid grid-cols-4 gap-2" aria-label="Your progress">
        {STAGES.map((s, i) => {
          const current = i === at
          const done = i < at
          return (
            <li key={s.id} className="flex flex-col items-center gap-2" aria-current={current ? 'step' : undefined}>
              <div className="flex h-16 items-end sm:h-20">
                {current && <Cat pose={s.pose} className="size-16 animate-rise sm:size-20" />}
              </div>
              <div className="flex w-full items-center">
                <span
                  className={cn(
                    'h-1 flex-1 rounded-full',
                    i === 0 ? 'invisible' : done || current ? 'bg-ink' : 'bg-border',
                    (done || current) && 'animate-grow-x',
                  )}
                />
                <span
                  className={cn(
                    'size-4 shrink-0 rounded-full border-2',
                    current ? 'border-ink bg-butter' : done ? 'border-ink bg-ink' : 'border-input bg-card',
                  )}
                />
                <span
                  className={cn(
                    'h-1 flex-1 rounded-full',
                    i === STAGES.length - 1 ? 'invisible' : done ? 'bg-ink' : 'bg-border',
                    done && 'animate-grow-x',
                  )}
                />
              </div>
              <span className={cn('text-base', current ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {s.label}
                {done && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          )
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="flex flex-col items-start gap-4 rounded-3xl bg-sky-field p-6 sm:p-8" aria-labelledby="next-step">
          <h2 id="next-step" className="text-3xl leading-tight font-bold text-ink">
            {next.title}
          </h2>
          <p className="max-w-md text-lg text-ink">{next.body}</p>
          <div className="pt-1">{action}</div>
        </section>
        <section className="flex flex-col gap-3 rounded-3xl border-2 border-border bg-card p-6" aria-labelledby="plan-preview">
          <h2 id="plan-preview" className="text-2xl leading-tight font-bold text-foreground">
            Your plan
          </h2>
          <PlanView plan={plan} compact actions={planActions} />
        </section>
      </div>
    </div>
  )
}
