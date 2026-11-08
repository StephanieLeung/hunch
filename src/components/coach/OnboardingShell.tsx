import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { OnboardingStepId, StepStatus } from './types'

export interface OnboardingStep {
  id: OnboardingStepId
  label: string
  status: StepStatus
}

const ONBOARDING_LABELS: Record<OnboardingStepId, string> = {
  front: 'Posture scan',
  discomfort: 'Discomfort',
  plan: 'Plan',
}

/** Builds the onboarding steps with `current` as the active one. `skipped` marks steps a flow leaves out. */
export function onboardingSteps(current: OnboardingStepId, skipped: OnboardingStepId[] = []): OnboardingStep[] {
  const order: OnboardingStepId[] = ['front', 'discomfort', 'plan']
  const at = order.indexOf(current)
  return order.map((id, i) => ({
    id,
    label: ONBOARDING_LABELS[id],
    status: skipped.includes(id) ? 'skipped' : i < at ? 'done' : i === at ? 'current' : 'upcoming',
  }))
}

export function StepProgress({ steps }: { steps: OnboardingStep[] }) {
  const currentIndex = steps.findIndex((s) => s.status === 'current')
  return (
    <nav aria-label="Posture scan progress">
      <p className="sr-only">
        Step {currentIndex + 1} of {steps.length}
      </p>
      <ol className="flex items-center gap-2 sm:gap-3">
        {steps.map((step, i) => (
          <li
            key={step.id}
            // On a phone only the current step's label shows: it keeps its width, the others shrink.
            className={cn('flex min-w-0 flex-1 items-center gap-2 sm:gap-3', step.status === 'current' && 'max-sm:flex-none')}
            aria-current={step.status === 'current' ? 'step' : undefined}
          >
            <span
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-bold font-display',
                step.status === 'done' && 'border-navy bg-teal text-navy',
                step.status === 'current' && 'border-navy bg-butter text-navy',
                step.status === 'upcoming' && 'border-input bg-card text-muted-foreground',
                step.status === 'skipped' && 'border-dashed border-input bg-transparent text-muted-foreground',
              )}
            >
              {step.status === 'done' ? <Check className="size-4 animate-pop" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span
              className={cn(
                'truncate text-base',
                step.status === 'current' ? 'font-semibold text-foreground' : 'text-muted-foreground',
                step.status === 'skipped' && 'line-through decoration-1',
                step.status !== 'current' && 'hidden sm:inline',
              )}
            >
              {step.label}
              {step.status === 'skipped' && <span className="sr-only"> (skipped)</span>}
              {step.status === 'done' && <span className="sr-only"> (done)</span>}
            </span>
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cn('h-0.5 min-w-3 flex-1 rounded-full', step.status === 'done' ? 'animate-grow-x bg-ink' : 'bg-border')}
              />
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export interface OnboardingShellProps {
  steps: OnboardingStep[]
  title: string
  description?: ReactNode
  children: ReactNode
  /** Primary / secondary actions: right-aligned under the content, or under the title in `split`. */
  footer?: ReactNode
  /**
   * `split` puts the title and actions beside the content from lg up (camera steps), so the
   * main button sits next to the camera instead of below a tall 4:3 frame.
   */
  layout?: 'stack' | 'split'
}

export function OnboardingShell({ steps, title, description, children, footer, layout = 'stack' }: OnboardingShellProps) {
  // Keyed on the active step, so each step's heading rises in. The children (camera, pickers)
  // are not keyed: remounting them would reset the camera and its video element.
  const currentId = steps.find((s) => s.status === 'current')?.id
  const header = (
    <div key={currentId} className="animate-rise">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">{title}</h1>
        {description && <div className="text-lg leading-relaxed text-muted-foreground">{description}</div>}
      </header>
    </div>
  )

  if (layout === 'split') {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
        <StepProgress steps={steps} />
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
          <div className="flex flex-col gap-6 lg:order-2 lg:pt-2">
            {header}
            {footer && <div className="flex flex-wrap items-center gap-3">{footer}</div>}
          </div>
          <div className="lg:order-1">{children}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <StepProgress steps={steps} />
      {header}
      <div>{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-6">{footer}</div>}
    </div>
  )
}
