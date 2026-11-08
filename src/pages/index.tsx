/**
 * Landing page — a STATIC page, prerendered at build (prerender.ts).
 *
 * No DeepSpace providers, no auth or data hooks, nothing that touches
 * window/document during render. Motion is CSS keyframes only, and every
 * animation ends on its final frame under reduced motion.
 */

import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Seo } from '../components/Seo'
import { STACK } from '../components/StackLogos'
import { Cat, HoldRing, PLAN_STRETCH_IDS, STRETCHES } from '../components/coach'
import { ThemeMenu } from '../components/ThemeToggle'
import { APP_NAME } from '../constants'
import { seo } from '../seo'

const CTA =
  'inline-flex h-14 items-center justify-center rounded-full border-2 border-navy bg-pink px-8 font-display text-xl font-bold text-navy shadow-[0_8px_20px_-8px_rgba(33,53,83,0.55)] outline-none transition-[background-color,transform,box-shadow] duration-200 ease-out hover:bg-pink-hover active:translate-y-px focus-visible:ring-[3px] focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-background'

/** The hero cat, mid "cat" stretch, with the joints the pose model tracks. */
function StretchCat() {
  const joints: [number, number][] = [
    [985, 150],
    [880, 262],
    [330, 282],
    [948, 396],
    [296, 396],
  ]
  return (
    <svg viewBox="0 0 1200 430" className="block h-auto w-full overflow-visible" aria-hidden>
      <g transform="translate(1200 0) scale(-1 1)">
      {/* Tail: a short curl on small screens; from lg it rises up to the scan button */}
      <g fill="none" strokeLinecap="round" className="lg:hidden">
        <path d="M262 290 C130 268 112 128 200 104 C258 88 276 150 236 162" strokeWidth={46} className="stroke-navy" />
        <path d="M262 290 C130 268 112 128 200 104 C258 88 276 150 236 162" strokeWidth={33} className="stroke-butter" />
      </g>
      <g fill="none" strokeLinecap="round" className="hidden lg:block">
        <path d="M262 290 C96 282 16 150 34 10 C48 -70 -34 -130 -16 -200 C-4 -250 50 -252 48 -222" strokeWidth={46} className="stroke-navy" />
        <path d="M262 290 C96 282 16 150 34 10 C48 -70 -34 -130 -16 -200 C-4 -250 50 -252 48 -222" strokeWidth={33} className="stroke-butter" />
      </g>
      {/* Legs */}
      <g strokeLinecap="round" fill="none">
        {[
          'M300 300 L292 392',
          'M366 312 L374 392',
          'M876 272 L866 392',
          'M930 262 L950 392',
        ].map((d) => (
          <g key={d}>
            <path d={d} strokeWidth={56} className="stroke-navy" />
            <path d={d} strokeWidth={43} className="stroke-butter" />
          </g>
        ))}
      </g>
      {/* Arched back */}
      <g fill="none" strokeLinecap="round">
        <path d="M310 292 C390 84 820 84 902 252" strokeWidth={156} className="stroke-navy" />
        <path d="M310 292 C390 84 820 84 902 252" strokeWidth={141} className="stroke-butter" />
      </g>
      {/* Head */}
      <g transform="rotate(10 1000 238)">
        <path d="M948 190 L936 116 L996 160 Z" className="fill-butter stroke-navy" strokeWidth={8} strokeLinejoin="round" />
        <path d="M1052 190 L1068 116 L1006 160 Z" className="fill-butter stroke-navy" strokeWidth={8} strokeLinejoin="round" />
        <path d="M954 178 L948 136 L984 162 Z" className="fill-pink" />
        <path d="M1046 178 L1056 136 L1020 162 Z" className="fill-pink" />
        <ellipse cx={1000} cy={238} rx={96} ry={80} className="fill-butter stroke-navy" strokeWidth={8} />
        <ellipse cx={946} cy={262} rx={15} ry={10} className="fill-pink" opacity={0.85} />
        <ellipse cx={1054} cy={262} rx={15} ry={10} className="fill-pink" opacity={0.85} />
        <path d="M955 236 Q968 220 981 236" fill="none" className="stroke-navy" strokeWidth={7} strokeLinecap="round" />
        <path d="M1019 236 Q1032 220 1045 236" fill="none" className="stroke-navy" strokeWidth={7} strokeLinecap="round" />
        <path d="M991 254 L1009 254 L1000 264 Z" className="fill-pink stroke-navy" strokeWidth={4} strokeLinejoin="round" />
        <path d="M984 272 Q992 282 1000 272 Q1008 282 1016 272" fill="none" className="stroke-navy" strokeWidth={6} strokeLinecap="round" />
      </g>
      {/* Tracked joints */}
      <g fill="none" className="stroke-ink" strokeWidth={4} strokeDasharray="2 12" strokeLinecap="round">
        <path d={`M${joints[0].join(' ')} L${joints[1].join(' ')} L${joints[2].join(' ')}`} />
        <path d={`M${joints[1].join(' ')} L${joints[3].join(' ')}`} />
        <path d={`M${joints[2].join(' ')} L${joints[4].join(' ')}`} />
      </g>
      {joints.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={13} className="fill-teal stroke-navy" strokeWidth={5} />
      ))}
      </g>
    </svg>
  )
}

const STEPS = [
  { title: 'Scan your posture', body: 'Sit tall for a few seconds. That is your baseline: we measure you against yourself, not some ideal.' },
  { title: 'Get a plan made for you', body: 'Tell us where it aches, and Gemini picks three or four stretches for you, each with a one-line reason.' },
  {
    title: 'Work with a gentle nudge',
    body: 'A tiny window floats on top of your work. Slouch for a while and it nudges you, kindly. After about ten minutes, your plan is retuned to how you actually sat.',
  },
  { title: 'Stretch with a voice coach', body: 'An ElevenLabs voice talks you through each stretch while the camera checks your form.' },
]

export default function Landing() {
  return (
    <>
      <Seo {...seo} path="/" />
      <div data-testid="static-landing" className="bg-background text-ink">
        {/* ── First viewport ─────────────────────────────────────────── */}
        <section className="relative flex flex-col overflow-hidden bg-sky-field lg:min-h-[min(100svh,1000px)]">
          <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-5 sm:px-8">
            <span className="flex items-center gap-2 font-display text-xl font-bold">
              <Cat pose="tall" className="size-9" />
              {APP_NAME}
            </span>
            <div className="flex items-center gap-2">
              <ThemeMenu className="border-ink/20 bg-transparent text-ink hover:bg-background/40 hover:text-ink data-[popup-open]:bg-background/40 data-[popup-open]:text-ink" />
              <Link
                to="/home"
                className="rounded-full px-4 py-2 text-sm font-semibold underline decoration-ink/40 decoration-2 underline-offset-4 outline-none hover:decoration-ink focus-visible:ring-[3px] focus-visible:ring-ink"
              >
                Open app
              </Link>
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 pt-6 sm:px-8 sm:pt-10">
            <h1 className="animate-rise max-w-[14ch] text-[clamp(3.25rem,8.5vw,6rem)] leading-[0.92] font-extrabold tracking-[-0.02em] lg:max-w-none">
              Stretch like you mean it.
            </h1>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <p className="animate-rise max-w-xl text-lg leading-relaxed sm:text-xl">
              A free posture coach in your browser. It notices when you slouch, nudges you gently, and a voice coach
              talks you through your stretches.
            </p>
            {/* z-10 sits on this row, not the button: the entrance animation makes the row its own
                stacking layer, so a z-index inside it can't lift the button over the cat's tail. */}
            <div className="relative z-10 animate-rise flex flex-wrap items-center gap-x-6 gap-y-3 lg:flex-row-reverse lg:pb-1">
              <Link to="/scan" className={`${CTA} hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-10px_rgba(33,53,83,0.6)]`}>
                Start your posture scan
              </Link>
              <a
                href="#how"
                className="text-base font-semibold underline decoration-ink/40 decoration-2 underline-offset-4 outline-none hover:decoration-ink focus-visible:ring-[3px] focus-visible:ring-ink"
              >
                How it works
              </a>
            </div>
            </div>
          </div>

          {/* Below lg the cat follows the copy; from lg it stands in the empty right half, paws on the floor */}
          <div className="flex flex-col lg:mt-auto">
            <div className="px-2 pt-8 sm:px-8 lg:pointer-events-none lg:absolute lg:right-[11%] lg:bottom-4 lg:left-[18%] lg:px-0 lg:pt-0">
              <StretchCat />
            </div>
            <p className="flex items-center gap-2 px-4 py-5 text-sm font-semibold sm:px-8 lg:mx-auto lg:w-full lg:max-w-7xl lg:pb-10">
              <Lock className="size-4" aria-hidden />
              Your video never leaves this laptop.
            </p>
            <div className="h-4 bg-ink dark:bg-input" aria-hidden />
          </div>
        </section>

        {/* ── It notices, gently ─────────────────────────────────────── */}
        <section id="how" className="mx-auto grid w-full max-w-7xl scroll-mt-4 gap-12 px-4 py-20 sm:px-8 lg:grid-cols-2 lg:items-center lg:py-28">
          <div className="flex flex-col items-center gap-5">
            <div className="relative aspect-square w-full max-w-sm">
              <div className="absolute inset-0 animate-show-slouch">
                <Cat pose="slouch" showLandmarks className="size-full" />
              </div>
              <div className="absolute inset-0 animate-show-tall">
                <Cat pose="tall" showLandmarks className="size-full" />
              </div>
            </div>
            <p className="relative h-10 w-56 text-center font-display text-xl font-bold" aria-hidden>
              <span className="absolute inset-0 grid animate-show-slouch place-items-center rounded-full bg-gold text-navy">Little slouch</span>
              <span className="absolute inset-0 grid animate-show-tall place-items-center rounded-full bg-teal text-navy">Sitting tall</span>
            </p>
          </div>
          <div className="flex flex-col gap-8">
            <h2 className="text-5xl leading-[0.95] font-extrabold sm:text-6xl">It notices. Gently.</h2>
            <ol className="flex flex-col gap-6">
              {STEPS.map((step, i) => (
                <li key={step.title} className="reveal-on-scroll flex gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-navy bg-butter font-display text-lg font-bold text-navy">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-2xl leading-tight font-bold">{step.title}</h3>
                    <p className="mt-1 max-w-md text-base text-muted-foreground">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Stretches that check your form ─────────────────────────── */}
        <section className="bg-lilac-field">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 px-4 py-20 sm:px-8 lg:py-24">
            <div className="flex flex-col gap-10 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex max-w-xl flex-col gap-4">
                <h2 className="text-5xl leading-[0.95] font-extrabold sm:text-6xl">The timer only counts when you&apos;re really stretching.</h2>
                <p className="text-lg">
                  Drop out of position and the hold pauses, and the coach tells you what to fix. Get back into it and
                  the clock picks up where it left off.
                </p>
              </div>
              <div className="flex items-center gap-4 self-center rounded-[2rem] border-2 border-ink bg-card p-5">
                <HoldRing progress={0.4} remainingMs={12_000} state="paused" className="w-40" />
                <p className="max-w-[12rem] rounded-2xl bg-butter px-4 py-3 text-base font-semibold text-navy">
                  Keep your shoulders down while you tilt.
                </p>
              </div>
            </div>
            <ul className="grid grid-cols-2 gap-6 md:grid-cols-4">
              {PLAN_STRETCH_IDS.map((id) => (
                <li key={id} className="reveal-on-scroll flex flex-col items-center gap-2 text-center">
                  <Cat pose={id} className="size-32" />
                  <span className="font-display text-lg leading-tight font-bold">{STRETCHES[id].name}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Privacy ────────────────────────────────────────────────── */}
        <section className="bg-navy text-white dark:bg-background">
          <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:py-24">
            <div className="flex flex-col gap-4">
              <h2 className="text-5xl leading-[0.95] font-extrabold text-butter sm:text-6xl">Your video never leaves this laptop.</h2>
              <p className="max-w-xl text-lg text-sky">
                Pose detection runs right here in your browser with MediaPipe, so nothing from your camera is uploaded
                or recorded, and it keeps working on bad Wi-Fi. All we keep is a few numbers, measured against your own
                upright posture. Gemini only ever sees those numbers, never a picture.
              </p>
            </div>
            <div className="relative flex flex-col items-start sm:flex-row sm:items-end">
              <Cat pose="rest" className="relative z-10 -mb-7 ml-2 size-36 shrink-0 sm:mb-0 sm:-mr-10 sm:ml-0 sm:size-52" />
              <figure className="reveal-on-scroll relative w-full flex-1 rounded-[1.75rem] bg-card p-5 text-ink sm:pl-12 dark:border-2 dark:border-border">
                <figcaption className="font-display text-xl leading-tight font-bold">Everything we save</figcaption>
                <dl className="mt-3 flex flex-col divide-y divide-border font-display text-lg">
                  {[
                    ['Head drifting forward', '9% of the time'],
                    ['Time spent slouching', '18%'],
                    ['Where it aches', 'neck, shoulders'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex flex-col py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                      <dt className="text-base font-sans text-muted-foreground">{k}</dt>
                      <dd className="font-bold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-sm text-muted-foreground">
                  Example values. No pictures, no video, ever. Saved in your browser, or in your DeepSpace account if you
                  sign in.
                </p>
              </figure>
            </div>
          </div>
        </section>

        {/* ── Close ──────────────────────────────────────────────────── */}
        <section className="bg-sky-field">
          <div className="mx-auto flex w-full max-w-7xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-8">
            <Cat pose="chest_opener" className="size-40" />
            <h2 className="max-w-2xl text-5xl leading-[0.95] font-extrabold sm:text-6xl">Your neck will thank you.</h2>
            <p className="max-w-md text-lg">The scan takes five seconds. It&apos;s free, and no account is needed.</p>
            <Link to="/scan" className={CTA}>
              Start your posture scan
            </Link>
          </div>
          <footer className="border-t-2 border-ink/10 px-4 py-8 sm:px-8">
            <div className="mx-auto flex w-full max-w-7xl flex-col items-center gap-6">
              <h2 className="font-sans text-sm font-semibold">Built with</h2>
              <ul className="grid grid-cols-2 gap-x-8 gap-y-5 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-12">
                {STACK.map((tool) => (
                  <li key={tool.name} className="flex items-center gap-3">
                    <span className="size-7 shrink-0">{tool.logo}</span>
                    <span className="flex flex-col">
                      <span className="font-display text-lg leading-tight font-bold">{tool.name}</span>
                      <span className="text-sm text-ink/80">{tool.role}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-center text-sm">{APP_NAME}: a free posture coach for people who sit at a desk all day.</p>
            </div>
          </footer>
        </section>
      </div>
    </>
  )
}
