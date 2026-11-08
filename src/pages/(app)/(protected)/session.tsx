/**
 * Guided stretch session. The voice coach talks the user through their plan,
 * one stretch side at a time:
 *
 *   Start (click: camera + sound) → Gemini intro, spoken, while the camera
 *   captures how the user sits now (every stretch measures from that) → for each step:
 *   name + instruction spoken, engine.runStretch() → the hold timer runs only
 *   while the camera sees them in position, and correction lines play when
 *   their form is off → Gemini recap, spoken and shown → saved to sessions.
 *
 * Only numbers leave the browser: the stretch IDs for the intro, and the
 * results for the recap and the sessions collection (CLAUDE.md rule 1).
 * Arriving from /work, router state carries the work-mode stats for the recap.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui'
import { CameraStage, GuidedSession, PlanView, SessionSummary, STRETCHES, type Plan } from '@/components/coach'
import { ScanFirst } from '@/components/ScanFirst'
import { VOICE_MODE } from '@/config'
import { coachApi, type SummaryRequest } from '@/lib/coach-api'
import { useSaveSession, usePlan, useProfile, useSessionCount, type SaveSession } from '@/lib/coach-data'
import {
  planToSteps,
  stretchBaseline,
  summarizeSession,
  type SessionNumbers,
  type SessionStep,
  type StepOutcome,
} from '@/lib/session-steps'
import type { DiscomfortArea } from '@/server/stretch-library'
import { baselineFromSamples } from '@/vision/calibration'
import { VISION } from '@/vision/config'
import {
  useVisionEngine,
  useVisionEvents,
  useVisionFrames,
  useVisionSnapshot,
  VisionView,
  type Baseline,
  type StretchHandle,
} from '@/vision/engine'
import type { PostureMetrics } from '@/vision/metrics'
import { VOICE_LINES } from '@/voice/player'
import { useVoicePlayer } from '@/voice/use-voice-player'
import type { SessionHandoff } from '@/workmode/use-work-mode'

/** `settle`: camera on, intro playing, the user's neutral reference being captured. */
type Phase = 'ready' | 'starting' | 'settle' | 'stretching' | 'summary'

/** Seconds left in a hold that get a spoken countdown. */
const COUNTDOWN_FROM = 3

/** Shortest settle (the intro usually runs longer): plenty of frames for the rest reference. */
const SETTLE_MIN_MS = 2_000

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function SessionPage() {
  const plan = usePlan()
  const profile = useProfile()
  const history = useSessionCount()
  if (plan.status === 'loading' || profile.status === 'loading' || history.status === 'loading') return null
  if (!plan.record) return <ScanFirst reason="Your stretch session follows the plan your posture scan builds." />
  return (
    <Session
      plan={plan.record.data}
      baseline={stretchBaseline(profile.record?.data.baseline)}
      areas={profile.record?.data.discomfortAreas ?? []}
      sessionNumber={history.count + 1}
    />
  )
}

interface SessionProps {
  plan: Plan
  /** The scan's baseline: the fallback reference if the settle step can't see the user. */
  baseline: Baseline | null
  areas: DiscomfortArea[]
  sessionNumber: number
}

interface Finished {
  numbers: SessionNumbers
  /** null while the recap is being written. */
  recap: string | null
}

function announcement(step: SessionStep, next: SessionStep | undefined): string {
  const { name, instruction } = STRETCHES[step.stretchId]
  const bothSides = next?.stretchId === step.stretchId
  const side = step.side ? `, ${step.side} side${bothSides ? ' first' : ''}` : ''
  return `${name}${side}. ${instruction}`
}

function Session({ plan, baseline, areas, sessionNumber }: SessionProps) {
  const location = useLocation()
  const handoff = (location.state ?? null) as SessionHandoff | null
  const vision = useVisionEngine()
  const { engine } = vision
  const voice = useVoicePlayer({ mode: VOICE_MODE, fetchTts: coachApi.tts })
  const saver = useSaveSession()
  const steps = useMemo(() => planToSteps(plan), [plan])

  const [phase, setPhaseState] = useState<Phase>('ready')
  const [stepIndex, setStepIndex] = useState(0)
  const [correction, setCorrection] = useState<string | null>(null)
  const [finished, setFinished] = useState<Finished | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)

  // Read by frame and event callbacks and by the async session loop: never stale.
  const phaseRef = useRef<Phase>('ready')
  const stepRef = useRef(0)
  const outcomesRef = useRef<StepOutcome[]>([])
  const handleRef = useRef<StretchHandle | null>(null)
  const endedRef = useRef(false)
  const mountedRef = useRef(true)
  const abortRef = useRef<AbortController | null>(null)
  const saverRef = useRef<SaveSession>(saver)
  /** Per step: been in position yet, a correction played since, last countdown second spoken. */
  const cueRef = useRef({ wasInPosition: false, corrected: false, countdown: null as number | null })
  /** Metrics collected during the settle phase (null otherwise): the session's rest reference. */
  const restSamplesRef = useRef<PostureMetrics[] | null>(null)

  useEffect(() => {
    saverRef.current = saver
  })
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      endedRef.current = true
      abortRef.current?.abort()
    }
  }, [])
  // GuidedSession and CameraStage mirror their media themselves, so the engine's view must not (or it flips back).
  useEffect(() => engine.setViewOptions({ mirrored: false, fit: 'cover' }), [engine])
  // The view moves from the settle screen into GuidedSession: re-attach the detection loop to it.
  useEffect(() => {
    if (phase === 'stretching') engine.refresh()
  }, [phase, engine])

  function setPhase(next: Phase) {
    phaseRef.current = next
    setPhaseState(next)
  }

  // ~10×/s: the running stretch's state for the ring, rep counter and in-position pill.
  const live = useVisionSnapshot(engine, () => {
    const s = engine.active.stretch
    return s ? { stretchId: s.stretchId, side: s.side, ...s.state } : null
  })

  useVisionEvents(engine, (e) => {
    if (phaseRef.current !== 'stretching') return
    const step = steps[stepRef.current]
    if (!step || ('stretchId' in e && e.stretchId !== step.stretchId)) return
    const cue = cueRef.current
    if (e.type === 'correction') {
      const outcome = outcomesRef.current[stepRef.current]
      if (outcome) outcome.corrections++
      cue.corrected = true
      setCorrection(VOICE_LINES[e.correctionId] ?? null)
      void voice.play(e.correctionId, { ifIdle: true })
    } else if (e.type === 'in_position') {
      setCorrection(null)
      if (step.kind === 'hold' && (!cue.wasInPosition || cue.corrected)) {
        void voice.play(cue.wasInPosition ? 'session.good_form' : 'session.hold', { ifIdle: true })
      }
      cue.wasInPosition = true
      cue.corrected = false
    }
  })

  useVisionFrames(engine, (f) => {
    if (restSamplesRef.current && f.metrics) restSamplesRef.current.push(f.metrics)
  })

  // Spoken 3-2-1 at the end of a hold (only while actually holding).
  useVisionFrames(engine, () => {
    const step = steps[stepRef.current]
    const s = engine.active.stretch?.state
    if (phaseRef.current !== 'stretching' || !step || step.kind !== 'hold' || !s || !s.inPosition || s.done) return
    const sec = Math.ceil((s.holdMs - s.heldMs) / 1000)
    if (sec >= 1 && sec <= COUNTDOWN_FROM && cueRef.current.countdown !== sec) {
      cueRef.current.countdown = sec
      void voice.play(`countdown.${sec}`, { ifIdle: true })
    }
  })

  async function begin() {
    setError(null)
    setPhase('starting')
    endedRef.current = false
    outcomesRef.current = steps.map(() => ({ result: null, corrections: 0 }))
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort
    const startedAt = Date.now()

    // Camera and the Gemini intro in parallel. The intro never blocks the session: no text, no intro.
    const intro = coachApi
      .intro({ stretches: plan.stretches.map((s) => s.id), discomfortAreas: areas, sessionNumber }, { signal: abort.signal })
      .then((res) => res.text)
      .catch(() => null)
    const [introText] = await Promise.all([intro, vision.start()])
    if (!mountedRef.current || endedRef.current) return
    if (engine.status !== 'running') {
      setPhase('ready')
      setError(engine.error ? `Couldn't start the camera: ${engine.error.message}` : "We couldn't start the camera.")
      return
    }

    // Settle: while the intro plays, capture how the user sits right now. Every stretch measures
    // from it: the scan baseline can be days old, and sitting a little further back or to one
    // side since then would throw off checks that compare positions (shrug height, side lean).
    restSamplesRef.current = []
    setPhase('settle')
    await Promise.all([introText ? voice.say(introText) : null, wait(SETTLE_MIN_MS)])
    const rest = baselineFromSamples(restSamplesRef.current, VISION.stretches.restSamples) ?? baseline
    restSamplesRef.current = null
    if (!mountedRef.current) return

    if (!endedRef.current) setPhase('stretching')
    await runSteps(rest)
    if (mountedRef.current) await finish(startedAt, abort.signal)
  }

  async function runSteps(rest: Baseline | null) {
    for (let i = 0; i < steps.length; i++) {
      if (endedRef.current || !mountedRef.current) return
      const step = steps[i]
      const next = steps[i + 1]
      stepRef.current = i
      cueRef.current = { wasInPosition: false, corrected: false, countdown: null }
      setStepIndex(i)
      setCorrection(null)

      // Second side of the same stretch: just "switch sides". Otherwise name it and say how.
      if (i > 0 && steps[i - 1].stretchId === step.stretchId) void voice.play('session.switch_sides')
      else void voice.say(announcement(step, next))

      const handle = engine.runStretch({
        stretchId: step.stretchId,
        side: step.side,
        holdMs: step.holdMs,
        targetReps: step.targetReps,
        baseline: rest,
      })
      handleRef.current = handle
      const result = await handle.result
      handleRef.current = null
      outcomesRef.current[i] = { ...outcomesRef.current[i], result }
      if (result.status === 'done' && next?.stretchId !== step.stretchId) void voice.play('session.stretch_done')
    }
  }

  async function finish(startedAt: number, signal: AbortSignal) {
    vision.stop() // the camera's job is done
    const numbers = summarizeSession(steps, outcomesRef.current)
    const durationSeconds = Math.round((Date.now() - startedAt) / 1000)
    const work = handoff?.workMode
    setFinished({ numbers, recap: null })
    setPhase('summary')

    // Numbers only, never video.
    saverRef.current
      .save({
        stretches: numbers.stretches,
        durationSeconds,
        inPositionFraction: numbers.inPositionFraction,
        nudges: work?.nudges ?? 0,
      })
      .catch(() => {
        if (mountedRef.current) setSaveFailed(true)
      })

    const req: SummaryRequest = {
      stretches: numbers.stretches,
      durationSeconds,
      ...(work ? { workMode: { minutes: Math.round(work.minutes * 10) / 10, nudges: work.nudges } } : {}),
    }
    let recap: string
    try {
      recap = (await coachApi.summary(req, { signal })).text
    } catch {
      recap = `Nice work. You finished ${numbers.completed} of ${numbers.stretches.length} stretches.`
    }
    if (!mountedRef.current) return
    setFinished({ numbers, recap })
    void voice.say(recap)
  }

  function skip() {
    voice.stop()
    handleRef.current?.cancel()
  }

  function end() {
    endedRef.current = true
    voice.stop()
    handleRef.current?.cancel()
  }

  if (phase === 'summary' && finished) {
    return (
      <div className="flex flex-col">
        <SessionSummary
          completed={finished.numbers.completed}
          total={finished.numbers.stretches.length}
          inPositionFraction={finished.numbers.inPositionFraction}
          nudges={handoff?.workMode?.nudges}
          recap={finished.recap ?? 'Writing your recap…'}
          actions={
            <>
              <Link to="/home" className={buttonVariants({ variant: 'outline' })}>
                Home
              </Link>
              <Link to="/work" className={buttonVariants({ size: 'lg' })}>
                Back to work
              </Link>
            </>
          }
        />
        {saveFailed && (
          <p className="mx-auto px-4 text-sm text-destructive" role="alert">
            We couldn't save this session to your account.
          </p>
        )}
      </div>
    )
  }

  if (phase === 'stretching') {
    const step = steps[stepIndex]
    const next = steps[stepIndex + 1]
    // Only trust the live state once it's this step's stretch (it lags a frame at each switch).
    const s = live && live.stretchId === step.stretchId && live.side === step.side ? live : null
    return (
      <GuidedSession
        stretchId={step.stretchId}
        side={step.side ?? undefined}
        stepIndex={stepIndex}
        stepCount={steps.length}
        inPosition={s?.inPosition ?? false}
        hold={
          step.kind === 'hold'
            ? {
                progress: s ? s.heldMs / s.holdMs : 0,
                remainingMs: s ? s.holdMs - s.heldMs : step.holdMs,
                state: s?.done ? 'done' : s?.inPosition ? 'holding' : 'paused',
              }
            : undefined
        }
        reps={
          step.kind === 'reps'
            ? { count: s?.reps ?? 0, target: step.targetReps, phase: s?.inPosition ? 'up' : 'down' }
            : undefined
        }
        correction={correction}
        upNext={next ? { stretchId: next.stretchId, side: next.side ?? undefined } : null}
        media={<VisionView engine={engine} className="size-full" />}
        actions={
          <>
            <Button variant="ghost" onClick={skip}>
              Skip
            </Button>
            <Button variant="outline" onClick={end}>
              End session
            </Button>
          </>
        }
      />
    )
  }

  if (phase === 'settle') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-col gap-2">
          <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">Get comfortable</h1>
          <p className="max-w-2xl text-base text-muted-foreground">
            Sit the way you normally do, facing the screen. Each stretch is measured from how you sit right now.
          </p>
        </header>
        <CameraStage
          media={<VisionView engine={engine} className="size-full" />}
          status="capturing"
          prompt="Sit comfortably"
          detail="Face the screen and let your arms relax."
        />
        <div className="flex justify-end">
          <Button variant="outline" onClick={end}>
            End session
          </Button>
        </div>
      </div>
    )
  }

  // ready / starting
  const minutes = Math.max(1, Math.round(steps.reduce((ms, s) => ms + s.holdMs + 10_000, 0) / 60_000))
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">Stretch break</h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          {plan.stretches.length} stretches, about {minutes} {minutes === 1 ? 'minute' : 'minutes'}. A voice talks you
          through each one. The camera checks your form, and each hold only counts down while you're in position.
        </p>
      </header>
      <section className="rounded-3xl border-2 border-border bg-card p-6">
        <PlanView plan={plan} compact />
      </section>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p className="mr-auto text-sm text-muted-foreground">Turn your sound on. The video never leaves this laptop.</p>
        <Button size="lg" loading={phase === 'starting'} onClick={() => void begin()}>
          {phase === 'starting' ? 'Getting ready' : 'Start'}
        </Button>
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
