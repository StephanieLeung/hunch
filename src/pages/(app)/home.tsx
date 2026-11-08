/**
 * Home hub: the user's next step in the loop (scan → plan → work mode →
 * stretch) and a preview of their plan.
 *
 * Until the profile/plan collections exist (src/schemas/), every user sees the
 * new-user state. /ui shows the other stages with mock data.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthOverlay, useAuthProfileReady } from 'deepspace'
import { buttonVariants } from '@/components/ui'
import { Cat, HomeHub } from '@/components/coach'

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useAuthProfileReady({ requireUser: true })
  const [showAuth, setShowAuth] = useState(false)

  if (!isLoaded) return null

  if (!isSignedIn) {
    return (
      <div className="flex min-h-full items-center justify-center px-4 py-16">
        <div className="flex max-w-md flex-col items-center gap-4 text-center">
          <Cat pose="tall" className="size-32" />
          <h1 className="text-4xl leading-none font-bold text-foreground">Sign in to start</h1>
          <p className="text-base text-muted-foreground">
            Your plan and progress are saved to your account. Your video never is: it stays on this laptop.
          </p>
          <button type="button" className={buttonVariants({ size: 'lg' })} onClick={() => setShowAuth(true)}>
            Sign in
          </button>
        </div>
        {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
      </div>
    )
  }

  const firstName = user?.name?.split(' ')[0]

  return (
    <HomeHub
      stage="scan"
      plan={null}
      name={firstName}
      action={
        // TODO(onboarding): /scan is the next route to build.
        <Link to="/scan" className={buttonVariants({ size: 'lg' })}>
          Start your posture scan
        </Link>
      }
    />
  )
}
