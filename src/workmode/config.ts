/**
 * Work-mode timings. The slouch rule itself (sustain, cooldown, thresholds)
 * lives in src/vision/config.ts; these are the app's own timers.
 * `?demo=1` shrinks them to seconds.
 */

import { DEMO_MODE } from '../config'

function demo<T>(normal: T, demoValue: T): T {
  return DEMO_MODE ? demoValue : normal
}

export const WORK_MODE = {
  /** Stretch-break reminder (CLAUDE.md: every 45–60 min). */
  breakEveryMs: demo(50 * 60_000, 60_000),
  /** "Later" pushes the break back this long. */
  snoozeMs: demo(10 * 60_000, 20_000),
  /** No person in frame for this long → the widget says "Can't see you". */
  awayAfterMs: 3_000,
  /** How often the widget's countdown and status re-render. */
  uiRefreshMs: 500,
  /** The PiP window: WorkWidget's own size. */
  pip: { width: 320, height: 180 },
} as const
