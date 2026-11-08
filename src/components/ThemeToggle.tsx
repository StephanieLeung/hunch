/**
 * Light / Dark / System theme controls.
 *
 * ThemeMenu: a compact icon pill for the nav bars (app and landing).
 * ThemeSegmented: three labelled pills for the Settings page.
 *
 * Both read and write the shared preference in src/theme-preference.ts and
 * render "system" during prerender/hydration, so they're safe on the static
 * landing page.
 */

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { THEME_PREFERENCES, parsePreference, useThemePreference, type ThemePreference } from '@/theme-preference'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './ui'

const OPTIONS: Record<ThemePreference, { label: string; Icon: LucideIcon }> = {
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
  system: { label: 'System', Icon: Monitor },
}

export function ThemeMenu({ className }: { className?: string }) {
  const [pref, setPref] = useThemePreference()
  const { label, Icon } = OPTIONS[pref]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Theme: ${label}`}
            className={cn(
              'inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card/60 text-muted-foreground outline-none transition-colors hover:bg-card hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ink/45 data-[popup-open]:bg-card data-[popup-open]:text-foreground',
              className,
            )}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={pref} onValueChange={(v) => setPref(parsePreference(String(v)))}>
          {THEME_PREFERENCES.map((p) => {
            const { label: itemLabel, Icon: ItemIcon } = OPTIONS[p]
            return (
              <DropdownMenuRadioItem key={p} value={p} closeOnClick>
                <ItemIcon aria-hidden />
                {itemLabel}
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Radio group (native inputs: arrow keys and screen readers for free), styled as pills. */
export function ThemeSegmented({ className }: { className?: string }) {
  const [pref, setPref] = useThemePreference()
  return (
    <fieldset className={cn('flex w-fit rounded-full border-2 border-border bg-muted p-1', className)}>
      <legend className="sr-only">Theme</legend>
      {THEME_PREFERENCES.map((p) => {
        const { label, Icon } = OPTIONS[p]
        const checked = pref === p
        return (
          <label
            key={p}
            className={cn(
              // relative: keeps the sr-only input inside the label, so focusing it never scrolls the page
              'relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold transition-colors duration-150',
              'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ink/45',
              checked ? 'border-navy bg-butter text-navy' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <input
              type="radio"
              name="theme-preference"
              value={p}
              className="sr-only"
              checked={checked}
              onChange={() => setPref(p)}
            />
            <Icon className="size-4" aria-hidden />
            {label}
          </label>
        )
      })}
    </fieldset>
  )
}
