import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DISCOMFORT_LABELS } from './stretches'
import { DISCOMFORT_AREAS, type DiscomfortArea } from './types'

const HINTS: Record<DiscomfortArea, string> = {
  neck: 'Stiff or achy by the afternoon',
  shoulders: 'Tight, or creeping up',
  upper_back: 'Between the shoulder blades',
  wrists: 'Sore from typing',
}

export interface DiscomfortPickerProps {
  value: DiscomfortArea[]
  onChange: (next: DiscomfortArea[]) => void
  disabled?: boolean
}

/** Checkbox group: native inputs (keyboard and screen reader for free), styled as tiles. */
export function DiscomfortPicker({ value, onChange, disabled }: DiscomfortPickerProps) {
  const toggle = (area: DiscomfortArea, on: boolean) =>
    onChange(on ? [...value.filter((a) => a !== area), area] : value.filter((a) => a !== area))

  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4 disabled:opacity-60">
      <legend className="sr-only">Where do you feel discomfort?</legend>
      <p className="text-sm text-muted-foreground">Pick any that apply, or none.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {DISCOMFORT_AREAS.map((area) => {
          const checked = value.includes(area)
          return (
            <label
              key={area}
              className={cn(
                'group flex cursor-pointer items-center gap-4 rounded-3xl border-2 bg-card px-5 py-4 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99]',
                'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ink has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background',
                checked ? 'border-navy bg-butter' : 'border-border hover:border-input',
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={checked}
                onChange={(e) => toggle(area, e.target.checked)}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn('font-display text-xl leading-tight font-bold', checked ? 'text-navy' : 'text-foreground')}>{DISCOMFORT_LABELS[area]}</span>
                <span className={cn('text-sm', checked ? 'text-navy/75' : 'text-muted-foreground')}>{HINTS[area]}</span>
              </span>
              <span
                aria-hidden
                key={checked ? 'on' : 'off'}
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors duration-150',
                  checked ? 'animate-pop border-navy bg-navy text-butter' : 'border-input bg-card text-transparent',
                )}
              >
                <Check className="size-4" strokeWidth={3} />
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
