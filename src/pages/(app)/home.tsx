/**
 * Home hub: the user's next step in the loop (scan → plan → work mode →
 * stretch) and a preview of their plan, read from their plan collection.
 *
 * No plan yet → start the posture scan. With a plan → work mode next, with
 * the option to redo the scan. /ui shows every stage with mock data.
 */

import { Link } from 'react-router-dom'
import { useAuthProfileReady } from 'deepspace'
import { buttonVariants } from '@/components/ui'
import { HomeHub } from '@/components/coach'
import { SignInPrompt } from '@/components/SignInPrompt'
import { usePlan } from '@/lib/coach-data'

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useAuthProfileReady({ requireUser: true })

  if (!isLoaded) return null
  if (!isSignedIn) return <SignInPrompt />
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
