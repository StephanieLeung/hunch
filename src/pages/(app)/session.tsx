/**
 * Guided stretch session. The voice coach talks the user through their plan,
 * one stretch side at a time:
 *
 *   Start (click: camera + sound) → Gemini intro, spoken, while the camera
 *   captures how the user sits now (every stretch measures from that) → for each step:
 *   name + instruction spoken, engine.runStretch() → the hold timer runs only
 *   while the camera sees them in position, and correction lines play when
 *   their form is off → Gemini recap, spoken and shown → saved to sessions
 *   (the account's, or this browser's for a guest).
 *
 * Only numbers leave the browser: the stretch IDs for the intro, and the
 * results for the recap and the sessions collection (CLAUDE.md rule 1).
 * Arriving from /work, router state carries the work-mode stats for the recap.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Lock, Volume2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui'
import { BuildingPlan, CameraStage, Cat, CatLoading, GuidedSession, PlanView, SessionSummary, type Plan } from '@/components/coach'
import { ScanFirst } from '@/components/ScanFirst'
import { VOICE_MODE } from '@/config'
import { cameraErrorCopy } from '@/lib/camera-error'
import { coachApi, type SummaryRequest } from '@/lib/coach-api'
import { useDataMode, useSaveSession, usePlan, useProfile, useSessionCount, type SaveSession } from '@/lib/coach-data'
import {
  announcementLines,
  planToSteps,
  stretchBaseline,
  summarizeSession,
  type SessionNumbers,
  type SessionStep,
  type StepOutcome,
} from '@/lib/session-steps'
import { latestPlanRebuild } from '@/lib/use-personalize-plan'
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
import { WORK_MODE } from '@/workmode/config'
import type { SessionHandoff } from '@/workmode/use-work-mode'

/** `settle`: camera on, intro playing, the user's neutral reference being captured. */
type Phase = 'ready' | 'starting' | 'settle' | 'stretching' | 'summary'

/** Seconds left in a hold that get a spoken countdown. */
const COUNTDOWN_FROM = 3

/** Shortest settle (the intro usually runs longer): plenty of frames for the rest reference. */
const SETTLE_MIN_MS = 2_000

/** Once the camera is on, how long the settle step waits for a slow Gemini intro before going on without it. */
const INTRO_WAIT_MS = 5_000

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function SessionPage() {
  const plan = usePlan()
  const profile = useProfile()
  const history = useSessionCount()
  if (plan.status === 'loading' || profile.status === 'loading' || history.status === 'loading') return <CatLoading />
  if (!plan.data) return <ScanFirst reason="Your stretch session follows the plan your posture scan builds." />
  return (
    <Session
      plan={plan.data}
      planPersonalized={profile.data?.driftFrom === 'work'}
      baseline={stretchBaseline(profile.data?.baseline)}
      areas={profile.data?.discomfortAreas ?? []}
      sessionNumber={history.count + 1}
    />
  )
}

interface SessionProps {
  plan: Plan
  /** The plan was rebuilt from work mode (profile driftFrom 'work'; set after the plan is saved). */
  planPersonalized: boolean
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

function Session({ plan, planPersonalized, baseline, areas, sessionNumber }: SessionProps) {
  const location = useLocation()
  const handoff = (location.state ?? null) as SessionHandoff | null
  const vision = useVisionEngine()
  const { engine } = vision
  const mode = useDataMode()
  // ElevenLabs TTS is signed-in only (CLAUDE.md rule 7): guests hear the intro and recap in the browser voice.
  const voice = useVoicePlayer({ mode: VOICE_MODE, fetchTts: mode === 'account' ? coachApi.tts : undefined })
  const saver = useSaveSession()
  /**
   * The plan this session runs, fixed at Start. The plan can change under us (work mode's
   * rebuild saving a moment after the user clicked through to the break): before Start the
   * page shows the newest plan, after it the steps never change mid-session.
   */
  const [startedPlan, setStartedPlan] = useState<Plan | null>(null)
  const activePlan = startedPlan ?? plan
  const steps = useMemo(() => planToSteps(activePlan), [activePlan])

  // Arriving from /work while the plan rebuild was still running: it saves in the background,
  // and the profile's driftFrom turns 'work' once the new plan is in (live queries). Wait for
  // that on the start screen, at most WORK_MODE.planWaitMaxMs, and let the user skip it.
  // Router state survives a reload and Back, the request doesn't: only wait for one this page
  // load started, and stop as soon as it ends without saving.
  const [waitingForPlan, setWaitingForPlan] = useState(
    () => handoff?.planRebuilding === true && !planPersonalized && latestPlanRebuild() !== null,
  )
  const [planUpdated, setPlanUpdated] = useState(false)
  useEffect(() => {
    if (!waitingForPlan || !planPersonalized) return
    setWaitingForPlan(false)
    setPlanUpdated(true)
  }, [planPersonalized, waitingForPlan])
  useEffect(() => {
    if (!waitingForPlan) return
    let live = true
    void latestPlanRebuild()?.then((saved) => {
      if (live && !saved) setWaitingForPlan(false)
    })
    const t = window.setTimeout(() => setWaitingForPlan(false), WORK_MODE.planWaitMaxMs)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [waitingForPlan])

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
  /** Ends the settle wait at once when the user ends the session there. */
  const endSettleRef = useRef<(() => void) | null>(null)
  /** The Gemini intro, fetched once per plan: Start again (e.g. after a camera error) doesn't pay twice. */
  const introRef = useRef<{ key: string; text: Promise<string | null>; abort: AbortController } | null>(null)

  useEffect(() => {
    saverRef.current = saver
  })
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      endedRef.current = true
      abortRef.current?.abort()
      introRef.current?.abort.abort()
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

  /**
   * Back to the start screen (camera failed, or ended during settle). Unpin the plan: the next
   * Start runs (and its closures see) the newest one, e.g. a work-mode rebuild that landed meanwhile.
   */
  function backToReady() {
    setStartedPlan(null)
    setPhase('ready')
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
    } else if (e.type === 'rep') {
      // Rep stretches never emit in_position: a good rep is what clears the caption.
      setCorrection(null)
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
      // Interrupt, never wait or drop: a number spoken late (or skipped because "Hold it there"
      // or the previous number was still playing) is worse than cutting a line short.
      void voice.play(`countdown.${sec}`, { interrupt: true })
    }
  })

  async function begin() {
    setStartedPlan(plan)
    setError(null)
    setPhase('starting')
    endedRef.current = false
    outcomesRef.current = steps.map(() => ({ result: null, corrections: 0 }))
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort
    const startedAt = Date.now()

    // The Gemini intro loads while the camera starts. It never holds the session up: no text, no intro.
    const ids = plan.stretches.map((s) => s.id)
    const key = ids.join(',')
    let cached = introRef.current
    if (cached?.key !== key) {
      cached?.abort.abort()
      const introAbort = new AbortController()
      const text = coachApi
        .intro({ stretches: ids, discomfortAreas: areas, sessionNumber }, { signal: introAbort.signal })
        .then((res) => res.text)
        .catch(() => null)
      cached = { key, text, abort: introAbort }
      introRef.current = cached
    }
    const intro = cached.text
    await vision.start()
    if (!mountedRef.current || endedRef.current) return
    if (engine.status !== 'running') {
      backToReady()
      setError(cameraErrorCopy(engine.error))
      return
    }

    // Settle: while the intro plays, capture how the user sits right now. Every stretch measures
    // from it: the scan baseline can be days old, and sitting a little further back or to one
    // side since then would throw off checks that compare positions (shrug height, side lean).
    restSamplesRef.current = []
    setPhase('settle')
    const ended = new Promise<void>((resolve) => {
      endSettleRef.current = resolve
    })
    const speakIntro = async () => {
      // Usually here by now. If Gemini is slow, a short wait, then on without it.
      const text = await Promise.race([intro, wait(INTRO_WAIT_MS).then(() => null)])
      // Not if this run ended (or a newer Start replaced it) meanwhile.
      if (text && !endedRef.current && !abort.signal.aborted) await voice.say(text)
    }
    await Promise.race([Promise.all([speakIntro(), wait(SETTLE_MIN_MS)]), ended])
    endSettleRef.current = null
    const rest = baselineFromSamples(restSamplesRef.current, VISION.stretches.restSamples) ?? baseline
    restSamplesRef.current = null
    if (!mountedRef.current) return
    if (endedRef.current) {
      // Ended before the first stretch: nothing to save or recap, so back to the start screen.
      vision.stop()
      backToReady()
      return
    }

    setPhase('stretching')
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

      // Second side of the same stretch: just "switch sides". Otherwise which side, then name it
      // and say how. All committed clips, so it's the same voice as the rest of the coaching.
      for (const id of announcementLines(step, steps[i - 1], next)) void voice.play(id)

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
    endSettleRef.current?.()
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
          <p className="mx-auto px-4 text-destructive" role="alert">
            {mode === 'account'
              ? "We couldn't save this session to your account."
              : "We couldn't save this session in this browser."}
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
      <div className="mx-auto grid w-full max-w-6xl items-start gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
        <header className="flex flex-col gap-3 lg:order-2 lg:pt-2">
          <h1 className="text-4xl leading-none font-bold text-foreground sm:text-5xl">Get comfortable</h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Sit the way you normally do, facing the screen. Each stretch is measured from how you sit right now.
          </p>
          <div>
            <Button variant="outline" onClick={end}>
              End session
            </Button>
          </div>
        </header>
        <div className="lg:order-1">
          <CameraStage
            media={<VisionView engine={engine} className="size-full" />}
            status="capturing"
            prompt="Sit comfortably"
            detail="Face the screen and let your arms relax."
          />
        </div>
      </div>
    )
  }

  // ready / starting
  const minutes = Math.max(1, Math.round(steps.reduce((ms, s) => ms + s.holdMs + 10_000, 0) / 60_000))
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      {/* The break's opening: the cat in the first stretch on a sky field, with the one button. */}
      <section className="flex flex-col items-center gap-6 rounded-[2rem] bg-sky-field px-6 py-8 sm:flex-row sm:items-center sm:gap-8 sm:px-10 sm:py-10">
        <Cat
          pose={waitingForPlan ? 'tall' : (activePlan.stretches[0]?.id ?? 'tall')}
          className="size-44 shrink-0 sm:size-52"
        />
        <div className="flex w-full flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="text-5xl leading-none font-extrabold text-ink sm:text-6xl">Stretch break</h1>
            <p className="text-lg leading-relaxed text-ink">
              {activePlan.stretches.length} stretches, about {minutes} {minutes === 1 ? 'minute' : 'minutes'}. Each hold
              only counts down while you're in position.
            </p>
          </div>
          <p className="flex items-start gap-3 rounded-3xl rounded-bl-md border-2 border-navy bg-butter px-4 py-3 text-lg font-semibold text-navy">
            <Volume2 className="mt-0.5 size-6 shrink-0" aria-hidden />
            Turn your sound on. I'll talk you through each stretch.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" loading={phase === 'starting' || waitingForPlan} onClick={() => void begin()}>
              {phase === 'starting' ? 'Getting ready' : waitingForPlan ? 'Finishing your plan' : 'Start'}
            </Button>
            {waitingForPlan && (
              <Button variant="ghost" size="lg" onClick={() => setWaitingForPlan(false)}>
                Use my current plan
              </Button>
            )}
            <span className="inline-flex items-center gap-1.5 text-ink/80">
              <Lock className="size-4" aria-hidden />
              The video never leaves this laptop.
            </span>
          </div>
        </div>
      </section>
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
      {waitingForPlan ? (
        <BuildingPlan
          title="Finishing your new plan"
          detail="Hunch is tailoring your stretches to how you sat while you worked. Almost there."
        />
      ) : (
        <>
          {planUpdated && (
            <div className="flex items-center gap-4 rounded-3xl border-2 border-navy bg-butter px-5 py-4 text-navy" role="status">
              <Cat pose="tall" className="size-12 shrink-0" />
              <p className="font-display text-xl leading-tight font-bold">
                Your plan was just updated from how you sat. These are your new stretches.
              </p>
            </div>
          )}
          <section className="rounded-3xl border-2 border-border bg-card p-6">
            <PlanView plan={activePlan} compact />
          </section>
        </>
      )}
    </div>
  )
}
