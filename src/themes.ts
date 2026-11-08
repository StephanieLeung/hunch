/**
 * Theme catalog.
 *
 * The app ships two themes: `sky` (light: the nwHacks pastels with navy ink),
 * defined as the @theme defaults in styles.css and mirrored in themes.css,
 * and `night` (dark), defined in themes.css. Which one is active comes from
 * the user's Light / Dark / System preference (src/theme-preference.ts).
 * To add a theme:
 *   1. Add a `[data-theme="my-id"] { ... }` block in src/themes.css with
 *      the token overrides (include `color-scheme`).
 *   2. Add an entry here for type safety, autocomplete, and UI display.
 *   3. Add the theme's background to the first-paint <style> block in
 *      index.html so the pre-CSS frame matches (no flash).
 *   4. Wire it into src/theme-preference.ts and the inline theme script in
 *      index.html.
 *
 * Color values live in styles.css / themes.css — this file is metadata only.
 */

export const THEMES = [
  {
    id: 'sky',
    label: 'Sky',
    description: 'Light. nwHacks pastels: sky ground, navy ink, pink for the primary action.',
  },
  {
    id: 'night',
    label: 'Night',
    description: 'Dark. Deep navy ground and chalk ink; the pastel stickers keep their colour.',
  },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

/** Read the currently active theme id from <html data-theme>. */
export function getActiveTheme(): ThemeId {
  if (typeof document === 'undefined') return 'sky'
  const id = document.documentElement.getAttribute('data-theme')
  return id === 'night' ? 'night' : 'sky'
}

/** Look up a theme entry by id, or fall back to the first theme. */
export function getTheme(id: string) {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}
