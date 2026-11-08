/**
 * Work mode, end to end: camera + slouch detection against the user's
 * baseline, voice nudges, the stretch-break timer, pause/resume and the
 * numbers for the session summary. The page adds the PiP window, the
 * notification and navigation. No DeepSpace imports.
 *
 * Everything runs off the engine's frames, which keep coming from the PiP
 * window while the app tab is hidden (timers in a hidden tab are throttled).
 *
 * Pausing turns the camera off, so the widget's "Not watching right now" is true.
 *
 * It also keeps one drift summary per work session (every readable frame vs the
 * baseline, across pause/resume): how the user really sits, for the plan.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PostureStatus } from '../components/coach/types'
import { VISION } from '../vision/config'
import {
  createDriftAccumulator,
  useVisionEvents,
  useVisionFrames,
  useVisionSnapshot,
  type Baseline,
  type DriftAccumulator,
  type DriftSummary,
  type UseVisionEngine,
  type WorkModeHandle,
} from '../vision/engine'
import type { VoicePlayer } from '../voice/player'
import { createBreakTimer, type BreakTimer } from './break-timer'
import { WORK_MODE } from './config'

export type WorkPhase = 'idle' | 'starting' | 'running' | 'paused' | 'stopped'

/** For the session summary: the same shape as SummaryRequest.workMode. */
export interface WorkStats {
  minutes: number
  nudges: number
}

/** Router state /work hands to /session when a stretch break starts. */
export interface SessionHandoff {
  workMode?: WorkStats
  /**
   * The plan rebuild was still running when the break started. It keeps going (and saves) after
   * /work unmounts, so /session's start screen waits for the new plan instead of the break waiting.
   */
  planRebuilding?: boolean
}

export interface UseWorkModeOptions {
  vision: UseVisionEngine
  /** The user's calibrated upright baseline (profile). Work mode can't start without it. */
  baseline: Baseline | null
  voice: VoicePlayer
  /** Called once each time the break comes due (after the voice line is queued). */
  onBreakDue?: () => void
}

export interface UseWorkMode {
  phase: WorkPhase
  /** What the widget shows. */
  status: PostureStatus
  nextBreakMs: number
  breakDue: boolean
  /** Nudges played so far. */
  nudges: number
  /** Time at the desk with posture readable (not paused or away). */
  trackedMs: number
  /** Camera on + watching. Resolves false if the camera didn't start (see vision.error). */
  start(): Promise<boolean>
  pause(): void
  resume(): Promise<boolean>
  stop(): void
  /** "Later": push the break back by WORK_MODE.snoozeMs. */
  snooze(): void
  stats(): WorkStats
  /** How the user has sat this work session vs their baseline; null before the first start. */
  drift(): DriftSummary | null
}

interface Readout {
  slouching: boolean
  away: boolean
  nextBreakMs: number
  nudges: number
  trackedMs: number
}

const INITIAL: Readout = { slouching: false, away: false, nextBreakMs: WORK_MODE.breakEveryMs, nudges: 0, trackedMs: 0 }

/** By value: the profile record (and so its baseline object) is replaced on every save or reconnect. */
function sameBaseline(a: Baseline, b: Baseline): boolean {
  const keys = Object.keys(b) as (keyof Baseline)[]
  return keys.length === Object.keys(a).length && keys.every((k) => a[k] === b[k])
}

export function useWorkMode({ vision, baseline, voice, onBreakDue }: UseWorkModeOptions): UseWorkMode {
  const { engine, start: cameraOn, stop: cameraOff } = vision
  const [phase, setPhaseState] = useState<WorkPhase>('idle')
  const [breakDue, setBreakDue] = useState(false)
  /** What to show while not running (paused, stopped): frozen at that moment. */
  const [frozen, setFrozen] = useState<Readout>(INITIAL)

  // Read from frame callbacks, which must never see stale state.
  const phaseRef = useRef<WorkPhase>('idle')
  const taskRef = useRef<WorkModeHandle | null>(null)
  const timerRef = useRef<BreakTimer | null>(null)
  /** Nudges and tracked time from earlier runs (before a pause). */
  const bankedRef = useRef({ nudges: 0, trackedMs: 0 })
  /** This work session's drift; every run (start, each resume) adds to it. */
  const driftRef = useRef<DriftAccumulator | null>(null)
  /** Frame timestamp when a person was last readable. */
  const lastSeenRef = useRef(0)
  /** A slouch_start with no slouch_end since: the next nudge says "still". */
  const stillSlouchedRef = useRef(false)
  const breakFiredRef = useRef(false)
  /** Bumped by every start, resume and stop: a camera start that answers after a newer one (or a stop) does nothing. */
  const runRef = useRef(0)
  const onBreakDueRef = useRef(onBreakDue)
  useEffect(() => {
    onBreakDueRef.current = onBreakDue
  })

  const setPhase = useCallback((next: WorkPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  const totals = useCallback(() => {
    const s = taskRef.current?.state
    return {
      nudges: bankedRef.current.nudges + (s?.nudges ?? 0),
      trackedMs: bankedRef.current.trackedMs + (s?.trackedMs ?? 0),
    }
  }, [])

  const read = useCallback(
    (frameMs: number | null): Readout => {
      const s = taskRef.current?.state
      return {
        // A sustained slouch inside the nudge cooldown is still a slouch: shown, just not spoken.
        slouching: !!s && (s.slouching || s.badForMs >= VISION.slouch.sustainMs),
        away: frameMs !== null && frameMs - lastSeenRef.current > WORK_MODE.awayAfterMs,
        nextBreakMs: timerRef.current?.remainingMs(Date.now()) ?? WORK_MODE.breakEveryMs,
        ...totals(),
      }
    },
    [totals],
  )

  /** Ends the running task, folding its numbers into the bank. */
  const bank = useCallback(() => {
    const task = taskRef.current
    if (!task) return
    bankedRef.current = {
      nudges: bankedRef.current.nudges + task.state.nudges,
      trackedMs: bankedRef.current.trackedMs + task.state.trackedMs,
    }
    taskRef.current = null
    task.stop()
  }, [])

  const watch = useCallback(async (run: number): Promise<boolean> => {
    if (!baseline) return false
    await cameraOn() // never throws; the error is on vision.error
    if (run !== runRef.current || engine.status !== 'running') return false
    stillSlouchedRef.current = false
    lastSeenRef.current = performance.now()
    if (!driftRef.current || !sameBaseline(driftRef.current.baseline, baseline)) {
      driftRef.current = createDriftAccumulator(baseline)
    }
    taskRef.current = engine.startWorkMode(baseline, { drift: driftRef.current })
    return true
  }, [baseline, cameraOn, engine])

  // Every frame, ~10×/s, from the PiP window: who's in frame, and is the break due.
  useVisionFrames(engine, (f) => {
    if (f.metrics) lastSeenRef.current = f.timestampMs
    if (phaseRef.current !== 'running' || breakFiredRef.current) return
    if (timerRef.current?.due(Date.now())) {
      breakFiredRef.current = true
      setBreakDue(true)
      void voice.play('break.reminder')
      onBreakDueRef.current?.()
    }
  })

  useVisionEvents(engine, (e) => {
    if (phaseRef.current !== 'running') return
    if (e.type === 'slouch_start') {
      void voice.play(stillSlouchedRef.current ? 'nudge.slouch_again' : 'nudge.slouch', { ifIdle: true })
      stillSlouchedRef.current = true
    } else if (e.type === 'slouch_end') {
      stillSlouchedRef.current = false
    }
  })

  const live = useVisionSnapshot(engine, (f) => read(f.timestampMs), WORK_MODE.uiRefreshMs)

  const start = useCallback(async () => {
    if (phaseRef.current === 'running' || phaseRef.current === 'starting') return true
    const run = ++runRef.current
    setPhase('starting')
    bankedRef.current = { nudges: 0, trackedMs: 0 }
    driftRef.current = null
    breakFiredRef.current = false
    setBreakDue(false)
    if (!(await watch(run))) {
      // Unless stop() or a newer start took over meanwhile: the phase is theirs now.
      if (run === runRef.current) setPhase('idle')
      return false
    }
    timerRef.current = createBreakTimer(WORK_MODE.breakEveryMs, Date.now())
    setFrozen(INITIAL)
    setPhase('running')
    return true
  }, [setPhase, watch])

  const pause = useCallback(() => {
    if (phaseRef.current !== 'running') return
    timerRef.current?.pause(Date.now())
    setFrozen(read(null))
    bank()
    cameraOff()
    voice.stop()
    setPhase('paused')
  }, [bank, cameraOff, read, setPhase, voice])

  const resume = useCallback(async () => {
    if (phaseRef.current !== 'paused') return false
    const run = ++runRef.current
    setPhase('starting')
    if (!(await watch(run))) {
      if (run === runRef.current) setPhase('paused')
      return false
    }
    timerRef.current?.resume(Date.now())
    setPhase('running')
    return true
  }, [setPhase, watch])

  const stop = useCallback(() => {
    if (phaseRef.current === 'idle' || phaseRef.current === 'stopped') return
    runRef.current++
    setFrozen(read(null))
    bank()
    cameraOff()
    voice.stop()
    setBreakDue(false)
    setPhase('stopped')
  }, [bank, cameraOff, read, setPhase, voice])

  const snooze = useCallback(() => {
    timerRef.current?.snooze(Date.now(), WORK_MODE.snoozeMs)
    breakFiredRef.current = false
    setBreakDue(false)
  }, [])

  const stats = useCallback((): WorkStats => {
    const t = totals()
    return { minutes: t.trackedMs / 60_000, nudges: t.nudges }
  }, [totals])

  const drift = useCallback(() => driftRef.current?.summary() ?? null, [])

  const shown = phase === 'running' && live ? live : frozen
  // While the camera is off or still starting, nothing is being watched.
  const status: PostureStatus =
    phase === 'paused' || phase === 'starting'
      ? 'paused'
      : shown.away
        ? 'away'
        : shown.slouching
          ? 'slouching'
          : 'good'

  return {
    phase,
    status,
    nextBreakMs: breakDue ? 0 : shown.nextBreakMs,
    breakDue,
    nudges: shown.nudges,
    trackedMs: shown.trackedMs,
    start,
    pause,
    resume,
    stop,
    snooze,
    stats,
    drift,
  }
}
