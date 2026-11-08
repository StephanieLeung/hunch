import { useEffect, useRef, type ReactNode } from 'react'
import { Check, CameraOff, Lock, ScanFace } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Cat } from './Cat'
import { formatSeconds } from './format'

export type CameraStatus = 'starting' | 'live' | 'capturing' | 'done' | 'failed' | 'blocked'

export interface CameraStageProps {
  /** The <video> (and skeleton <canvas>) to show. */
  media?: ReactNode
  /** Selfie mirror for the media slot; false for media that mirrors itself (the engine's view). Overlays are never mirrored. */
  mirrored?: boolean
  status: CameraStatus
  /** Big instruction while capturing, e.g. "Sit up straight". */
  prompt?: string
  detail?: string
  countdown?: { remainingMs: number; totalMs: number }
  /** Shown on failed / blocked. */
  onRetry?: () => void
  /** What went wrong when the camera didn't start (status `blocked`). Defaults to a permission block. */
  problem?: { title: string; body: string }
  className?: string
}

function CountdownRing({ remainingMs, totalMs }: { remainingMs: number; totalMs: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  const left = totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 0
  return (
    <div className="relative grid size-20 place-items-center rounded-full bg-card shadow-[0_6px_16px_-6px_rgba(18,50,80,0.5)]" role="timer" aria-label={`${formatSeconds(remainingMs)} seconds left`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx={32} cy={32} r={r} fill="none" strokeWidth={6} className="stroke-sky-field" />
        <circle
          cx={32}
          cy={32}
          r={r}
          fill="none"
          strokeWidth={6}
          strokeLinecap="round"
          className="stroke-ink transition-[stroke-dashoffset] duration-200 ease-linear"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - left)}
        />
      </svg>
      <span className="font-display text-3xl leading-none font-bold text-ink tabular-nums">{formatSeconds(remainingMs)}</span>
    </div>
  )
}

function StageMessage({
  icon,
  title,
  body,
  action,
  alert = false,
}: {
  icon: ReactNode
  title: string
  body: string
  action?: ReactNode
  /** Announce it when it appears (a failure the user didn't ask for). */
  alert?: boolean
}) {
  return (
    <div
      className="absolute inset-0 grid place-items-center bg-sky-field/95 p-4 text-center @sm:p-6"
      role={alert ? 'alert' : undefined}
    >
      {/* A phone-width stage is only ~260px tall: drop the icon and step the title down so the
          button still fits. */}
      <div className="flex max-w-sm flex-col items-center gap-2 @sm:gap-3">
        <div className="hidden @sm:block">{icon}</div>
        <p className="font-display text-xl leading-tight font-bold text-ink @sm:text-2xl">{title}</p>
        <p className="text-ink">{body}</p>
        {action}
      </div>
    </div>
  )
}

export function CameraStage({
  media,
  mirrored = true,
  status,
  prompt,
  detail,
  countdown,
  onRetry,
  problem,
  className,
}: CameraStageProps) {
  // The button that started the capture is gone once it fails: give focus to "Try again" so it
  // isn't dropped on the page. Only on the change into failure (not a stage that mounts failed),
  // and only if nothing else has focus.
  const retryRef = useRef<HTMLButtonElement>(null)
  const prevStatus = useRef(status)
  useEffect(() => {
    const was = prevStatus.current
    prevStatus.current = status
    if (was === status || (status !== 'failed' && status !== 'blocked')) return
    const active = document.activeElement
    if (!active || active === document.body) retryRef.current?.focus({ preventScroll: true })
  }, [status])

  const retry = onRetry && (
    <button
      ref={retryRef}
      type="button"
      onClick={onRetry}
      className="mt-1 inline-flex h-11 items-center rounded-full border-2 border-navy bg-primary px-6 font-semibold text-navy shadow-[0_4px_12px_-4px_rgba(33,53,83,0.4)] outline-none hover:bg-pink-hover focus-visible:ring-[3px] focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-sky-field"
    >
      Try again
    </button>
  )

  return (
    <div
      className={cn(
        '@container relative aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] border-[3px] border-ink bg-navy-deep dark:border-ink/70',
        className,
      )}
    >
      <div className={cn('absolute inset-0 [&>*]:absolute [&>*]:inset-0 [&>*]:size-full [&>video]:object-cover', mirrored && '-scale-x-100')}>
        {media}
      </div>

      {/* Instruction, announced when it changes */}
      <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4">
        {status === 'capturing' && prompt && (
          <div key={prompt} className="animate-pop flex max-w-md flex-col items-center rounded-3xl border-2 border-navy bg-butter px-6 py-3 text-center shadow-[0_8px_20px_-8px_rgba(18,50,80,0.6)]">
            <span className="font-display text-2xl leading-tight font-bold text-navy sm:text-3xl">{prompt}</span>
            {detail && <span className="text-base text-navy">{detail}</span>}
          </div>
        )}
      </div>

      {status === 'capturing' && countdown && (
        <div className="absolute right-4 bottom-4">
          <CountdownRing {...countdown} />
        </div>
      )}

      {(status === 'live' || status === 'capturing') && (
        <p className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-navy/90 px-3.5 py-2 text-base font-semibold text-white">
          <Lock className="size-4" aria-hidden />
          Video stays on this laptop
        </p>
      )}

      {status === 'starting' && (
        <StageMessage
          icon={<Cat pose="rest" className="size-24" />}
          title="Waking up your camera"
          body="Your browser may ask to use the camera. The video never leaves this laptop."
        />
      )}
      {status === 'blocked' && (
        <StageMessage
          icon={<CameraOff className="size-10 text-ink" aria-hidden />}
          title={problem?.title ?? 'The camera is blocked'}
          body={problem?.body ?? 'Allow camera access from the icon in your address bar, then try again.'}
          action={retry}
          alert
        />
      )}
      {status === 'failed' && (
        <StageMessage
          icon={<ScanFace className="size-10 text-ink" aria-hidden />}
          title="We couldn't see your ears and shoulders"
          body="Sit back a little so your head and both shoulders fit in the frame, then try again."
          action={retry}
          alert
        />
      )}
      {status === 'done' && (
        <StageMessage
          icon={
            <span className="grid size-14 place-items-center rounded-full border-2 border-navy bg-teal">
              <Check className="size-7 text-navy" strokeWidth={3} aria-hidden />
            </span>
          }
          title="Got it"
          body="That's your upright posture. The camera is off now."
        />
      )}
    </div>
  )
}
