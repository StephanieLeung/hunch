/**
 * One line for signed-out guests: where their data lives, and a sign-in link
 * (the dismissible sign-in overlay). Renders nothing when signed in.
 *
 * - `saved`: they have a plan in this browser only.
 * - `savedUntailored`: the same, but the plan is the built-in one because the
 *   server only runs Gemini for signed-in users (GEMINI_REQUIRE_SIGN_IN).
 * - `start`: nothing saved yet; for someone with an account who's signed out.
 */

import { useState } from 'react'
import { AuthOverlay, useAuthStatus } from 'deepspace'
import { cn } from '@/lib/utils'

const COPY = {
  saved: { before: 'Saved in this browser only.', after: 'to keep it on any device.' },
  savedUntailored: { before: 'Saved in this browser only.', after: 'to tailor this plan to you and keep it on any device.' },
  start: { before: 'No account needed. Have one?', after: 'to pick up your plan.' },
} as const

export function GuestSaveNote({ variant, className }: { variant: keyof typeof COPY; className?: string }) {
  const { isSignedIn } = useAuthStatus()
  const [showAuth, setShowAuth] = useState(false)
  if (isSignedIn) return null
  const copy = COPY[variant]
  return (
    <>
      <p className={cn('text-sm text-muted-foreground', className)}>
        {copy.before}{' '}
        <button
          type="button"
          onClick={() => setShowAuth(true)}
          // Inherits the line's color: it sits on the app background and on the sky panel on /home.
          className="rounded-sm font-semibold underline decoration-2 underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ink"
        >
          Sign in
        </button>{' '}
        {copy.after}
      </p>
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </>
  )
}
