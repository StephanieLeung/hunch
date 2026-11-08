import { DISCOMFORT_AREA_LABELS } from '@/server/stretch-library'
import { Cat } from './Cat'
import type { DiscomfortArea } from './types'

function areaPhrase(areas: DiscomfortArea[]): string {
  const names = areas.map((a) => DISCOMFORT_AREA_LABELS[a])
  if (names.length === 0) return 'your posture'
  if (names.length === 1) return `your ${names[0]}`
  return `your ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Shown while /api/coach/plan runs. The screen that triggers it keeps its
 * button disabled (Button `loading`) until the plan or the fallback arrives.
 */
export function BuildingPlan({
  areas = [],
  title = 'Building your plan',
  detail,
}: {
  areas?: DiscomfortArea[]
  title?: string
  /** Replaces the default line under the title. */
  detail?: string
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border-2 border-border bg-card px-6 py-10 text-center" role="status">
      <Cat pose="neck_tilt" className="size-32 motion-safe:animate-[cat-think_2.4s_ease-in-out_infinite]" />
      <p className="font-display text-3xl leading-tight font-bold text-foreground">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {detail ?? `Picking stretches for ${areaPhrase(areas)} from your scan. This takes a few seconds.`}
      </p>
      <span className="flex gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-2.5 rounded-full bg-ink motion-safe:animate-[dot-bob_1.2s_ease-in-out_infinite]"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </span>
    </div>
  )
}
