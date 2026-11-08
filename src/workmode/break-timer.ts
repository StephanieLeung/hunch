/**
 * The stretch-break countdown. Pure: every method takes `now` (ms), so it
 * runs off whatever clock the caller has and is unit-testable.
 */

export interface BreakTimer {
  /** Time left until the break; 0 once it's due. */
  remainingMs(now: number): number
  due(now: number): boolean
  readonly paused: boolean
  /** Freezes the countdown (work mode paused). */
  pause(now: number): void
  resume(now: number): void
  /** Push the break back: it's due `ms` from now. */
  snooze(now: number, ms: number): void
  /** A fresh full interval from now (after a break). */
  reset(now: number): void
}

export function createBreakTimer(intervalMs: number, now: number): BreakTimer {
  let dueAt = now + intervalMs
  /** While paused, the time that was left when it paused. */
  let frozenMs: number | null = null

  const remainingMs = (t: number) => Math.max(0, frozenMs ?? dueAt - t)

  return {
    remainingMs,
    due: (t) => remainingMs(t) === 0,
    get paused() {
      return frozenMs !== null
    },
    pause(t) {
      if (frozenMs === null) frozenMs = remainingMs(t)
    },
    resume(t) {
      if (frozenMs === null) return
      dueAt = t + frozenMs
      frozenMs = null
    },
    snooze(t, ms) {
      dueAt = t + ms
      if (frozenMs !== null) frozenMs = ms
    },
    reset(t) {
      dueAt = t + intervalMs
      if (frozenMs !== null) frozenMs = intervalMs
    },
  }
}
