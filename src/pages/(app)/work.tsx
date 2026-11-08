/**
 * Work mode. A small always-on-top window (Document Picture-in-Picture) watches
 * posture while the user works in other tabs and apps. After a sustained slouch
 * it nudges by voice, and it calls a stretch break every WORK_MODE.breakEveryMs.
 *
 * The camera video lives in the PiP window. Detection is paced by that window's
 * animation frames (it stays visible, so they keep coming while this tab is
 * hidden). By default the video is hidden behind the widget and the cat shows
 * posture; the camera toggle (in the widget and on this page, remembered per
 * browser; `?pipcam=1` forces it on) shows it in a camera frame with live slouch
 * detection. The video never leaves the browser.
 *
 * The break hands off to /session with the work-mode numbers for the summary.
 *
 * The plan from onboarding is a starter plan (discomfort areas only). After
 * WORK_MODE.personalizeAfterMs of tracked work, the drift work mode measured
 * rebuilds it once (usePersonalizePlan), and this page shows the new plan.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Video, VideoOff } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui'
import { Cat, CatLoading, WorkReport, WorkWidget, formatClock, formatMinutes, type WidgetNotice } from '@/components/coach'
import { ScanFirst } from '@/components/ScanFirst'
import { DEBUG_OVERLAY, VOICE_MODE } from '@/config'
import { APP_NAME } from '@/constants'
import { cameraErrorCopy } from '@/lib/camera-error'
import { useProfile, type ProfileData } from '@/lib/coach-data'
import { usePersonalizePlan } from '@/lib/use-personalize-plan'
import { cn } from '@/lib/utils'
import {
  createCameraSource,
  useVisionEngine,
  useVisionSnapshot,
  VisionView,
  type Baseline,
  type DriftSummary,
  type VisionEngine,
} from '@/vision/engine'
import { VISION } from '@/vision/config'
import { useVoicePlayer } from '@/voice/use-voice-player'
import { useCameraPreference } from '@/workmode/camera-preference'
import { WORK_MODE } from '@/workmode/config'
import { requestNotificationPermission, showNotification } from '@/workmode/notify'
import { usePipWindow } from '@/workmode/use-pip-window'
import { useWorkMode, type SessionHandoff } from '@/workmode/use-work-mode'

export default function WorkPage() {
  const { status, data: profile } = useProfile()
  if (status === 'loading') return <CatLoading />
  const baseline = profile?.baseline ?? null
  if (!profile || !baseline) {
    return <ScanFirst reason="Work mode compares you with your own upright posture, so it needs your scan." />
  }
  return <WorkMode baseline={baseline} profile={profile} />
}

function WorkMode({ baseline, profile }: { baseline: Baseline; profile: ProfileData }) {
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
  /** How they sat, captured when work mode stops (numbers only), for the report. */
  const [stoppedDrift, setStoppedDrift] = useState<DriftSummary | null>(null)
  /** Camera shown in the widget (remembered per browser; ?pipcam=1 forces it on). */
  const [cameraOn, toggleCamera] = useCameraPreference()

  const closeNotification = useRef<() => void>(() => {})
  const startBreakRef = useRef<() => void>(() => {})
  const stopRef = useRef<() => void>(() => {})
  /** Bumped by every Start and stop: a start whose camera answers after a newer one (or a stop) leaves the window alone. */
  const startRunRef = useRef(0)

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
  // Leaving the page another way (the nav) closes it too: clicked later, it would start a break from anywhere.
  useEffect(() => () => closeNotification.current(), [])

  // Once enough work is tracked, rebuild the starter plan from how they actually sat.
  const personalized = usePersonalizePlan({ work, profile })

  // Say so when the plan is rebuilt: in the widget (where the user is looking), on this page,
  // and as a notification (this tab is usually hidden).
  const [planJustUpdated, setPlanJustUpdated] = useState(false)
  // Read by the delayed scroll below, which mustn't re-run (and re-announce) when these change.
  const holdScrollRef = useRef(false)
  useEffect(() => {
    holdScrollRef.current = inline || work.breakDue
  }, [inline, work.breakDue])
  useEffect(() => {
    if (personalized.status !== 'done') return
    setPlanJustUpdated(true)
    // Heard even when nobody's looking at the widget or this tab.
    void voice.play('plan.updated')
    const close = showNotification('Your plan is updated', {
      body: personalized.insight ?? 'Hunch tailored your stretches to how you sat.',
      tag: 'hunch-plan',
      onClick: () => scrollToId('work-report', 'start'),
    })
    // Bring the before/after into view on this page too, for whoever looks back at it. Not when
    // the widget is inline on this page (it would scroll out of view), or while the break call
    // at the top is up.
    const scroll = window.setTimeout(() => {
      if (!holdScrollRef.current) scrollToId('work-report', 'start')
    }, 150)
    const t = window.setTimeout(() => setPlanJustUpdated(false), WORK_MODE.planNoticeMs)
    return () => {
      window.clearTimeout(scroll)
      window.clearTimeout(t)
      close()
    }
  }, [personalized.status, personalized.insight, voice])
  useEffect(() => {
    if (work.breakDue && !inline) scrollToId('break-title', 'nearest')
  }, [work.breakDue, inline])

  const widgetNotice: WidgetNotice | undefined =
    personalized.status === 'building'
      ? { kind: 'working', text: 'Tailoring your plan…' }
      : planJustUpdated
        ? { kind: 'done', text: 'Plan updated' }
        : undefined

  // Crop to fill the frame; draw the skeleton only when the camera is shown.
  useEffect(() => engine.setViewOptions({ fit: 'cover', skeleton: cameraOn }), [engine, cameraOn])

  // Live slouch detection for the camera view: how close the current bad stretch is to a nudge.
  const detection = useVisionSnapshot(
    engine,
    () => {
      const s = engine.active.workMode?.state
      return s ? { nudgeProgress: Math.min(1, s.badForMs / VISION.slouch.sustainMs) } : null
    },
    200,
  )

  // Closing the PiP window (its X, or Chrome's "back to tab") stops work mode like Stop does,
  // report and all: detection can't run without it.
  const pipWasOpen = useRef(false)
  useEffect(() => {
    if (pip.window) pipWasOpen.current = true
    else if (pipWasOpen.current) {
      pipWasOpen.current = false
      stopRef.current()
    }
  }, [pip.window])

  const fps = useVisionSnapshot(engine, (f) => f.fps, 1_000)

  async function start() {
    const run = ++startRunRef.current
    setError(null)
    setStoppedDrift(null)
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
      // Stopped while starting (Stop, or the floating window closed), maybe started again since:
      // not a failure, and any open window is the newer start's.
      if (run !== startRunRef.current) return
      pip.close()
      // engine.error, not vision.error: this closure's `vision` is from before the click.
      if (engine.error) setError(cameraErrorCopy(engine.error))
    }
  }

  function stop() {
    startRunRef.current++
    closeNotification.current()
    const drift = work.drift()
    // Too few readable frames to say how they sat: no report.
    setStoppedDrift(drift && drift.samples >= VISION.calibration.minSamples ? drift : null)
    work.stop()
    pip.close()
  }

  function startBreak() {
    // A rebuild still running keeps going after this page unmounts; /session waits for it.
    const handoff: SessionHandoff = { workMode: work.stats(), planRebuilding: personalized.status === 'building' }
    stop()
    window.focus()
    navigate('/session', { state: handoff })
  }
  useEffect(() => {
    startBreakRef.current = startBreak
    stopRef.current = stop
  })

  function snooze() {
    closeNotification.current()
    work.snooze()
  }

  async function resume() {
    setError(null)
    // The camera can fail to come back (e.g. a video call took it meanwhile): say so.
    if (!(await work.resume()) && engine.error) setError(cameraErrorCopy(engine.error, 'restart'))
  }

  const active = work.phase === 'starting' || work.phase === 'running' || work.phase === 'paused'
  const togglePause = () => (work.phase === 'paused' ? void resume() : work.pause())
  // The drift and the time it covers, from the same moment: the stop, or the plan rebuild.
  const report =
    work.phase === 'stopped' && stoppedDrift
      ? { drift: stoppedDrift, trackedMs: work.trackedMs }
      : personalized.status === 'done'
        ? { drift: personalized.drift, trackedMs: personalized.trackedMs }
        : null

  const widget = (
    <WidgetWithCamera engine={engine} fill={!!pip.window} cameraOn={cameraOn}>
      <WorkWidget
        className="h-full w-full"
        status={work.status}
        nextBreakMs={work.nextBreakMs}
        breakDue={work.breakDue}
        // Nothing to pause or resume while the camera is still starting.
        onPauseToggle={work.phase === 'starting' ? undefined : togglePause}
        onStop={stop}
        onStartBreak={startBreak}
        onSnooze={snooze}
        camera={<VisionView engine={engine} className="size-full" />}
        cameraOn={cameraOn}
        onCameraToggle={toggleCamera}
        nudgeProgress={detection?.nudgeProgress}
        notice={widgetNotice}
      />
    </WidgetWithCamera>
  )

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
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
          <div className="flex items-start gap-5">
            <Cat pose="tall" className="size-24 shrink-0" />
            <ul className="flex list-disc flex-col gap-2 pl-5 text-foreground marker:text-ink/50">
              <li>Sit facing your screen, like you did for your scan. It compares you with your own upright posture.</li>
              <li>Switch to any tab or app. The floating window stays on top and keeps watching.</li>
              <li>Pose detection runs on this laptop. The video never leaves it.</li>
            </ul>
          </div>
          {!pip.supported && (
            <p className="text-muted-foreground">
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

      {active && work.breakDue && (
        // The break call: a butter field (coach speech) with the cat already mid-stretch. Its
        // "Start stretching" is the page's one pink button while it's up.
        <section
          className="flex flex-col items-center gap-6 rounded-[2rem] border-2 border-navy bg-butter px-6 py-8 text-center text-navy sm:flex-row sm:px-8 sm:text-left"
          role="status"
          aria-labelledby="break-title"
        >
          <Cat pose="side_reach" className="size-36 shrink-0 sm:size-40" />
          <div className="flex flex-1 flex-col items-center gap-4 sm:items-start">
            <div className="flex flex-col gap-1.5">
              <h2 id="break-title" className="text-4xl leading-none font-extrabold text-navy sm:text-5xl">
                Time for a stretch break
              </h2>
              <p className="text-lg text-navy">
                A couple of minutes, coached by voice.{' '}
                {personalized.status === 'building' ? "We're just finishing your plan." : 'Your plan is ready.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" onClick={startBreak}>
                Start stretching
              </Button>
              <Button variant="outline" size="lg" onClick={snooze}>
                Later
              </Button>
            </div>
          </div>
        </section>
      )}

      {active && (
        <Card>
          <div className="flex items-center gap-5">
            <Cat pose={work.phase === 'running' ? 'tall' : 'rest'} className="size-24 shrink-0" />
            <div className="flex flex-col gap-1">
              <p className="font-display text-3xl leading-tight font-bold text-foreground">
                {work.phase === 'paused' ? 'Paused' : work.phase === 'starting' ? 'Starting…' : 'Work mode is on'}
              </p>
              <p className="text-muted-foreground">
                {inline
                  ? 'Keep this tab visible: without the floating window, work mode only runs on this page.'
                  : 'The floating window is watching. Switch tabs and apps freely; closing it stops work mode.'}
              </p>
            </div>
          </div>

          {personalized.status === 'building' && <PlanRebuilding />}

          <dl className="grid grid-cols-3 divide-x-2 divide-border border-y-2 border-border">
            <Stat label="At your desk" value={formatMinutes(work.trackedMs)} />
            <Stat label="Nudges" value={String(work.nudges)} />
            <Stat
              label="Next break"
              value={
                work.breakDue
                  ? 'Now'
                  : work.phase === 'paused'
                    ? 'Paused'
                    : formatClock(work.nextBreakMs)
              }
            />
          </dl>

          {inline && <div className="w-fit overflow-hidden rounded-2xl border-2 border-border">{widget}</div>}

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="ghost" className="mr-auto" aria-pressed={cameraOn} onClick={toggleCamera}>
              {cameraOn ? <VideoOff aria-hidden /> : <Video aria-hidden />}
              {cameraOn ? 'Hide camera' : 'Show camera'}
            </Button>
            <Button variant="ghost" onClick={stop}>
              Stop
            </Button>
            <Button variant="outline" onClick={togglePause} disabled={work.phase === 'starting'}>
              {work.phase === 'paused' ? 'Resume' : 'Pause'}
            </Button>
            {/* While the break call is up, its "Start stretching" is the pink button. */}
            {!work.breakDue && (
              <Button onClick={startBreak} disabled={work.phase === 'starting'}>
                Stretch now
              </Button>
            )}
          </div>

          {DEBUG_OVERLAY && (
            <p className="text-xs text-muted-foreground">
              Detection: {fps === null ? 'no frames yet' : `${fps.toFixed(1)} fps`} · phase {work.phase} · status{' '}
              {work.status} · camera {cameraOn ? 'shown' : 'hidden'}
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
            <Link to="/home" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              Back to home
            </Link>
            <Button size="lg" onClick={() => void start()}>
              Start again
            </Button>
          </div>
        </Card>
      )}

      {/* After stopping: how they sat this session. Once the plan is personalized (even while still
          working), the drift it was built from, and how the plan changed from the starter plan. */}
      {report ? (
        <div id="work-report" className="scroll-mt-6" aria-live="polite">
          <WorkReport
            drift={report.drift}
            minutesLabel={formatMinutes(report.trackedMs)}
            before={personalized.before}
            after={personalized.status === 'done' ? personalized.plan : null}
            insight={personalized.status === 'done' ? personalized.insight : undefined}
          />
        </div>
      ) : null}

      {DEBUG_OVERLAY && personalized.status !== 'idle' && (
        <p className="text-xs text-muted-foreground">Plan personalization: {personalized.status}</p>
      )}

      {error && (
        <p className="text-base text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * The widget, plus the engine's video. Detection needs the video in this window's document,
 * so it's always mounted: inside the widget's camera frame when the camera is on (the widget
 * renders it from its `camera` prop), otherwise hidden behind the widget, cropped to fill.
 */
function WidgetWithCamera({
  engine,
  fill,
  cameraOn,
  children,
}: {
  engine: VisionEngine
  fill: boolean
  cameraOn: boolean
  children: ReactNode
}) {
  // Runs after the VisionView (a child) has moved the video into place, including after the
  // camera is toggled: re-attach the detection loop to this window. Before the camera is on
  // it's a no-op, and starting the camera attaches it here anyway.
  useEffect(() => engine.refresh(), [engine, cameraOn])
  return (
    <div className={cn('relative overflow-hidden', fill ? 'h-dvh w-dvw' : 'h-[180px] w-[320px]')}>
      {!cameraOn && <VisionView engine={engine} className="absolute inset-0" />}
      {/* Positioned and later in the DOM, so it paints over the hidden video. */}
      <div className="relative size-full">{children}</div>
    </div>
  )
}

/**
 * While the plan rebuild runs: coach speech (butter) with the thinking cat. Once it's saved, the
 * report below takes over with the full before/after.
 */
function PlanRebuilding() {
  return (
    <div className="flex items-center gap-4 rounded-3xl border-2 border-navy bg-butter px-5 py-4 text-navy" role="status">
      <Cat pose="neck_tilt" className="size-14 shrink-0 motion-safe:animate-[cat-think_2.4s_ease-in-out_infinite]" />
      <div className="min-w-0 flex-1">
        <p className="font-display text-xl leading-tight font-bold">Tailoring your plan to how you sit…</p>
        <p>Hunch has watched you work for a bit. Building stretches for what it saw.</p>
      </div>
    </div>
  )
}

/** Scrolls an element into view, without the glide for people who asked for reduced motion. */
function scrollToId(id: string, block: ScrollLogicalPosition) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block })
}

function Card({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-6 rounded-3xl border-2 border-border bg-card p-6">{children}</section>
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-4 py-3 first:pl-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display text-3xl leading-tight font-bold text-foreground tabular-nums">{value}</dd>
    </div>
  )
}
