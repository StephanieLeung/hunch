/**
 * Work mode. A small always-on-top window (Document Picture-in-Picture) watches
 * posture while the user works in other tabs and apps. After a sustained slouch
 * it nudges by voice, and it calls a stretch break every WORK_MODE.breakEveryMs.
 *
 * The camera video lives in the PiP window, hidden behind the widget. Detection
 * is paced by that window's animation frames (it stays visible, so they keep
 * coming while this tab is hidden). `?pipcam=1` shows the camera instead, in
 * case hidden detection ever stalls. The video never leaves the browser.
 *
 * The break hands off to /session with the work-mode numbers for the summary.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui'
import { Cat, WorkWidget, formatClock, formatMinutes } from '@/components/coach'
import { DEBUG_OVERLAY, PIP_CAMERA, VOICE_MODE } from '@/config'
import { APP_NAME } from '@/constants'
import { useProfile } from '@/lib/coach-data'
import { cn } from '@/lib/utils'
import {
  createCameraSource,
  useVisionEngine,
  useVisionSnapshot,
  VisionView,
  type Baseline,
  type VisionEngine,
} from '@/vision/engine'
import { useVoicePlayer } from '@/voice/use-voice-player'
import { WORK_MODE } from '@/workmode/config'
import { requestNotificationPermission, showNotification } from '@/workmode/notify'
import { usePipWindow } from '@/workmode/use-pip-window'
import { useWorkMode, type SessionHandoff } from '@/workmode/use-work-mode'

export default function WorkPage() {
  const { status, record } = useProfile()
  if (status === 'loading') return null
  const baseline = record?.data.baseline ?? null
  if (!baseline) return <NeedsScan />
  return <WorkMode baseline={baseline} />
}

function WorkMode({ baseline }: { baseline: Baseline }) {
  const navigate = useNavigate()
  // Detection paced by the window, not the (hidden) video: see the header.
  const [source] = useState(() => createCameraSource({ driver: 'window' }))
  const vision = useVisionEngine({ source })
  const { engine } = vision
  const voice = useVoicePlayer({ mode: VOICE_MODE })
  const pip = usePipWindow()
  /** No floating window (unsupported or refused): the widget and camera run on this page. */
  const [inline, setInline] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const closeNotification = useRef<() => void>(() => {})
  const startBreakRef = useRef<() => void>(() => {})

  const work = useWorkMode({
    vision,
    baseline,
    voice,
    onBreakDue: () => {
      closeNotification.current = showNotification('Time for a stretch break', {
        body: 'A couple of minutes, coached by voice. Click to start.',
        tag: 'hunch-break',
        onClick: () => startBreakRef.current(),
      })
    },
  })

  // Hidden behind the widget: crop to fill, and skip drawing a skeleton nobody sees.
  useEffect(() => engine.setViewOptions({ fit: 'cover', skeleton: PIP_CAMERA }), [engine])

  // Closing the PiP window stops work mode (detection can't run without it).
  const pipWasOpen = useRef(false)
  const stopWork = work.stop
  useEffect(() => {
    if (pip.window) pipWasOpen.current = true
    else if (pipWasOpen.current) {
      pipWasOpen.current = false
      stopWork()
    }
  }, [pip.window, stopWork])

  const fps = useVisionSnapshot(engine, (f) => f.fps, 1_000)

  async function start() {
    setError(null)
    // Asking doesn't wait for an answer. Then the PiP window, before any other await: it
    // needs this click's user activation, which the camera and model loading would outlast.
    void requestNotificationPermission()
    let opened = false
    if (pip.supported) {
      try {
        await pip.open(WORK_MODE.pip, `${APP_NAME} work mode`)
        opened = true
      } catch (err) {
        console.warn('[work] the browser refused the floating window; showing the widget here instead', err)
      }
    }
    setInline(!opened)
    if (!(await work.start())) {
      pip.close()
      // engine.error, not vision.error: this closure's `vision` is from before the click.
      setError(engine.error ? `Couldn't start the camera: ${engine.error.message}` : "We couldn't start the camera.")
    }
  }

  function stop() {
    closeNotification.current()
    work.stop()
    pip.close()
  }

  function startBreak() {
    const handoff: SessionHandoff = { workMode: work.stats() }
    stop()
    window.focus()
    navigate('/session', { state: handoff })
  }
  useEffect(() => {
    startBreakRef.current = startBreak
  })

  function snooze() {
    closeNotification.current()
    work.snooze()
  }

  const active = work.phase === 'starting' || work.phase === 'running' || work.phase === 'paused'
  const togglePause = () => (work.phase === 'paused' ? void work.resume() : work.pause())

  const widget = (
    <WidgetWithCamera engine={engine} fill={!!pip.window}>
      <WorkWidget
        className="h-full w-full"
        status={work.status}
        nextBreakMs={work.nextBreakMs}
        breakDue={work.breakDue}
        onPauseToggle={togglePause}
        onStop={stop}
        onStartBreak={startBreak}
        onSnooze={snooze}
      />
    </WidgetWithCamera>
  )

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">Work mode</h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          A small window floats on top of your work and nudges you when you slouch for a while. Every so often it
          calls a short stretch break.
        </p>
      </header>

      {pip.window && !inline && active && createPortal(widget, pip.window.document.body)}

      {!active && work.phase !== 'stopped' && (
        <Card>
          <div className="flex items-start gap-4">
            <Cat pose="tall" className="size-20 shrink-0" />
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-base text-foreground">
              <li>Sit the way you did for your scan: it compares you with your own upright posture.</li>
              <li>Switch to any tab or app. The floating window keeps watching.</li>
              <li>Pose detection runs on this laptop. The video never leaves it.</li>
            </ul>
          </div>
          {!pip.supported && (
            <p className="text-sm text-muted-foreground">
              Your browser can't open the floating window (it needs Chrome), so work mode runs on this page. Keep
              this tab visible.
            </p>
          )}
          <div className="flex justify-end">
            <Button size="lg" onClick={() => void start()}>
              Start work mode
            </Button>
          </div>
        </Card>
      )}

      {active && (
        <Card>
          {work.breakDue && (
            <div
              className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-ink bg-butter p-4 text-navy"
              role="status"
            >
              <p className="mr-auto font-display text-2xl leading-tight font-bold">Time for a stretch break</p>
              <Button variant="outline" onClick={snooze}>
                Later
              </Button>
              <Button size="lg" onClick={startBreak}>
                Start stretching
              </Button>
            </div>
          )}

          <div className="flex items-center gap-4">
            <Cat pose={work.phase === 'running' ? 'tall' : 'rest'} className="size-20 shrink-0" />
            <div>
              <p className="font-display text-3xl leading-tight font-bold text-foreground">
                {work.phase === 'paused' ? 'Paused' : work.phase === 'starting' ? 'Starting…' : 'Work mode is on'}
              </p>
              <p className="text-sm text-muted-foreground">
                {inline
                  ? 'Keep this tab visible: without the floating window, work mode only runs on this page.'
                  : 'The floating window is watching. Switch tabs and apps freely; closing it stops work mode.'}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-3">
            <Stat label="At your desk" value={formatMinutes(work.trackedMs)} />
            <Stat label="Nudges" value={String(work.nudges)} />
            <Stat
              label="Next break"
              value={work.breakDue ? 'Now' : work.phase === 'paused' ? 'Paused' : formatClock(work.nextBreakMs)}
            />
          </dl>

          {inline && <div className="w-fit overflow-hidden rounded-2xl border-2 border-border">{widget}</div>}

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="ghost" onClick={stop}>
              Stop
            </Button>
            <Button variant="outline" onClick={togglePause} disabled={work.phase === 'starting'}>
              {work.phase === 'paused' ? 'Resume' : 'Pause'}
            </Button>
            <Button onClick={startBreak} disabled={work.phase === 'starting'}>
              Stretch now
            </Button>
          </div>

          {DEBUG_OVERLAY && (
            <p className="text-xs text-muted-foreground">
              Detection: {fps === null ? 'no frames yet' : `${fps.toFixed(1)} fps`} · phase {work.phase} · status{' '}
              {work.status} · camera {PIP_CAMERA ? 'shown' : 'hidden'}
            </p>
          )}
        </Card>
      )}

      {work.phase === 'stopped' && (
        <Card>
          <div className="flex items-center gap-4">
            <Cat pose="rest" className="size-20 shrink-0" />
            <div>
              <p className="font-display text-3xl leading-tight font-bold text-foreground">Work mode is off</p>
              <p className="text-base text-muted-foreground">
                You were at your desk for {formatMinutes(work.trackedMs)}, with {work.nudges}{' '}
                {work.nudges === 1 ? 'nudge' : 'nudges'}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            <Link to="/home" className={buttonVariants({ variant: 'outline' })}>
              Back to home
            </Link>
            <Button size="lg" onClick={() => void start()}>
              Start again
            </Button>
          </div>
        </Card>
      )}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * The widget with the engine's video behind it (or, with ?pipcam=1, as a small
 * thumbnail on top). Detection needs the video in this window's document.
 */
function WidgetWithCamera({ engine, fill, children }: { engine: VisionEngine; fill: boolean; children: ReactNode }) {
  // Runs after VisionView (a child) has moved the video into this document: re-attach the
  // detection loop to this window. Before the camera is on it's a no-op, and starting the
  // camera attaches it here anyway.
  useEffect(() => engine.refresh(), [engine])
  return (
    <div className={cn('relative overflow-hidden', fill ? 'h-dvh w-dvw' : 'h-[180px] w-[320px]')}>
      <VisionView
        engine={engine}
        className={
          PIP_CAMERA
            ? 'absolute top-2 right-2 z-10 h-[60px] w-[80px] overflow-hidden rounded-lg border-2 border-ink'
            : 'absolute inset-0'
        }
      />
      {/* Positioned and later in the DOM, so it paints over the video. */}
      <div className="relative size-full">{children}</div>
    </div>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-5 rounded-3xl border-2 border-border bg-card p-6">{children}</section>
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-muted px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-display text-2xl leading-tight font-bold text-foreground tabular-nums">{value}</dd>
    </div>
  )
}

function NeedsScan() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
      <Cat pose="tall" className="size-28" />
      <h1 className="text-4xl leading-none font-bold text-foreground">Scan first</h1>
      <p className="text-base text-muted-foreground">
        Work mode compares you with your own upright posture, so it needs your posture scan. It takes about a minute.
      </p>
      <Link to="/scan" className={buttonVariants({ size: 'lg' })}>
        Start your posture scan
      </Link>
    </div>
  )
}
