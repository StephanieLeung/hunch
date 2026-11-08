import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui'
import { Cat } from '@/components/coach'

/** Shown by pages that need the posture scan's baseline or plan before they can run. */
export function ScanFirst({ reason }: { reason: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
      <Cat pose="tall" className="size-28" />
      <h1 className="text-4xl leading-none font-bold text-foreground">Scan first</h1>
      <p className="text-base text-muted-foreground">{reason} The scan takes about a minute.</p>
      <Link to="/scan" className={buttonVariants({ size: 'lg' })}>
        Start your posture scan
      </Link>
    </div>
  )
}
