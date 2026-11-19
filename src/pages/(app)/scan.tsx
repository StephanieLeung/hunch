/**
 * Posture scan (onboarding): upright baseline → discomfort → starter plan,
 * saved to the user's profile and plan: in their account when signed in, in
 * this browser for a guest (lib/coach-data.tsx). No sign-in needed: the plan
 * route serves guests within a per-IP limit (CLAUDE.md rule 7).
 *
 * The scan is just "sit up straight" for a few seconds: the baseline that work
 * mode and stretches compare against. How the user really sits is measured
 * later, in work mode, which rebuilds the plan from that (usePersonalizePlan).
 * So this plan comes from the discomfort areas alone, and the profile's drift
 * stays null until then.
 *
 * The camera and pose detection run in this browser; only numbers (baseline,
 * discomfort areas) go to /api/coach/plan and the database (rule 1). The camera
 * turns off as soon as the scan is done. Front view only (no side scan).
 */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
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
import { GuestSaveNote } from '@/components/GuestSaveNote'
import { cameraProblem, logCameraError } from '@/lib/camera-error'
import { coachApi, type PlanResponse } from '@/lib/coach-api'
import { useDataMode, useSaveScan, type DataMode } from '@/lib/coach-data'
import { STARTER_PLAN_INSIGHT } from '@/lib/scan-insight'
import { VISION } from '@/vision/config'
import { useVisionEngine, useVisionSnapshot, VisionView, type Baseline } from '@/vision/engine'

type Step = Extract<OnboardingStepId, 'front' | 'discomfort' | 'plan'>
type Capture = 'idle' | 'capturing' | 'failed' | 'done'

const UPRIGHT_COPY = {
  prompt: 'Sit up straight',
  detail: 'Tall and comfortable, shoulders relaxed.',
  totalMs: VISION.calibration.uprightMs,
}

/** How long the upright capture lasts, in words (?demo=1 shortens it, and the countdown shows it). */
const SCAN_SECONDS = (() => {
  const n = Math.round(VISION.calibration.uprightMs / 1000)
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  return `${words[n] ?? n} ${n === 1 ? 'second' : 'seconds'}`
})()

const SAVE_ERROR: Record<DataMode, string> = {
  account: "We couldn't save your plan to your account. Try again.",
  guest: "We couldn't save your plan in this browser. Try again.",
}

const PLAN_ERROR = "We couldn't build your plan. Check your connection and try again."

export default function ScanPage() {
  const vision = useVisionEngine()
  const { engine } = vision
  useEffect(() => logCameraError(vision.error), [vision.error])
  const saver = useSaveScan()
  const mode = useDataMode()

  const [step, setStep] = useState<Step>('front')
  const [capture, setCapture] = useState<Capture>('idle')
  const [baseline, setBaseline] = useState<Baseline | null>(null)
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
  const capturingUpright = live?.phase === 'upright'

  function startCapture() {
    setCapture('capturing')
    // Baseline only: work mode measures how they really sit.
    const cal = engine.calibrate({ uprightOnly: true })
    void cal.result.then((outcome) => {
      if (outcome.status === 'done') {
        setBaseline(outcome.baseline)
        setCapture('done')
        // Nothing else needs the camera: turn it off now.
        vision.stop()
      } else if (outcome.status === 'failed') {
        setCapture('failed')
      }
    })
  }

  async function buildPlan() {
    if (!baseline) return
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
        // No posture numbers yet: a starter plan from the areas. Work mode personalizes it.
        res = await coachApi.plan({ discomfortAreas: areas }, { signal: abort.signal })
        setPlanRes(res)
      }
      stage = 'save'
      if (!saver.ready) throw new Error('Still connecting to your account.')
      await saver.save(
        // drift: null = not personalized from work mode yet.
        { baseline, drift: null, driftFrom: null, side: null, discomfortAreas: areas },
        { ...res.plan, source: res.source },
      )
      if (abortRef.current === abort) setSaved(true)
    } catch {
      if (abortRef.current !== abort || abort.signal.aborted) return
      setError(stage === 'save' ? SAVE_ERROR[mode] : PLAN_ERROR)
    } finally {
      if (abortRef.current === abort) setBuilding(false)
    }
  }

  function redo() {
    abortRef.current?.abort()
    abortRef.current = null
    setStep('front')
    setCapture('idle')
    setBaseline(null)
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
    if (capture === 'capturing' && capturingUpright) return 'capturing'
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
    // Before the camera runs, the panel's "Turn on camera" is the action; after a failed
    // capture, the stage's own "Try again" is (one pink button per view).
    if (vision.status !== 'running' || capture === 'failed') return undefined
    return (
      <Button size="lg" loading={capture === 'capturing'} onClick={startCapture}>
        {capture === 'capturing' ? 'Scanning' : 'Start scan'}
      </Button>
    )
  }

  const steps = onboardingSteps(step)

  if (step === 'front') {
    const copy = capturingUpright ? UPRIGHT_COPY : null
    // The stage says what went wrong: a permission block, or another app holding the camera, etc.
    const problem = vision.status === 'error' && vision.error ? cameraProblem(vision.error) : null
    return (
      <OnboardingShell
        steps={steps}
        layout="split"
        title="Posture scan"
        description={`Face your screen and sit up tall for ${SCAN_SECONDS}. That's your own upright posture: work mode compares you with it, not with some ideal.`}
        footer={frontActions()}
      >
        <div className="w-full">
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
              problem={problem ?? undefined}
            />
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
          <>
            <Button variant="ghost" size="lg" className="mr-auto" onClick={() => setStep('front')}>
              <ArrowLeft aria-hidden />
              Back
            </Button>
            <Button size="lg" onClick={() => void buildPlan()}>
              Build my plan
            </Button>
          </>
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
            insight={STARTER_PLAN_INSIGHT}
            actions={
              <>
                <Button variant="outline" size="lg" onClick={redo}>
                  Redo scan
                </Button>
                <Link to="/work" className={buttonVariants({ size: 'lg' })}>
                  Start work mode
                </Link>
              </>
            }
          />
          <GuestSaveNote variant={planRes?.fallbackReason === 'sign_in_required' ? 'savedUntailored' : 'saved'} />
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
        <p className="text-muted-foreground">
          Your browser will ask to use the camera. Pose detection runs on this laptop, so the video never leaves it.
        </p>
        <Button size="lg" onClick={onStart}>
          Turn on camera
        </Button>
      </div>
    </div>
  )
}
