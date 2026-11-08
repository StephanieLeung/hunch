import { Check, Lightbulb, RotateCw } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SidewaysCheckProps {
  status: 'waiting' | 'passed'
  className?: string
}

/**
 * Live "turn sideways" check for the side scan. Capture starts once it passes.
 * The screen-tilt tip is advice only and never blocks.
 */
export function SidewaysCheck({ status, className }: SidewaysCheckProps) {
  const passed = status === 'passed'
  return (
    <div className={cn('flex flex-col gap-4 rounded-3xl border-2 border-border bg-card p-5', className)}>
      <div className="flex items-start gap-4" aria-live="polite">
        <span
          className={cn(
            'grid size-12 shrink-0 place-items-center rounded-full border-2 border-navy transition-colors duration-300',
            passed ? 'bg-teal' : 'bg-butter',
          )}
        >
          {passed ? (
            <Check className="size-6 text-navy" strokeWidth={3} aria-hidden />
          ) : (
            <RotateCw className="size-6 text-navy" aria-hidden />
          )}
        </span>
        <div className="flex flex-col gap-1">
          <p className="font-display text-xl leading-tight font-bold text-foreground">
            {passed ? "You're sideways. Hold still" : 'Turn your chair sideways'}
          </p>
          <p className="text-sm text-muted-foreground">
            {passed
              ? 'The side scan starts now.'
              : 'Face left or right, so the camera sees one ear and one shoulder.'}
          </p>
        </div>
      </div>
      <p className="flex items-start gap-2 rounded-2xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-navy" aria-hidden />
        <span>Tip: tilt your screen roughly upright.</span>
      </p>
    </div>
  )
}
