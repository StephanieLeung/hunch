/**
 * Home hub: the user's next step in the loop (scan → plan → work mode →
 * stretch) and a preview of their plan.
 *
 * No sign-in needed: a guest's plan lives in this browser, a signed-in user's
 * in their account (lib/coach-data.tsx). No plan yet → start the posture scan.
 * With a plan → work mode next, with the option to redo the scan. /ui shows
 * every stage with mock data.
 */

import { Link } from 'react-router-dom'
import { useAuthProfileReady } from 'deepspace'
import { buttonVariants } from '@/components/ui'
import { CatLoading, HomeHub } from '@/components/coach'
import { GuestSaveNote } from '@/components/GuestSaveNote'
import { usePlan } from '@/lib/coach-data'

export default function HomePage() {
  const { isSignedIn, user } = useAuthProfileReady({ requireUser: true })
  const { status, data: plan } = usePlan()
  const firstName = isSignedIn ? user?.name?.split(' ')[0] : undefined

  // Wait for the plan before picking a stage, so a returning user never flashes "start your scan".
  if (status === 'loading') return <CatLoading />

  if (!plan) {
    return (
      <HomeHub
        stage="scan"
        plan={null}
        name={firstName}
        action={
          <div className="flex flex-col items-start gap-3">
            <Link to="/scan" className={buttonVariants({ size: 'lg' })}>
              Start your posture scan
            </Link>
            <GuestSaveNote variant="start" className="text-ink" />
          </div>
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
        <div className="flex flex-col items-start gap-3">
          <Link to="/work" className={buttonVariants({ size: 'lg' })}>
            Start work mode
          </Link>
          <GuestSaveNote variant="saved" className="text-ink" />
        </div>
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
