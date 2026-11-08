import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Clock, LoaderCircle, Lock, Pause, Play, Square, Video, VideoOff } from 'lucide-react'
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
  /** Leave it out to show Pause / Resume disabled (e.g. while the camera is starting). */
  onPauseToggle?: () => void
  onStop?: () => void
  onStartBreak?: () => void
  /** "Later": push the break back a little. */
  onSnooze?: () => void
  /**
   * The live camera (the vision engine's <VisionView>, or a MockFeed in /ui). Shown in a
   * camera frame in place of the big cat while `cameraOn`. The host keeps the video mounted
   * elsewhere (hidden) when it's off, so detection never stops.
   */
  camera?: ReactNode
  cameraOn?: boolean
  /** Shows the camera toggle in the control strip. */
  onCameraToggle?: () => void
  /** With the camera on: how far the current bad stretch is toward a nudge (0..1). */
  nudgeProgress?: number
  /**
   * A short app message in place of the status line, e.g. the plan being rebuilt
   * ('working': spinning icon) or just updated ('done': sparkles).
   */
  notice?: WidgetNotice
  /**
   * Size of the widget box. Defaults to the design size, 320×180; pass `h-full w-full` to fill
   * a Picture-in-Picture window. The content scales to fit whatever box it gets.
   */
  className?: string
}

export interface WidgetNotice {
  kind: 'working' | 'done'
  text: string
}

const COPY: Record<PostureStatus, { title: string; body: string; pose: CatPose }> = {
  good: { title: 'Sitting tall', body: 'Nice. Keep it easy.', pose: 'tall' },
  slouching: { title: 'Little slouch', body: 'Sit up and let your shoulders drop.', pose: 'slouch' },
  away: { title: "Can't see you", body: 'Back in frame when you return.', pose: 'away' },
  paused: { title: 'Paused', body: 'Not watching right now.', pose: 'rest' },
}

/**
 * Responsive sizing. The widget is designed at 320×180; `--u` is one design pixel scaled to
 * the box: min(width ÷ 320, height ÷ 180), read from the wrapper with container query units.
 * Every size below is `u(n)` = n design pixels, so resizing the PiP window scales the whole
 * widget evenly, and the coloured ground still fills a box of any shape.
 */
const u = (n: number) => `calc(var(--u) * ${n})`
const SCALE: CSSProperties = { ['--u' as string]: 'min(calc(100cqw / 320), calc(100cqh / 180))' }

const BUTTON =
  'inline-flex shrink-0 items-center rounded-full border-2 border-ink bg-card font-semibold text-ink outline-none transition-colors hover:bg-sky-field focus-visible:ring-[3px] focus-visible:ring-ink disabled:pointer-events-none disabled:opacity-50'
const buttonSize: CSSProperties = { height: u(32), gap: u(6), paddingInline: u(12), fontSize: u(12) }
const icon = (n: number): CSSProperties => ({ width: u(n), height: u(n) })

/**
 * Work-mode widget for a Document Picture-in-Picture window (320×180 by design, scales to any
 * window size). Self-contained: no portals, tooltips or page context. The PiP host must copy
 * the app's stylesheets into the window; openPipWindow does, along with <html data-theme>, and
 * theme changes are pushed to the open window (src/theme-preference.ts), so the widget follows
 * Light / Dark / System.
 *
 * Gold (slouching) is a sticker colour in both themes, so that state keeps navy ink; every
 * other state sits on a themed field and uses ink.
 *
 * Camera on: the big cat makes way for a camera frame (3px edge, the design's camera frame),
 * with the small cat still showing posture in its corner, an "on device" pill, and a thin bar
 * filling toward the nudge: butter while a slouch builds, gold once it's sustained (the Earned
 * Gold Rule). The status title and line stay the same as without the camera.
 */
export function WorkWidget({
  status,
  nextBreakMs,
  breakDue = false,
  onPauseToggle,
  onStop,
  onStartBreak,
  onSnooze,
  camera,
  cameraOn = false,
  onCameraToggle,
  nudgeProgress = 0,
  notice,
  className,
}: WorkWidgetProps) {
  const copy = COPY[status]
  const paused = status === 'paused'
  const showCamera = cameraOn && camera !== undefined

  // The cat settles once when the user sits back up (slouching → good), so the animation is the
  // recovery and ends on the cat sitting tall. It never replays on the way down into a slouch.
  const [settling, setSettling] = useState(false)
  const lastStatus = useRef(status)
  const settleTimer = useRef<number | undefined>(undefined)
  useEffect(() => {
    const recovered = lastStatus.current === 'slouching' && status === 'good'
    lastStatus.current = status
    if (!recovered) return
    window.clearTimeout(settleTimer.current)
    setSettling(true)
    settleTimer.current = window.setTimeout(() => setSettling(false), 420)
  }, [status])
  useEffect(() => () => window.clearTimeout(settleTimer.current), [])

  return (
    // The wrapper is the size container; the section fills it and reads its size via --u.
    <div className={cn('h-[180px] w-[320px] [container-type:size]', className)}>
      <section
        aria-label="Hunch work mode"
        style={SCALE}
        className={cn(
          'flex size-full flex-col overflow-hidden font-sans transition-colors duration-500',
          status === 'slouching' ? 'bg-posture-nudge text-navy' : status === 'good' ? 'bg-sky-field text-ink' : 'bg-muted text-ink',
        )}
      >
        <div
          className="flex min-h-0 flex-1 items-center"
          style={{
            gap: showCamera ? u(12) : u(8),
            paddingLeft: showCamera ? u(12) : u(8),
            paddingRight: u(16),
          }}
        >
          {showCamera ? (
            <CameraFrame
              pose={copy.pose}
              progress={status === 'good' || status === 'slouching' ? nudgeProgress : 0}
              sustained={status === 'slouching'}
              onSticker={status === 'slouching'}
            >
              {camera}
            </CameraFrame>
          ) : (
            <Cat
              pose={copy.pose}
              className={cn('shrink-0', settling && 'animate-settle')}
              style={{ ...icon(118), translate: `0 ${u(8)}` }}
            />
          )}
          <div className="flex min-w-0 flex-col" style={{ gap: u(2) }} aria-live="polite">
            <p
              className="flex items-center font-display leading-none font-bold"
              style={{ gap: u(6), fontSize: showCamera ? u(20) : u(24) }}
            >
              <span
                aria-hidden
                className={cn(
                  'shrink-0 rounded-full border-current',
                  status === 'good' && 'bg-posture-good',
                  status === 'slouching' && 'bg-current',
                  (status === 'away' || paused) && 'bg-transparent',
                )}
                style={{ ...icon(10), borderWidth: u(2) }}
              />
              {copy.title}
            </p>
            {notice ? (
              <p
                className="inline-flex w-fit items-center rounded-full border-navy bg-butter leading-tight font-semibold text-navy"
                style={{ gap: u(4), padding: `${u(3)} ${u(8)}`, fontSize: u(12), borderWidth: u(2), marginTop: u(2) }}
                role="status"
              >
                {notice.kind === 'working' ? (
                  <LoaderCircle className="shrink-0 animate-spin motion-reduce:animate-none" style={icon(12)} aria-hidden />
                ) : (
                  <Check className="shrink-0" strokeWidth={3} style={icon(12)} aria-hidden />
                )}
                {notice.text}
              </p>
            ) : (
              <p className="leading-snug" style={{ fontSize: showCamera ? u(12) : u(14) }}>
                {copy.body}
              </p>
            )}
          </div>
        </div>
        <div
          className="flex shrink-0 items-center border-t-2 border-ink/15 bg-card/70 text-ink dark:bg-card"
          style={{ height: u(48), gap: u(8), paddingInline: u(12) }}
        >
          {breakDue ? (
            <>
              <p
                className="mr-auto flex items-center font-display leading-tight font-bold"
                style={{ gap: u(6), fontSize: u(16) }}
                role="status"
              >
                <Clock style={icon(16)} aria-hidden />
                Time to stretch
              </p>
              <button type="button" className={BUTTON} style={buttonSize} onClick={onSnooze}>
                Later
              </button>
              <button type="button" className={cn(BUTTON, 'bg-primary text-navy hover:bg-pink-hover')} style={buttonSize} onClick={onStartBreak}>
                Start
              </button>
            </>
          ) : (
            <>
              <p className="mr-auto min-w-0 leading-tight" style={{ fontSize: u(12) }}>
                {paused ? (
                  'Break timer paused'
                ) : (
                  <>
                    {onCameraToggle ? 'Break in' : 'Stretch break in'}{' '}
                    <span className="font-display font-bold tabular-nums" style={{ fontSize: u(16) }}>
                      {formatClock(nextBreakMs)}
                    </span>
                  </>
                )}
              </p>
              {onCameraToggle && (
                <button
                  type="button"
                  className={cn(BUTTON, 'justify-center', cameraOn && 'bg-sky-field')}
                  style={{ ...buttonSize, width: u(32), paddingInline: 0 }}
                  onClick={onCameraToggle}
                  aria-pressed={cameraOn}
                  aria-label={cameraOn ? 'Hide camera' : 'Show camera'}
                  title={cameraOn ? 'Hide camera' : 'Show camera'}
                >
                  {cameraOn ? <VideoOff style={icon(14)} aria-hidden /> : <Video style={icon(14)} aria-hidden />}
                </button>
              )}
              <button type="button" className={BUTTON} style={buttonSize} onClick={onPauseToggle} disabled={!onPauseToggle}>
                {paused ? (
                  <Play className="fill-current" style={icon(14)} aria-hidden />
                ) : (
                  <Pause className="fill-current" style={icon(14)} aria-hidden />
                )}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button type="button" className={BUTTON} style={buttonSize} onClick={onStop} aria-label="Stop work mode">
                <Square className="fill-current" style={icon(12)} aria-hidden />
                Stop
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

/**
 * The camera inside the widget: 4:3, the design's camera frame (3px edge, softened to chalk at
 * night) scaled to fit, navy-deep behind the video until it arrives.
 */
function CameraFrame({
  pose,
  progress,
  sustained,
  onSticker,
  children,
}: {
  pose: CatPose
  progress: number
  sustained: boolean
  /** On the gold (sticker) ground the edge stays navy in both themes. */
  onSticker: boolean
  children: ReactNode
}) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden border-[3px] bg-navy-deep',
        onSticker ? 'border-navy' : 'border-ink dark:border-ink/70',
      )}
      style={{ width: u(136), height: u(102), borderRadius: u(16) }}
    >
      <div className="absolute inset-0">{children}</div>

      {/* Privacy line, shortened to fit: the video never leaves this laptop. */}
      <span
        className="absolute inline-flex items-center rounded-full bg-navy/80 leading-none font-semibold text-white"
        style={{ top: u(4), left: u(4), gap: u(2), padding: `${u(2)} ${u(6)}`, fontSize: u(9) }}
        title="Your video never leaves this laptop"
      >
        <Lock style={icon(10)} aria-hidden />
        On device
      </span>

      {/* The cat still shows posture, small, in the corner. */}
      <Cat pose={pose} className="absolute" style={{ ...icon(44), right: u(-4), bottom: u(-4) }} />

      {/* Toward the nudge: butter while a slouch builds, gold only once it's sustained. */}
      <div
        className="absolute inset-x-0 bottom-0 bg-navy/45"
        style={{ height: u(6) }}
        role="progressbar"
        aria-label="Slouch toward a nudge"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className={cn('h-full transition-[width] duration-300', sustained ? 'bg-posture-nudge' : 'bg-butter')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
