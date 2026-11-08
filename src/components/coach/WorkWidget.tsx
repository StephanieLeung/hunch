import { Clock, Pause, Play, Square } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Cat, type CatPose } from './Cat'
import { formatClock } from './format'
import type { PostureStatus } from './types'

export interface WorkWidgetProps {
  status: PostureStatus
  /** Time until the next stretch break. */
  nextBreakMs: number
  /** The break is due: the bottom bar offers Start / Later instead of Pause / Stop. */
  breakDue?: boolean
  onPauseToggle?: () => void
  onStop?: () => void
  onStartBreak?: () => void
  /** "Later": push the break back a little. */
  onSnooze?: () => void
  className?: string
}

const COPY: Record<PostureStatus, { title: string; body: string; pose: CatPose }> = {
  good: { title: 'Sitting tall', body: 'Nice. Keep it easy.', pose: 'tall' },
  slouching: { title: 'Little slouch', body: 'Sit up and let your shoulders drop.', pose: 'slouch' },
  away: { title: "Can't see you", body: 'Back in frame when you return.', pose: 'away' },
  paused: { title: 'Paused', body: 'Not watching right now.', pose: 'rest' },
}

const BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-full border-2 border-ink bg-card px-3 text-xs font-semibold text-ink outline-none transition-colors hover:bg-sky-field focus-visible:ring-[3px] focus-visible:ring-ink/45'

/**
 * Work-mode widget, laid out for a ~320×180 Document Picture-in-Picture
 * window. Self-contained: no portals, tooltips or page context. The PiP host
 * must copy the app's stylesheets into the window; openPipWindow does, along
 * with <html data-theme>, and theme changes are pushed to the open window
 * (src/theme-preference.ts), so the widget follows Light / Dark / System.
 *
 * Gold (slouching) is a sticker colour in both themes, so that state keeps
 * navy ink; every other state sits on a themed field and uses ink.
 */
export function WorkWidget({
  status,
  nextBreakMs,
  breakDue = false,
  onPauseToggle,
  onStop,
  onStartBreak,
  onSnooze,
  className,
}: WorkWidgetProps) {
  const copy = COPY[status]
  const paused = status === 'paused'
  return (
    <section
      aria-label="Hunch work mode"
      className={cn(
        'flex h-[180px] w-[320px] flex-col overflow-hidden font-sans transition-colors duration-500',
        status === 'slouching' ? 'bg-posture-nudge text-navy' : status === 'good' ? 'bg-sky-field text-ink' : 'bg-muted text-ink',
        className,
      )}
    >
      <div className="flex min-h-0 flex-1 items-center gap-2 pr-4 pl-2">
        <Cat pose={copy.pose} className="h-[118px] w-[118px] shrink-0 translate-y-2" />
        <div className="flex min-w-0 flex-col gap-0.5" aria-live="polite">
          <p className="flex items-center gap-1.5 font-display text-2xl leading-none font-bold">
            <span
              aria-hidden
              className={cn(
                'size-2.5 shrink-0 rounded-full border-2 border-current',
                status === 'good' && 'bg-posture-good',
                status === 'slouching' && 'bg-current',
                (status === 'away' || paused) && 'bg-transparent',
              )}
            />
            {copy.title}
          </p>
          <p className="text-sm leading-snug">{copy.body}</p>
        </div>
      </div>
      <div className="flex h-12 shrink-0 items-center gap-2 border-t-2 border-ink/15 bg-card/70 px-3 text-ink dark:bg-card">
        {breakDue ? (
          <>
            <p className="mr-auto flex items-center gap-1.5 font-display text-base leading-tight font-bold" role="status">
              <Clock className="size-4" aria-hidden />
              Time to stretch
            </p>
            <button type="button" className={BUTTON} onClick={onSnooze}>
              Later
            </button>
            <button type="button" className={cn(BUTTON, 'bg-primary text-navy hover:bg-pink-hover')} onClick={onStartBreak}>
              Start
            </button>
          </>
        ) : (
          <>
            <p className="mr-auto text-xs leading-tight">
              {paused ? (
                'Break timer paused'
              ) : (
                <>
                  Stretch break in{' '}
                  <span className="font-display text-base font-bold tabular-nums">{formatClock(nextBreakMs)}</span>
                </>
              )}
            </p>
            <button type="button" className={BUTTON} onClick={onPauseToggle}>
              {paused ? <Play className="size-3.5 fill-current" aria-hidden /> : <Pause className="size-3.5 fill-current" aria-hidden />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className={BUTTON} onClick={onStop} aria-label="Stop work mode">
              <Square className="size-3 fill-current" aria-hidden />
              Stop
            </button>
          </>
        )}
      </div>
    </section>
  )
}
