/**
 * Light / Dark / System theme preference.
 *
 * The preference lives in localStorage (missing = "system") and resolves to a
 * theme id from src/themes.ts, which is written to <html data-theme>. The
 * inline script at the top of index.html does the same resolution before
 * first paint, so a reload never flashes the wrong theme. Keep these in sync
 * with that script: THEME_STORAGE_KEY, the preference values, and the
 * 'sky' / 'night' ids.
 *
 * Plain browser APIs only (no DeepSpace imports) and no window access at
 * import time, so the prerendered landing and the work widget can use it.
 */

import { useSyncExternalStore } from 'react'
import type { ThemeId } from './themes'
import { currentPipWindow } from './workmode/pip'

export type ThemePreference = 'light' | 'dark' | 'system'

export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system']

export const THEME_STORAGE_KEY = 'posture-coach:theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Anything that isn't a known preference (missing, garbage) means "system". */
export function parsePreference(raw: string | null | undefined): ThemePreference {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system'
}

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ThemeId {
  if (pref === 'light') return 'sky'
  if (pref === 'dark') return 'night'
  return systemDark ? 'night' : 'sky'
}

function readStored(): ThemePreference {
  try {
    return parsePreference(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    // Storage blocked (private mode, sandboxed frame): follow the system.
    return 'system'
  }
}

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

/** Write the resolved theme to this document and to the open PiP widget, if any. */
function applyTheme(pref: ThemePreference): void {
  const theme = resolveTheme(pref, systemPrefersDark())
  document.documentElement.setAttribute('data-theme', theme)
  currentPipWindow()?.document.documentElement.setAttribute('data-theme', theme)
}

const listeners = new Set<() => void>()
let current: ThemePreference | null = null

export function getThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system'
  current ??= readStored()
  return current
}

export function setThemePreference(pref: ThemePreference): void {
  current = pref
  try {
    if (pref === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY)
    else window.localStorage.setItem(THEME_STORAGE_KEY, pref)
  } catch {
    // Not persisted, but still applied for this page load.
  }
  applyTheme(pref)
  for (const listener of listeners) listener()
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Keeps the page in step with things outside the toggle: the OS switching
 * between light and dark (only matters in "system" mode) and another tab
 * changing the preference. Call once from the client entry.
 */
export function installThemeSync(): () => void {
  applyTheme(getThemePreference())

  const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null
  const onSystemChange = () => {
    if (getThemePreference() === 'system') applyTheme('system')
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY && e.key !== null) return
    current = readStored()
    applyTheme(current)
    for (const listener of listeners) listener()
  }

  media?.addEventListener('change', onSystemChange)
  window.addEventListener('storage', onStorage)
  return () => {
    media?.removeEventListener('change', onSystemChange)
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * The current preference and its setter. Renders "system" on the server and
 * during hydration, so prerendered pages match, then updates on the client.
 */
export function useThemePreference(): [ThemePreference, (pref: ThemePreference) => void] {
  const pref = useSyncExternalStore(subscribeTheme, getThemePreference, () => 'system' as const)
  return [pref, setThemePreference]
}
