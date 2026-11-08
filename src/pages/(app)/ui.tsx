/**
 * UI preview: every coach component in each of its states, with mock data, so
 * the design can be reviewed without a camera. The nav links it in dev only
 * (src/nav.ts), but the route itself is reachable by URL in production too.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { SHOULDER_SHRUG_REPS } from '@/server/stretch-library'
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { ThemeMenu, ThemeSegmented } from '@/components/ThemeToggle'
import {
  BuildingPlan,
  CameraStage,
  Cat,
  DiscomfortPicker,
  GuidedSession,
  HomeHub,
  MockFeed,
  OnboardingShell,
  PlanView,
  SessionSummary,
  SidewaysCheck,
  StepProgress,
  WorkReport,
  WorkWidget,
  onboardingSteps,
  type CatPose,
  type DiscomfortArea,
  type JourneyStage,
  type PostureStatus,
} from '@/components/coach'
import {
  MOCK_INSIGHT,
  MOCK_PLAN,
  MOCK_STARTER_PLAN,
  MOCK_STEADY_DRIFT,
  MOCK_SUMMARY,
  MOCK_WORK_DRIFT,
} from '@/components/coach/mock'

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-6 flex-col gap-6 border-t-2 border-border pt-10">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-3xl leading-tight font-bold text-foreground">
          {title}
        </h2>
        {note && <p className="max-w-2xl text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  )
}

function Specimen({ caption, children, className }: { caption: string; children: ReactNode; className?: string }) {
  return (
    <figure>
      {className ? <div className={className}>{children}</div> : children}
      <figcaption className="mt-2 font-mono text-xs text-muted-foreground">{caption}</figcaption>
    </figure>
  )
}

const SWATCHES = [
  ['sky', 'bg-sky', '#CAE1F5'],
  ['navy', 'bg-navy', '#213553'],
  ['butter', 'bg-butter', '#FFF39C'],
  ['pink (primary action)', 'bg-pink', '#FFAADC'],
  ['teal (good posture)', 'bg-teal', '#01DACC'],
  ['gold (nudge only)', 'bg-gold', '#F5BF53'],
  ['lilac', 'bg-lilac', '#E7C9F5'],
  ['peach', 'bg-peach', '#FCDCCF'],
] as const

/** Semantic tokens: these flip with the theme (themes.css). Day value, then night. */
const THEMED_SWATCHES = [
  ['background', 'bg-background', '#F4F8FD · #0F1A2B'],
  ['card', 'bg-card', '#FFFFFF · #17253A'],
  ['ink (page text, outlines)', 'bg-ink', '#213553 · #E2EBF6'],
  ['sky-field (large sky areas)', 'bg-sky-field', '#CAE1F5 · #1C3658'],
  ['lilac-field', 'bg-lilac-field', '#E7C9F5 · #2E2750'],
  ['muted', 'bg-muted', '#E8F0F9 · #1B2A40'],
] as const

const POSES: CatPose[] = [
  'tall',
  'slouch',
  'rest',
  'away',
  'neck_tilt',
  'side_reach',
  'chest_opener',
  'cross_body',
  'shrug_up',
  'neck_rotation',
  'wrist_prayer',
  'upper_back_round',
  'triceps_overhead',
]

/** Hold-timer simulator: the ring only counts down while "in position". */
function SessionSimulator() {
  const HOLD_MS = 20_000
  const [inPosition, setInPosition] = useState(true)
  const [remaining, setRemaining] = useState(HOLD_MS)

  useEffect(() => {
    if (!inPosition || remaining <= 0) return
    const t = window.setInterval(() => setRemaining((r) => Math.max(0, r - 100)), 100)
    return () => window.clearInterval(t)
  }, [inPosition, remaining])

  const done = remaining <= 0
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3 rounded-3xl bg-muted p-4">
        <Button variant={inPosition ? 'outline' : 'default'} onClick={() => setInPosition((v) => !v)} disabled={done}>
          {inPosition ? 'Break form' : 'Get back into position'}
        </Button>
        <Button variant="ghost" onClick={() => { setRemaining(HOLD_MS); setInPosition(true) }}>
          Reset
        </Button>
      </div>
      <div className="rounded-[2rem] border-2 border-border bg-background">
        <GuidedSession
          stretchId="neck_tilt"
          side="left"
          stepIndex={0}
          stepCount={5}
          inPosition={inPosition || done}
          hold={{
            progress: 1 - remaining / HOLD_MS,
            remainingMs: remaining,
            state: done ? 'done' : inPosition ? 'holding' : 'paused',
          }}
          correction={!inPosition && !done ? 'Keep your shoulders down while you tilt.' : null}
          upNext={{ stretchId: 'neck_tilt', side: 'right' }}
          media={<MockFeed pose={inPosition || done ? 'neck_tilt' : 'tall'} side="left" />}
          actions={
            <>
              <Button variant="ghost">Skip</Button>
              <Button variant="outline">End session</Button>
            </>
          }
        />
      </div>
    </div>
  )
}

export default function UiPreviewPage() {
  const [areas, setAreas] = useState<DiscomfortArea[]>(['neck', 'shoulders'])
  const [widgetPaused, setWidgetPaused] = useState(false)
  const [stage, setStage] = useState<JourneyStage>('scan')

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <h1 className="text-5xl leading-none font-extrabold text-foreground">UI preview</h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          Every coach component in each state, with mock data. Dev only. Components live in{' '}
          <code className="font-mono text-sm">src/components/coach/</code>.
        </p>
        <nav aria-label="Sections" className="flex flex-wrap gap-2 pt-2">
          {[
            ['specimen', 'Specimen'],
            ['cat', 'Cat'],
            ['onboarding', 'Onboarding'],
            ['plan', 'Plan'],
            ['widget', 'Widget'],
            ['session', 'Session'],
            ['summary', 'Summary'],
            ['home', 'Home'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold text-foreground outline-none hover:border-ink focus-visible:ring-[3px] focus-visible:ring-ink"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>

      <Section
        id="specimen"
        title="Specimen"
        note="nwHacks palette. Pink is reserved for the one primary action; gold appears only for a real, sustained slouch. Use the theme button in the nav to review the night theme: fields flip, stickers glow."
      >
        <h3 className="text-lg font-bold text-foreground">Stickers: fixed in every theme</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {SWATCHES.map(([name, cls, hex]) => (
            <li key={name} className="flex items-center gap-3">
              <span className={`size-12 shrink-0 rounded-2xl border-2 border-ink/20 ${cls}`} />
              <span className="text-sm">
                <span className="block font-semibold text-foreground">{name}</span>
                <span className="font-mono text-xs text-muted-foreground">{hex}</span>
              </span>
            </li>
          ))}
        </ul>
        <h3 className="text-lg font-bold text-foreground">Semantic: day · night</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {THEMED_SWATCHES.map(([name, cls, hex]) => (
            <li key={name} className="flex items-center gap-3">
              <span className={`size-12 shrink-0 rounded-2xl border-2 border-ink/20 ${cls}`} />
              <span className="text-sm">
                <span className="block font-semibold text-foreground">{name}</span>
                <span className="font-mono text-xs text-muted-foreground">{hex}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <p className="font-display text-6xl leading-none font-extrabold">Baloo 2 display, 800</p>
          <p className="font-display text-3xl leading-tight font-bold">Section heading, 700</p>
          <p className="text-base">Body text uses the system UI face for comfortable reading on any laptop.</p>
          <p className="text-sm text-muted-foreground">Secondary text in muted ink, at least 4.5:1 on every ground it sits on.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">Primary action</Button>
          <Button variant="outline">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button variant="destructive">Destructive</Button>
        </div>
        <div className="flex flex-wrap items-end gap-8">
          <Specimen caption="ThemeSegmented (Settings → Appearance)">
            <ThemeSegmented />
          </Specimen>
          <Specimen caption="ThemeMenu (nav, landing header)">
            <ThemeMenu />
          </Specimen>
        </div>
      </Section>

      <Section id="cat" title="The cat" note="One parametric drawing. Poses ease into each other and snap under reduced motion. Teal dots are the joints the pose model tracks.">
        <ul className="grid grid-cols-3 gap-6 sm:grid-cols-5 lg:grid-cols-9">
          {POSES.map((pose) => (
            <li key={pose}>
              <Specimen caption={pose}>
                <Cat pose={pose} className="w-full" />
              </Specimen>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-8">
          <Specimen caption="side_reach, your left / your right">
            <div className="flex gap-2">
              <Cat pose="side_reach" side="left" className="size-28" />
              <Cat pose="side_reach" side="right" className="size-28" />
            </div>
          </Specimen>
          <Specimen caption="with tracked joints">
            <Cat pose="slouch" showLandmarks className="size-28" />
          </Specimen>
        </div>
      </Section>

      <Section id="onboarding" title="Onboarding" note="Step shell, camera stage in every state, the sideways check, discomfort picker and the plan-building wait.">
        <div className="flex flex-col gap-4">
          <Specimen caption="StepProgress: posture scan current">
            <StepProgress steps={onboardingSteps('front')} />
          </Specimen>
          <Specimen caption="StepProgress: discomfort current">
            <StepProgress steps={onboardingSteps('discomfort')} />
          </Specimen>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <Specimen caption="capturing: upright">
            <CameraStage
              status="capturing"
              prompt="Sit up straight"
              detail="Tall and comfortable, shoulders relaxed."
              countdown={{ remainingMs: 3_200, totalMs: 5_000 }}
              media={<MockFeed pose="tall" />}
            />
          </Specimen>
          <Specimen caption="live">
            <CameraStage status="live" media={<MockFeed pose="tall" />} />
          </Specimen>
          <Specimen caption="starting">
            <CameraStage status="starting" />
          </Specimen>
          <Specimen caption="done">
            <CameraStage status="done" media={<MockFeed pose="tall" />} />
          </Specimen>
          <Specimen caption="failed">
            <CameraStage status="failed" media={<MockFeed pose="away" />} onRetry={() => {}} />
          </Specimen>
          <Specimen caption="blocked">
            <CameraStage status="blocked" onRetry={() => {}} />
          </Specimen>
          <Specimen caption="SidewaysCheck: waiting">
            <SidewaysCheck status="waiting" />
          </Specimen>
          <Specimen caption="SidewaysCheck: passed">
            <SidewaysCheck status="passed" />
          </Specimen>
        </div>

        <Specimen caption="OnboardingShell + DiscomfortPicker (interactive)" className="rounded-[2rem] border-2 border-border bg-background">
          <OnboardingShell
            steps={onboardingSteps('discomfort')}
            title="Where do you feel it?"
            description="This helps pick stretches that matter to you."
            footer={
              <>
                <Button variant="ghost" size="lg">Back</Button>
                <Button size="lg">Build my plan</Button>
              </>
            }
          >
            <DiscomfortPicker value={areas} onChange={setAreas} />
          </OnboardingShell>
        </Specimen>

        <Specimen caption="Building the plan: button disabled while the call runs" className="rounded-[2rem] border-2 border-border bg-background">
          <OnboardingShell
            steps={onboardingSteps('plan')}
            title="Your plan"
            footer={
              <Button size="lg" loading>
                Building your plan
              </Button>
            }
          >
            <BuildingPlan areas={areas} />
          </OnboardingShell>
        </Specimen>
      </Section>

      <Section id="plan" title="Plan" note="Full plan with an insight line (a number gets the not-a-diagnosis note), without insight, compact preview, and empty.">
        <Specimen caption="full, with insight">
          <PlanView
            plan={MOCK_PLAN}
            insight={MOCK_INSIGHT}
            insightNote="A rough number, not a diagnosis."
            actions={
              <>
                <Button variant="outline" size="lg">Stretch now</Button>
                <Button size="lg">Start work mode</Button>
              </>
            }
          />
        </Specimen>
        <div className="grid gap-6 md:grid-cols-2">
          <Specimen caption="compact" className="rounded-3xl border-2 border-border bg-card p-6">
            <PlanView plan={MOCK_PLAN} compact />
          </Specimen>
          <Specimen caption="empty">
            <PlanView plan={null} />
          </Specimen>
        </div>
      </Section>

      <Section id="widget" title="Work-mode widget" note="Shown at its real 320×180 Picture-in-Picture size. The first one is interactive (pause / resume).">
        <div className="flex flex-wrap gap-6">
          <Specimen caption={widgetPaused ? 'paused (interactive)' : 'good (interactive)'}>
            <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30 shadow-[0_12px_28px_-12px_rgba(33,53,83,0.45)]">
              <WorkWidget
                status={widgetPaused ? 'paused' : 'good'}
                nextBreakMs={32 * 60_000 + 10_000}
                onPauseToggle={() => setWidgetPaused((p) => !p)}
              />
            </div>
          </Specimen>
          {(['slouching', 'away', 'paused'] as PostureStatus[]).map((status) => (
            <Specimen key={status} caption={status}>
              <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30 shadow-[0_12px_28px_-12px_rgba(33,53,83,0.45)]">
                <WorkWidget status={status} nextBreakMs={4 * 60_000 + 5_000} onPauseToggle={() => {}} />
              </div>
            </Specimen>
          ))}
          <Specimen caption="break due (Start / Later)">
            <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30 shadow-[0_12px_28px_-12px_rgba(33,53,83,0.45)]">
              <WorkWidget status="good" nextBreakMs={0} breakDue onStartBreak={() => {}} onSnooze={() => {}} />
            </div>
          </Specimen>
          {(
            [
              { caption: 'camera on: sitting tall', status: 'good', progress: 0, pose: 'tall' },
              { caption: 'camera on: slouch building', status: 'good', progress: 0.55, pose: 'slouch' },
              { caption: 'camera on: sustained slouch', status: 'slouching', progress: 1, pose: 'slouch' },
            ] satisfies { caption: string; status: PostureStatus; progress: number; pose: CatPose }[]
          ).map((s) => (
            <Specimen key={s.caption} caption={s.caption}>
              <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30 shadow-[0_12px_28px_-12px_rgba(33,53,83,0.45)]">
                <WorkWidget
                  status={s.status}
                  nextBreakMs={18 * 60_000 + 40_000}
                  camera={<MockFeed pose={s.pose} />}
                  cameraOn
                  onCameraToggle={() => {}}
                  onPauseToggle={() => {}}
                  nudgeProgress={s.progress}
                />
              </div>
            </Specimen>
          ))}
          <Specimen caption="resizable, like the PiP window (drag the corner)">
            <div
              data-testid="widget-resizable"
              className="h-[180px] w-[320px] resize overflow-hidden rounded-xl border-2 border-ink/30 shadow-[0_12px_28px_-12px_rgba(33,53,83,0.45)]"
            >
              <WorkWidget
                className="h-full w-full"
                status="good"
                nextBreakMs={18 * 60_000 + 40_000}
                camera={<MockFeed pose="tall" />}
                cameraOn
                onCameraToggle={() => {}}
                onPauseToggle={() => {}}
                nudgeProgress={0.3}
              />
            </div>
          </Specimen>
        </div>
      </Section>

      <Section id="widget-notice" title="Widget notice" note="The plan rebuild in the widget: spinning while Gemini runs, a check for a few seconds once the new plan is saved.">
        <div className="flex flex-wrap gap-6">
          <Specimen caption="rebuilding">
            <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30">
              <WorkWidget
                status="good"
                nextBreakMs={600_000}
                onPauseToggle={() => {}}
                notice={{ kind: 'working', text: 'Tailoring your plan…' }}
              />
            </div>
          </Specimen>
          <Specimen caption="updated (slouching ground)">
            <div className="w-fit overflow-hidden rounded-xl border-2 border-ink/30">
              <WorkWidget
                status="slouching"
                nextBreakMs={600_000}
                onPauseToggle={() => {}}
                notice={{ kind: 'done', text: 'Plan updated' }}
              />
            </div>
          </Specimen>
        </div>
      </Section>

      <Section id="work-report" title="Work report" note="After work mode: what slipped (worst first, share of the time) and how the personalized plan differs from the starter plan.">
        <div className="grid gap-6 lg:grid-cols-2">
          <Specimen caption="personalized: posture + plan changes">
            <WorkReport
              drift={MOCK_WORK_DRIFT}
              minutesLabel="42 min"
              before={MOCK_STARTER_PLAN}
              after={MOCK_PLAN}
              insight="You drifted out of your upright posture 40% of the time you worked."
            />
          </Specimen>
          <div className="flex flex-col gap-6">
            <Specimen caption="stopped before the plan was personalized">
              <WorkReport drift={MOCK_WORK_DRIFT} minutesLabel="6 min" />
            </Specimen>
            <Specimen caption="posture held">
              <WorkReport drift={MOCK_STEADY_DRIFT} minutesLabel="25 min" />
            </Specimen>
          </div>
        </div>
      </Section>

      <Section id="session" title="Guided session" note="Simulator: break form and the ring pauses (dashed track, pause glyph) and a correction caption appears.">
        <SessionSimulator />
        <Specimen caption="rep counter (shoulder shrugs), last stretch" className="rounded-[2rem] border-2 border-border bg-background">
          <GuidedSession
            stretchId="shoulder_shrug"
            stepIndex={4}
            stepCount={5}
            inPosition
            reps={{ count: 5, target: SHOULDER_SHRUG_REPS, phase: 'up' }}
            correction={null}
            upNext={null}
            media={<MockFeed pose="shrug_up" />}
            actions={<Button variant="outline">End session</Button>}
          />
        </Specimen>
      </Section>

      <Section id="summary" title="Session summary">
        <div className="rounded-[2rem] border-2 border-border bg-background">
          <SessionSummary
            {...MOCK_SUMMARY}
            actions={
              <>
                <Button variant="outline" size="lg">Home</Button>
                <Button size="lg">Back to work</Button>
              </>
            }
          />
        </div>
      </Section>

      <Section id="home" title="Home hub" note="Each stage of the loop. /home picks the stage from the user's saved plan.">
        <Tabs value={stage} onValueChange={(v) => setStage(v as JourneyStage)}>
          <TabsList>
            <TabsTrigger value="scan">Scan</TabsTrigger>
            <TabsTrigger value="plan">Plan</TabsTrigger>
            <TabsTrigger value="work">Work mode</TabsTrigger>
            <TabsTrigger value="stretch">Stretch</TabsTrigger>
          </TabsList>
          {(['scan', 'plan', 'work', 'stretch'] as JourneyStage[]).map((s) => (
            <TabsContent key={s} value={s} className="mt-4 rounded-[2rem] border-2 border-border bg-background">
              <HomeHub
                stage={s}
                plan={s === 'scan' ? null : MOCK_PLAN}
                name="Sam"
                action={
                  <Button size="lg">
                    {s === 'scan' ? 'Start your posture scan' : s === 'plan' ? 'See your plan' : s === 'work' ? 'Start work mode' : 'Start stretching'}
                  </Button>
                }
                planActions={s === 'scan' ? undefined : <Button variant="link">See the full plan</Button>}
              />
            </TabsContent>
          ))}
        </Tabs>
      </Section>
    </div>
  )
}
