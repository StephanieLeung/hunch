/**
 * Posture scan (onboarding): front scan → discomfort → plan, saved to the
 * user's profile and plan collections. Signed-in only: the plan route costs
 * money (CLAUDE.md rule 7).
 *
 * The camera and pose detection run in this browser; only numbers (baseline,
 * drift summary, discomfort areas) go to /api/coach/plan and the database
 * (rule 1). The camera turns off as soon as the scan is done.
 *
 * The side-view step slots in between front and discomfort once
 * engine.calibrateSide() lands (feat/side-view-scan). Until then the step bar
 * shows it as skipped and the plan uses the front view only.
 */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui'
import {
  BuildingPlan,
  CameraStage,
  Cat,
  DiscomfortPicker,
  OnboardingShell,
  PlanView,
  onboardingSteps,
  type CameraStatus,
  type DiscomfortArea,
  type OnboardingStepId,
} from '@/components/coach'
import { DEBUG_OVERLAY } from '@/config'
import { CoachApiError, coachApi, type PlanResponse } from '@/lib/coach-api'
import { useSaveScan } from '@/lib/coach-data'
import { scanInsight } from '@/lib/scan-insight'
import type { SideChange } from '@/server/coach-schemas'
import { VISION } from '@/vision/config'
import { useVisionEngine, useVisionSnapshot, VisionView, type Baseline, type DriftSummary } from '@/vision/engine'

type Step = Extract<OnboardingStepId, 'front' | 'discomfort' | 'plan'>
type Capture = 'idle' | 'capturing' | 'failed' | 'done'

/** Steps not run in this flow (the side scan, until it's built). */
const SKIPPED: OnboardingStepId[] = ['side']

const PHASE_COPY = {
  upright: { prompt: 'Sit up straight', detail: 'Tall and comfortable, shoulders relaxed.', totalMs: VISION.calibration.uprightMs },
  natural: { prompt: 'Now sit naturally and work', detail: 'Type, read, scroll. Just be yourself.', totalMs: VISION.calibration.naturalMs },
} as const

interface FrontScan {
  baseline: Baseline
  drift: DriftSummary
}

const SAVE_ERROR = "We couldn't save your plan to your account. Try again."

function planErrorMessage(err: unknown): string {
  if (err instanceof CoachApiError && err.status === 401) return 'Your session has expired. Sign in again, then retry.'
  return "We couldn't build your plan. Check your connection and try again."
}

export default function ScanPage() {
  const vision = useVisionEngine()
  const { engine } = vision
  const saver = useSaveScan()

  const [step, setStep] = useState<Step>('front')
  const [capture, setCapture] = useState<Capture>('idle')
  const [front, setFront] = useState<FrontScan | null>(null)
  /** Side-view change; stays null until the side scan exists (or when it's skipped). */
  const [side] = useState<SideChange | null>(null)
  const [areas, setAreas] = useState<DiscomfortArea[]>([])
  const [planRes, setPlanRes] = useState<PlanResponse | null>(null)
  const [building, setBuilding] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The in-flight plan request; aborted on redo and on unmount. */
  const abortRef = useRef<AbortController | null>(null)

  // The coach UI frames the camera in a 4:3 box: crop to fill it (the skeleton crops the same way).
  useEffect(() => engine.setViewOptions({ fit: 'cover' }), [engine])
  // Don't leave a paid request running after the user leaves.
  useEffect(() => () => abortRef.current?.abort(), [])

  // ~10×/s: the running capture's phase and time left, for the prompt and countdown ring.
  const live = useVisionSnapshot(engine, () => engine.active.calibration?.state ?? null)
  const livePhase = live && (live.phase === 'upright' || live.phase === 'natural') ? live.phase : null

  function startCapture() {
    setCapture('capturing')
    const cal = engine.calibrate()
    void cal.result.then((outcome) => {
      if (outcome.status === 'done') {
        setFront({ baseline: outcome.baseline, drift: outcome.drift })
        setCapture('done')
        // Nothing else needs the camera: turn it off now.
        vision.stop()
      } else if (outcome.status === 'failed') {
        setCapture('failed')
      }
    })
  }

  async function buildPlan() {
    if (!front) return
    setStep('plan')
    setError(null)
    setBuilding(true)
    abortRef.current?.abort()
    const abort = new AbortController()
    abortRef.current = abort
    let stage: 'plan' | 'save' = 'plan'
    try {
      // Keep a plan we already paid for: a retry after a failed save doesn't call Gemini again.
      let res = planRes
      if (!res) {
        res = await coachApi.plan(
          { front: front.drift, side: side ?? undefined, discomfortAreas: areas },
          { signal: abort.signal },
        )
        setPlanRes(res)
      }
      stage = 'save'
      if (!saver.ready) throw new Error('Still connecting to your account.')
      await saver.save(
        { baseline: front.baseline, drift: front.drift, side, discomfortAreas: areas },
        { ...res.plan, source: res.source },
      )
      if (abortRef.current === abort) setSaved(true)
    } catch (err) {
      if (abortRef.current !== abort || abort.signal.aborted) return
      setError(stage === 'save' ? SAVE_ERROR : planErrorMessage(err))
    } finally {
      if (abortRef.current === abort) setBuilding(false)
    }
  }

  function redo() {
    abortRef.current?.abort()
    abortRef.current = null
    setStep('front')
    setCapture('idle')
    setFront(null)
    setPlanRes(null)
    setBuilding(false)
    setSaved(false)
    setError(null)
  }

  function cameraStatus(): CameraStatus {
    if (capture === 'done') return 'done'
    if (vision.status === 'error') return 'blocked'
    if (vision.status !== 'running') return 'starting'
    if (capture === 'failed') return 'failed'
    if (capture === 'capturing' && livePhase) return 'capturing'
    return 'live'
  }

  function frontActions() {
    if (capture === 'done') {
      return (
        <Button size="lg" onClick={() => setStep('discomfort')}>
          Next
        </Button>
      )
    }
    if (vision.status !== 'running') return undefined
    return (
      <Button size="lg" loading={capture === 'capturing'} onClick={startCapture}>
        {capture === 'capturing' ? 'Scanning' : capture === 'failed' ? 'Try again' : 'Start scan'}
      </Button>
    )
  }

  const steps = onboardingSteps(step, SKIPPED)

  if (step === 'front') {
    const copy = livePhase ? PHASE_COPY[livePhase] : null
    return (
      <OnboardingShell
        steps={steps}
        title="Front scan"
        description="Sit facing your screen. First sit up tall for a few seconds, then just work like you normally do. We measure the difference, not some ideal."
        footer={frontActions()}
      >
        <div className="mx-auto w-full max-w-3xl">
          {vision.status === 'idle' && capture !== 'done' ? (
            <CameraOffPanel onStart={() => void vision.start()} />
          ) : (
            <CameraStage
              // The engine's view mirrors itself; mirroring here too would flip it back.
              mirrored={false}
              media={<VisionView engine={engine} className="size-full" />}
              status={cameraStatus()}
              prompt={copy?.prompt}
              detail={copy?.detail}
              countdown={copy && live ? { remainingMs: live.remainingMs, totalMs: copy.totalMs } : undefined}
              onRetry={vision.status === 'error' ? () => void vision.start() : startCapture}
            />
          )}
          {vision.error && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              Couldn't start the camera: {vision.error.message}
            </p>
          )}
        </div>
      </OnboardingShell>
    )
  }

  if (step === 'discomfort') {
    return (
      <OnboardingShell
        steps={steps}
        title="Where do you feel it?"
        description="This helps pick stretches that matter to you. None is a fine answer too."
        footer={
          <Button size="lg" onClick={() => void buildPlan()}>
            Build my plan
          </Button>
        }
      >
        <DiscomfortPicker value={areas} onChange={setAreas} />
      </OnboardingShell>
    )
  }

  // step === 'plan'
  const plan = planRes?.plan ?? null
  return (
    <OnboardingShell
      steps={steps}
      title="Your plan"
      footer={
        saved ? undefined : (
          <Button size="lg" loading={building} onClick={() => void buildPlan()}>
            {building ? 'Building your plan' : 'Try again'}
          </Button>
        )
      }
    >
      {saved && plan ? (
        <div className="flex flex-col gap-3">
          <PlanView
            plan={plan}
            insight={scanInsight(front?.drift, side)}
            actions={
              <>
                <Button variant="outline" onClick={redo}>
                  Redo scan
                </Button>
                <Link to="/home" className={buttonVariants({ size: 'lg' })}>
                  Back to home
                </Link>
              </>
            }
          />
          {DEBUG_OVERLAY && planRes && (
            <p className="text-xs text-muted-foreground">
              Plan source: {planRes.source}
              {planRes.fallbackReason ? ` (${planRes.fallbackReason})` : ''}
            </p>
          )}
        </div>
      ) : error ? (
        <div className="flex items-center gap-4 rounded-3xl border-2 border-dashed border-input px-5 py-6" role="alert">
          <Cat pose="slouch" className="size-16 shrink-0" />
          <p className="text-base text-foreground">{error}</p>
        </div>
      ) : (
        <BuildingPlan areas={areas} />
      )}
    </OnboardingShell>
  )
}

/** Where the camera will appear, before it's on. Turning it on is a click (permission prompt). */
function CameraOffPanel({ onStart }: { onStart: () => void }) {
  return (
    <div className="grid aspect-[4/3] w-full place-items-center rounded-[1.75rem] border-[3px] border-dashed border-input bg-card p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3">
        <Cat pose="tall" className="size-24" />
        <p className="font-display text-2xl leading-tight font-bold text-foreground">Ready when you are</p>
        <p className="text-sm text-muted-foreground">
          Your browser will ask to use the camera. Pose detection runs on this laptop, so the video never leaves it.
        </p>
        <Button size="lg" onClick={onStart}>
          Turn on camera
        </Button>
      </div>
    </div>
  )
}
