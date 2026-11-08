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

export default function SettingsPage() {
  const { isSignedIn, user } = useAuthProfileReady({ requireUser: true })
  const [showAuth, setShowAuth] = useState(false)

  return (
    // No background on page wrappers — pages render into whatever the app's
    // (app)/_layout provides (a plain background, or a raised panel), so they
    // stay transparent and inherit it.
    <div className="min-h-full text-foreground">
      <div className="mx-auto max-w-2xl px-6 py-20">
        <h1 className="mb-12 text-4xl font-bold tracking-tight">Settings</h1>

        <section aria-labelledby="appearance-title" className="mb-6 rounded-lg border border-border bg-card p-6">
          <h2 id="appearance-title" className="text-lg font-semibold">Appearance</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">
            Light, dark, or follow your computer&apos;s setting.
          </p>
          <ThemeSegmented />
        </section>

        <section aria-labelledby="demo-title" className="mb-6 rounded-lg border border-border bg-card p-6">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h2 id="demo-title" className="text-lg font-semibold">
                Demo mode
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Shrinks every timer to seconds, so the whole loop fits in a two-minute demo: slouch nudges, the stretch
                break, the plan update and the stretch holds. Turning it on or off reloads the page.
              </p>
              {DEMO_MODE_SOURCE === 'url' && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Set by <code className="font-mono">?demo</code> in the address for this visit. Remove it to use this
                  switch.
                </p>
              )}
            </div>
            <Switch
              aria-labelledby="demo-title"
              checked={DEMO_MODE}
              disabled={DEMO_MODE_SOURCE === 'url'}
              onCheckedChange={(on) => setStoredDemoMode(on)}
              className="mt-1"
            />
          </div>
        </section>

        <section aria-labelledby="account-title" className="rounded-lg border border-border bg-card p-6">
          <h2 id="account-title" className="mb-4 text-lg font-semibold">
            Your account
          </h2>

          {isSignedIn ? (
            <>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Name</dt>
                  <dd className="text-foreground">{user?.name ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="text-foreground">{user?.email ?? '—'}</dd>
                </div>
              </dl>

              <Button variant="secondary" className="mt-6" onClick={() => signOut()}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                You&apos;re using {APP_NAME} without an account, so your scan and plan are saved in this browser only.
                Sign in to keep them on any device. What you&apos;ve done so far comes with you.
              </p>
              <Button className="mt-6" onClick={() => setShowAuth(true)}>
                Sign in
              </Button>
            </>
          )}
        </section>
      </div>
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </div>
  )
}
