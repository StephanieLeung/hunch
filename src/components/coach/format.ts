/** 75_000 → "1:15". Rounds up so a countdown never shows 0:00 early. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** 3_200 → "4" (seconds left, rounded up). */
export function formatSeconds(ms: number): string {
  return String(Math.max(0, Math.ceil(ms / 1000)))
}

/** 0.873 → "87%". */
export function formatPercent(fraction: number): string {
  return `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`
}

/** 2_700_000 → "45 min"; under a minute → "less than a minute". */
export function formatMinutes(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return 'less than a minute'
  return `${min} min`
}
