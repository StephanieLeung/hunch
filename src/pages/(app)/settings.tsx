/**
 * Settings, at /settings. Open to everyone: appearance and demo mode for all,
 * and the account section offers sign-in to guests (their plan lives in this
 * browser until they do).
 */

import { useState } from 'react'
import { AuthOverlay, signOut, useAuthProfileReady } from 'deepspace'
import { Button, Switch } from '@/components/ui'
import { ThemeSegmented } from '@/components/ThemeToggle'
import { DEMO_MODE, DEMO_MODE_SOURCE, setStoredDemoMode } from '@/config'
import { APP_NAME } from '@/constants'
import { Cat } from '@/components/coach'

const SECTION = 'flex flex-col gap-4 rounded-3xl border-2 border-border bg-card px-6 py-5'
const HEADING = 'text-2xl leading-tight font-bold'

export default function SettingsPage() {
  const { isSignedIn, user } = useAuthProfileReady({ requireUser: true })
  const [showAuth, setShowAuth] = useState(false)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 text-foreground sm:px-6 sm:py-10">
      <header className="flex items-center gap-4">
        <Cat pose="rest" className="size-20 shrink-0" />
        <h1 className="text-4xl leading-none font-bold sm:text-5xl">Settings</h1>
      </header>

      <section aria-labelledby="appearance-title" className={SECTION}>
        <div className="flex flex-col gap-1">
          <h2 id="appearance-title" className={HEADING}>
            Appearance
          </h2>
          <p className="text-muted-foreground">Light, dark, or follow your computer&apos;s setting.</p>
        </div>
        <ThemeSegmented />
      </section>

      <section aria-labelledby="demo-title" className={SECTION}>
        <div className="flex items-start gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="demo-title" className={HEADING}>
              Demo mode
            </h2>
            <p className="text-muted-foreground">
              Shrinks every timer to seconds, so the whole loop fits in a two-minute demo: slouch nudges, the stretch
              break, the plan update and the stretch holds. Turning it on or off reloads the page.
            </p>
            {DEMO_MODE_SOURCE === 'url' && (
              <p className="text-muted-foreground">
                Set by <code className="font-mono text-sm">?demo</code> in the address for this visit. Remove it to use
                this switch.
              </p>
            )}
          </div>
          <Switch
            aria-labelledby="demo-title"
            checked={DEMO_MODE}
            disabled={DEMO_MODE_SOURCE === 'url'}
            onCheckedChange={(on) => setStoredDemoMode(on)}
            className="mt-1.5"
          />
        </div>
      </section>

      <section aria-labelledby="account-title" className={SECTION}>
        <div className="flex flex-col gap-1">
          <h2 id="account-title" className={HEADING}>
            Your account
          </h2>
          {!isSignedIn && (
            <p className="max-w-prose text-muted-foreground">
              You&apos;re using {APP_NAME} without an account, so your scan and plan are saved in this browser only.
              Sign in to keep them on any device. What you&apos;ve done so far comes with you.
            </p>
          )}
        </div>

        {isSignedIn ? (
          <>
            <dl className="flex flex-col gap-3">
              <div>
                <dt className="text-sm text-muted-foreground">Name</dt>
                <dd className="font-semibold text-foreground">{user?.name ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Email</dt>
                <dd className="font-semibold text-foreground">{user?.email ?? '—'}</dd>
              </div>
            </dl>
            <div>
              <Button variant="outline" onClick={() => signOut()}>
                Sign out
              </Button>
            </div>
          </>
        ) : (
          <div>
            <Button onClick={() => setShowAuth(true)}>Sign in</Button>
          </div>
        )}
      </section>
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </div>
  )
}
