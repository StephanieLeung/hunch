import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Lock, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Cat, type CatPose } from './Cat'
import { HoldRing, type HoldState } from './HoldRing'
import { sideLabel, STRETCHES } from './stretches'
import type { Side, StretchId } from './types'

export interface GuidedSessionProps {
  stretchId: StretchId
  /** The user's side for one-sided stretches. */
  side?: Side
  stepIndex: number
  stepCount: number
  inPosition: boolean
  /** Hold-based stretches. */
  hold?: { progress: number; remainingMs: number; state: HoldState }
  /** Rep-based stretches (shoulder shrugs). `phase` drives the demo cat. */
  reps?: { count: number; target: number; phase: 'up' | 'down' }
  /** Current correction caption (the line the voice is saying), or null. */
  correction?: string | null
  upNext?: { stretchId: StretchId; side?: Side } | null
  /** Camera <video> + skeleton canvas, unmirrored: the session mirrors it. */
  media?: ReactNode
  /** Skip / end controls. */
  actions?: ReactNode
}

function RepCounter({ count, target }: { count: number; target: number }) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-label={`${count} of ${target} reps`}>
      <p className="font-display text-7xl leading-none font-bold text-foreground tabular-nums" aria-hidden>
        {count}
        <span className="text-4xl text-muted-foreground"> / {target}</span>
      </p>
      <ol className="flex flex-wrap justify-center gap-1.5" aria-hidden>
        {Array.from({ length: target }, (_, i) => (
          <li
            key={i}
            className={cn(
              'size-4 rounded-full border-2 border-ink transition-colors duration-200',
              i < count ? 'bg-teal' : 'bg-card',
              // The rep that just landed pops in.
              i === count - 1 && 'animate-pop',
            )}
          />
        ))}
      </ol>
      <p className="text-base font-semibold text-muted-foreground">reps</p>
    </div>
  )
}

export function GuidedSession({
  stretchId,
  side,
  stepIndex,
  stepCount,
  inPosition,
  hold,
  reps,
  correction,
  upNext,
  media,
  actions,
}: GuidedSessionProps) {
  const copy = STRETCHES[stretchId]
  const demoPose: CatPose = reps ? (reps.phase === 'up' ? 'shrug_up' : 'tall') : stretchId
  const SideArrow = side === 'right' ? ArrowRight : ArrowLeft

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">{copy.name}</h1>
          {side && (
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-navy bg-lilac px-3 py-1 font-display text-lg font-bold text-navy">
              <SideArrow className="size-4" strokeWidth={3} aria-hidden />
              {sideLabel(side)}
            </span>
          )}
        </div>
        <p className="max-w-2xl text-lg text-foreground">{copy.instruction}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Camera with the cat demonstrating, inset */}
        <div className="relative">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] border-[3px] border-ink bg-navy-deep dark:border-ink/70">
            <div className="absolute inset-0 -scale-x-100 [&>*]:absolute [&>*]:inset-0 [&>*]:size-full [&>video]:object-cover">
              {media}
            </div>
            <div className="absolute bottom-3 left-3 flex items-end gap-2 rounded-3xl border-2 border-navy bg-sky p-2 pr-3">
              <Cat pose={demoPose} side={side} className="size-20 sm:size-24" />
              <span className="pb-1 font-display text-lg leading-none font-bold text-navy">Like this</span>
            </div>
            <p className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-navy/90 px-3.5 py-2 text-base font-semibold text-white">
              <Lock className="size-4" aria-hidden />
              Video stays on this laptop
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-5 rounded-3xl border-2 border-border bg-card p-6">
          {reps ? (
            <RepCounter count={reps.count} target={reps.target} />
          ) : hold ? (
            <HoldRing {...hold} />
          ) : null}

          {/* Hold stretches only: between reps the shoulders are meant to drop out of "position". */}
          {!reps && (
            <p
              className={cn(
                'inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-lg font-semibold',
                inPosition ? 'border-navy bg-teal text-navy' : 'border-input bg-muted text-foreground',
              )}
            >
              <span aria-hidden className={cn('size-2.5 rounded-full border-2 border-current', inPosition ? 'bg-current' : 'bg-transparent')} />
              {inPosition ? 'In position' : 'Ease back into position'}
            </p>
          )}

          {/* Fixed height so captions never shift the layout */}
          <div className="flex min-h-20 w-full items-center" aria-live="polite">
            {correction && (
              <p className="flex w-full items-start gap-2.5 rounded-2xl bg-butter px-4 py-3 text-lg font-semibold text-navy">
                <MessageCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
                {correction}
              </p>
            )}
          </div>
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-4 border-t border-border pt-5">
        <ol className="flex items-center gap-1.5" aria-label={`Stretch ${stepIndex + 1} of ${stepCount}`}>
          {Array.from({ length: stepCount }, (_, i) => (
            <li
              key={i}
              className={cn(
                'h-2.5 rounded-full border-2 border-ink',
                i === stepIndex ? 'w-6 bg-butter' : i < stepIndex ? 'w-2.5 bg-ink' : 'w-2.5 bg-card',
              )}
            />
          ))}
        </ol>
        {upNext ? (
          <div className="mr-auto flex items-center gap-3">
            <Cat pose={upNext.stretchId} side={upNext.side} className="size-12" />
            <p className="text-muted-foreground">
              Up next
              <span className="block font-display text-lg leading-tight font-bold text-foreground">
                {STRETCHES[upNext.stretchId].name}
                {upNext.side && `, ${sideLabel(upNext.side).toLowerCase()}`}
              </span>
            </p>
          </div>
        ) : (
          <p className="mr-auto text-muted-foreground">Last stretch. Almost there.</p>
        )}
        {actions}
      </footer>
    </div>
  )
}
