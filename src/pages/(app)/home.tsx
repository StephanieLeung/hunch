/**
 * Home hub: the user's next step in the loop (scan → plan → work mode →
 * stretch) and a preview of their plan, read from their plan collection.
 *
 * No plan yet → start the posture scan. With a plan → work mode next, with
 * the option to redo the scan. /ui shows every stage with mock data.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthOverlay, useAuthProfileReady } from 'deepspace'
import { buttonVariants } from '@/components/ui'
import { Cat, HomeHub } from '@/components/coach'
import { usePlan } from '@/lib/coach-data'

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

  return <SignedInHome firstName={user?.name?.split(' ')[0]} />
}

/** Its own component so the data hooks only run for signed-in users (signed-out can't read the collections). */
function SignedInHome({ firstName }: { firstName?: string }) {
  const { status, record } = usePlan()

  // Wait for the plan before picking a stage, so a returning user never flashes "start your scan".
  if (status === 'loading') return null

  const plan = record?.data ?? null

  if (!plan) {
    return (
      <HomeHub
        stage="scan"
        plan={null}
        name={firstName}
        action={
          <Link to="/scan" className={buttonVariants({ size: 'lg' })}>
            Start your posture scan
          </Link>
        }
      />
    )
  }

  return (
    <HomeHub
      stage="work"
      plan={plan}
      name={firstName}
      action={
        <Link to="/work" className={buttonVariants({ size: 'lg' })}>
          Start work mode
        </Link>
      }
      planActions={
        <>
          <Link to="/session" className={buttonVariants({ variant: 'outline' })}>
            Stretch now
          </Link>
          <Link to="/scan" className={buttonVariants({ variant: 'link' })}>
            Redo your scan
          </Link>
        </>
      }
    />
  )
}
