/**
 * Theme catalog.
 *
 * The app ships one theme, `sky` (the nwHacks pastels with navy ink),
 * defined as the @theme defaults in styles.css and mirrored in themes.css.
 * To add a theme:
 *   1. Add a `[data-theme="my-id"] { ... }` block in src/themes.css with
 *      the token overrides (include `color-scheme: light;` for light themes).
 *   2. Add an entry here for type safety, autocomplete, and UI display.
 *   3. Add the theme's background to the first-paint <style> block in
 *      index.html so the pre-CSS frame matches (no flash).
 *   4. Switch via `data-theme` on <html> in index.html.
 *
 * Color values live in styles.css / themes.css — this file is metadata only.
 */

export const THEMES = [
  {
    id: 'sky',
    label: 'Sky',
    description: 'nwHacks pastels: sky ground, navy ink, pink for the primary action.',
  },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

/** Read the currently active theme id from <html data-theme>. */
export function getActiveTheme(): ThemeId {
  if (typeof document === 'undefined') return 'sky'
  const id = document.documentElement.getAttribute('data-theme') as ThemeId | null
  return id ?? 'sky'
}

/** Look up a theme entry by id, or fall back to the first theme. */
export function getTheme(id: string) {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}
