/**
 * The signed-out screen for pages that need an account: those under
 * (protected)/ (only the scaffold's /api-status now; the Hunch pages work
 * without sign-in). The sign-in overlay opens on demand and can be dismissed.
 */

import { useState } from 'react'
import { AuthOverlay } from 'deepspace'
import { Cat } from '@/components/coach'
import { Button } from '@/components/ui'

export function SignInPrompt() {
  const [showAuth, setShowAuth] = useState(false)
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-16">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <Cat pose="tall" className="size-32" />
        <h1 className="text-4xl leading-none font-bold text-foreground">Sign in to start</h1>
        <p className="text-base text-muted-foreground">
          Your plan and progress are saved to your account. Your video never is: it stays on this laptop.
        </p>
        <Button size="lg" onClick={() => setShowAuth(true)}>
          Sign in
        </Button>
      </div>
      {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
    </div>
  )
}
