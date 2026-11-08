import { Check, Pause } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatSeconds } from './format'

export type HoldState = 'holding' | 'paused' | 'done'

export interface HoldRingProps {
  /** 0 → 1, how much of the hold is complete. */
  progress: number
  remainingMs: number
  state: HoldState
  className?: string
}

/**
 * The hold timer. It only advances while the user is in position; paused is
 * obvious without colour: the track turns dashed, the arc dims, and a pause
 * glyph and label replace "seconds".
 */
export function HoldRing({ progress, remainingMs, state, className }: HoldRingProps) {
  const r = 88
  const c = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, progress))
  const secs = formatSeconds(remainingMs)
  const paused = state === 'paused'
  const done = state === 'done'
  const valueText = done ? 'Hold complete' : paused ? `Paused, ${secs} seconds left` : `${secs} seconds left`

  return (
    <div
      className={cn('relative aspect-square w-full max-w-[15rem]', className)}
      role="progressbar"
      aria-label="Hold timer"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p * 100)}
      aria-valuetext={valueText}
    >
      <svg viewBox="0 0 200 200" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle
          cx={100}
          cy={100}
          r={r}
          fill="none"
          strokeWidth={14}
          className={cn('transition-colors duration-300', paused ? 'stroke-input' : 'stroke-sky-field')}
          strokeDasharray={paused ? '2 14' : undefined}
          strokeLinecap="round"
        />
        {/* An ink edge under the teal arc (navy by day, chalk at night), so it reads on white and sky
            (teal alone is ~1.4:1). */}
        <circle
          cx={100}
          cy={100}
          r={r}
          fill="none"
          strokeWidth={19}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          className={cn(
            'stroke-ink transition-[stroke-dashoffset,opacity] duration-300 ease-linear',
            (paused || p === 0) && 'opacity-0',
          )}
        />
        <circle
          cx={100}
          cy={100}
          r={r}
          fill="none"
          strokeWidth={14}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          className={cn(
            'transition-[stroke-dashoffset,opacity] duration-300 ease-linear',
            done ? 'stroke-teal' : paused ? 'stroke-ink opacity-30' : 'stroke-teal',
            // At 0 the empty dash still draws its round cap: a stray dot at 12 o'clock.
            p === 0 && 'opacity-0',
          )}
        />
      </svg>
      {done && (
        // One ripple out from the finished disc. Decorative: the state is in aria-valuetext.
        <span aria-hidden className="pointer-events-none absolute inset-8 animate-ripple rounded-full border-[6px] border-teal" />
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
        {done ? (
          <>
            <span className="grid size-16 animate-pop place-items-center rounded-full border-2 border-navy bg-teal">
              <Check className="size-8 text-navy" strokeWidth={3} aria-hidden />
            </span>
            <span className="font-display text-lg font-bold text-foreground">Done</span>
          </>
        ) : (
          <>
            <span
              className={cn(
                'font-display text-7xl leading-none font-bold tabular-nums transition-opacity duration-300',
                paused ? 'text-muted-foreground' : 'text-foreground',
              )}
            >
              {secs}
            </span>
            <span
              key={paused ? 'paused' : 'live'}
              className={cn(
                'inline-flex items-center gap-1.5 text-lg font-semibold',
                paused && 'animate-[appear_300ms_ease-out_both]',
                paused ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {paused ? (
                <>
                  <Pause className="size-4 fill-current" aria-hidden />
                  Paused
                </>
              ) : (
                'seconds'
              )}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
