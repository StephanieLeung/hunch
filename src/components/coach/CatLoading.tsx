import { cn } from '@/lib/utils'
import { Cat } from './Cat'

/**
 * Loading, in the coach's voice: the thinking cat. It fades in only after a short delay, so a
 * quick load shows a calm, empty page instead of a flash of cat.
 */
export function CatLoading({ label = 'Loading', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('grid min-h-[50vh] w-full place-items-center px-4', className)} role="status">
      <div className="flex flex-col items-center gap-3 opacity-0 motion-safe:animate-[appear_300ms_ease-out_400ms_forwards] motion-reduce:opacity-100">
        <Cat pose="neck_tilt" className="size-24 motion-safe:animate-[cat-think_2.4s_ease-in-out_infinite]" />
        <p className="font-display text-xl font-bold text-muted-foreground">{label}…</p>
      </div>
    </div>
  )
}
