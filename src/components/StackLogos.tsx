/**
 * The tools Hunch is built with, for the landing page's "Built with" row.
 *
 * MediaPipe, Gemini and ElevenLabs are the single-colour marks from Simple Icons
 * (simple-icons 16.37.0, CC0), inlined so they take the page's `ink` colour and
 * flip with the theme. DeepSpace has no single-colour mark, so it uses the icon
 * from its own docs (public/logos/), one per theme. Every mark belongs to its
 * owner; they're shown here only to credit the tools. Static and self-hosted: the
 * landing page loads nothing from other sites.
 */

import type { ReactNode } from 'react'

function Mark({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-full" aria-hidden>
      <path d={d} />
    </svg>
  )
}

const MEDIAPIPE =
  'M2.182 0C1 0 .037.94.002 2.114L0 2.182v6.545a2.182 2.182 0 0 0 4.364 0V2.182A2.182 2.182 0 0 0 2.182 0Zm6.545 0c-1.182 0-2.145.94-2.18 2.114l-.002.068v13.09a2.182 2.182 0 0 0 4.364 0V2.183A2.182 2.182 0 0 0 8.727 0Zm6.546 0a2.182 2.182 0 0 0-2.182 2.182 2.182 2.182 0 0 0 2.182 2.182 2.182 2.182 0 0 0 2.182-2.182A2.182 2.182 0 0 0 15.273 0Zm6.545 0c-1.182 0-2.145.94-2.18 2.114l-.002.068v19.636a2.182 2.182 0 0 0 4.364 0V2.182A2.182 2.182 0 0 0 21.818 0Zm-6.545 6.545c-1.183 0-2.145.94-2.181 2.114l-.001.068v13.091a2.182 2.182 0 0 0 4.364 0V8.728a2.182 2.182 0 0 0-2.182-2.183zM2.182 13.091c-1.182 0-2.145.94-2.18 2.114L0 15.273v6.545a2.182 2.182 0 0 0 4.364 0v-6.545a2.182 2.182 0 0 0-2.182-2.182zm6.545 6.545a2.182 2.182 0 0 0-2.182 2.182A2.182 2.182 0 0 0 8.727 24a2.182 2.182 0 0 0 2.182-2.182 2.182 2.182 0 0 0-2.182-2.182Z'

const GEMINI =
  'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81'

const ELEVENLABS = 'M4.6035 0v24h4.9317V0zm9.8613 0v24h4.9317V0z'

function DeepSpaceMark() {
  return (
    <>
      <img src="/logos/deepspace-light.png" alt="" width={48} height={48} className="size-full dark:hidden" />
      <img src="/logos/deepspace-dark.png" alt="" width={48} height={48} className="hidden size-full dark:block" />
    </>
  )
}

export const STACK: { name: string; role: string; logo: ReactNode }[] = [
  { name: 'MediaPipe', role: 'Pose detection, in your browser', logo: <Mark d={MEDIAPIPE} /> },
  { name: 'Gemini', role: 'Your stretch plan', logo: <Mark d={GEMINI} /> },
  { name: 'ElevenLabs', role: 'The voice coach', logo: <Mark d={ELEVENLABS} /> },
  { name: 'DeepSpace', role: 'Hosting and accounts', logo: <DeepSpaceMark /> },
]
