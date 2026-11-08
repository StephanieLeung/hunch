/**
 * The vision engine: one object that owns the camera, pose detection and posture
 * metrics, and runs tasks (calibration, work mode, stretches) on every frame.
 * Pages never touch MediaPipe, refs or loops directly.
 *
 *   const engine = createVisionEngine()
 *   await engine.start()                         // camera + model (call from a click)
 *   host.appendChild(engine.view)                // or <VisionView engine={engine} />
 *   engine.onEvent((e) => voice.handle(e))       // every VisionEvent, from every task
 *
 *   const cal = engine.calibrate()               // poll cal.state for the countdown
 *   const outcome = await cal.result             // { status: 'done', baseline, drift } | failed | cancelled
 *
 *   const side = engine.calibrateSide()          // onboarding: waits for "turned sideways", then captures
 *   const s2 = await side.result                 // { status: 'done', summary: { cvaDrop, ... } } for the plan
 *
 *   const work = engine.startWorkMode(baseline)  // slouch_start / slouch_end events; work.state.nudges
 *   work.stop()
 *
 *   const s = engine.runStretch({ stretchId: 'neck_tilt', side: 'left', holdMs: 20_000, baseline })
 *   const r = await s.result                     // { status, heldMs, inPositionFraction, ... }
 *
 * One task per slot: starting a new calibration / work mode / stretch replaces the
 * old one in its slot (the old one finishes as cancelled). Work mode and a stretch
 * can run together. The detection rate follows the active tasks (work mode alone
 * runs at VISION.workModeMaxFps).
 *
 * No DeepSpace imports (CLAUDE.md): this stays usable in the plain-Vite fallback.
 */

import { VISION } from '../config'
import type { VisionEvent } from '../events'
import { computeMetrics } from '../metrics'
import type { PoseFrame } from '../pose'
import type { Baseline } from '../slouch'
import { createMetricsSmoother } from '../smoothing'
import { createEmitter, type Listener, type Unsubscribe } from './emitter'
import { createCameraSource, type FrameSource, type FrameSourceInfo } from './source'
import { createCalibrationTask, type CalibrationHandle, type CalibrationOptions } from './tasks/calibration'
import {
  createSideCalibrationTask,
  type SideCalibrationHandle,
  type SideCalibrationOptions,
} from './tasks/side-calibration'
import { createStretchTask, type StretchHandle, type StretchOptions, type StretchTask } from './tasks/stretch'
import { createWorkModeTask, type WorkModeHandle, type WorkModeOptions } from './tasks/work-mode'
import type { EngineFrame, FrameTask } from './types'
import { createVisionView, SKELETON_COLORS, type ViewOptions, type VisionView } from './view'

export type EngineStatus = 'idle' | 'starting' | 'running' | 'error'

export interface VisionEngineOptions {
  /** Where frames come from. Default: webcam + MediaPipe. Tests pass createManualSource(). */
  source?: FrameSource
  /** Detection rate when no task asks for more. */
  idleMaxFps?: number
}

export interface VisionEngine {
  /** Starts camera + model. Call from a user gesture (camera permission prompt). */
  start(): Promise<FrameSourceInfo>
  /** Stops the camera and cancels every task. */
  stop(): void
  readonly status: EngineStatus
  /** Last start() error, if status is 'error'. */
  readonly error: Error | null

  /** Every processed frame: landmarks, raw + smoothed metrics, fps. */
  onFrame(listener: Listener<EngineFrame>): Unsubscribe
  /** Every VisionEvent from every task (the A↔B contract in events.ts). */
  onEvent(listener: Listener<VisionEvent>): Unsubscribe
  /** Status changes (idle → starting → running, errors). */
  onStatus(listener: Listener<EngineStatus>): Unsubscribe

  calibrate(options?: CalibrationOptions): CalibrationHandle
  /**
   * Onboarding side-view scan: waits for the user to turn sideways, then captures upright and
   * natural. Shares the calibration slot, so it replaces a running front calibration (and vice versa).
   */
  calibrateSide(options?: SideCalibrationOptions): SideCalibrationHandle
  startWorkMode(baseline: Baseline, options?: WorkModeOptions): WorkModeHandle
  runStretch(options: StretchOptions): StretchHandle
  /** Active task handles (null when the slot is empty or finished). */
  readonly active: {
    /** The front calibration or the side scan, whichever is running. */
    readonly calibration: CalibrationHandle | SideCalibrationHandle | null
    readonly workMode: WorkModeHandle | null
    readonly stretch: StretchHandle | null
  }

  /** Video + skeleton element to mount anywhere (built on first access; browser only). */
  readonly view: HTMLElement
  setViewOptions(options: Partial<ViewOptions>): void
  /** Call after moving `view` to another window (PiP) so detection follows it. */
  refresh(): void
  /** Feed a frame through the pipeline by hand (replaying fixtures; tests). */
  ingest(frame: PoseFrame): void
}

type Slot = 'calibration' | 'workMode' | 'stretch'

export function createVisionEngine({
  source = createCameraSource(),
  idleMaxFps = VISION.maxFps,
}: VisionEngineOptions = {}): VisionEngine {
  const frames = createEmitter<EngineFrame>('vision:frames')
  const events = createEmitter<VisionEvent>('vision:events')
  const statuses = createEmitter<EngineStatus>('vision:status')
  const smoother = createMetricsSmoother()
  const slots: Record<Slot, (FrameTask & object) | null> = { calibration: null, workMode: null, stretch: null }
  let status: EngineStatus = 'idle'
  let error: Error | null = null
  /** Bumped by start() and stop(), so a start() that finishes after stop() doesn't flip back to running. */
  let startGeneration = 0
  let view: VisionView | null = null
  let viewOptions: ViewOptions = { skeleton: true, mirrored: true }

  function setStatus(next: EngineStatus) {
    if (next === status) return
    status = next
    statuses.emit(next)
  }

  function activeTasks(): FrameTask[] {
    return Object.values(slots).filter((t): t is FrameTask => t !== null && !t.finished)
  }

  function updateFps() {
    const tasks = activeTasks()
    source.setMaxFps(tasks.length ? Math.max(...tasks.map((t) => t.maxFps)) : idleMaxFps)
  }

  function attach<T extends FrameTask>(slot: Slot, task: T): T {
    slots[slot]?.cancel()
    slots[slot] = task
    updateFps()
    return task
  }

  function skeletonColor(): string | undefined {
    const s = slots.stretch as StretchTask | null
    if (!s || s.finished || !s.state.ready) return undefined
    return s.state.inPosition ? SKELETON_COLORS.inPosition : SKELETON_COLORS.outOfPosition
  }

  function ingest(pose: PoseFrame) {
    const metrics = pose.landmarks ? computeMetrics(pose.landmarks, pose.aspect) : null
    const smoothed = metrics ? smoother.update(metrics, pose.timestampMs) : smoother.current
    const frame: EngineFrame = { ...pose, metrics, smoothed }

    let anyFinished = false
    for (const slot of Object.keys(slots) as Slot[]) {
      const task = slots[slot]
      if (!task) continue
      if (!task.finished) task.process(frame)
      if (task.finished) {
        slots[slot] = null
        anyFinished = true
      }
    }
    if (anyFinished) updateFps()

    view?.draw(frame.landmarks, skeletonColor())
    frames.emit(frame)
  }

  source.subscribe(ingest)

  const handle = <T>(slot: Slot) => {
    const t = slots[slot]
    return t && !t.finished ? (t as unknown as T) : null
  }

  return {
    async start() {
      const gen = ++startGeneration
      setStatus('starting')
      error = null
      try {
        const info = await source.start()
        // stop() ran while starting: stay idle (the source already turned the camera off).
        if (gen !== startGeneration) return info
        updateFps()
        setStatus('running')
        return info
      } catch (err) {
        if (gen !== startGeneration) return { delegate: null }
        error = err instanceof Error ? err : new Error(String(err))
        setStatus('error')
        throw error
      }
    },
    stop() {
      startGeneration++
      for (const slot of Object.keys(slots) as Slot[]) {
        slots[slot]?.cancel()
        slots[slot] = null
      }
      source.stop()
      smoother.reset()
      setStatus('idle')
    },
    get status() {
      return status
    },
    get error() {
      return error
    },
    onFrame: frames.on,
    onEvent: events.on,
    onStatus: statuses.on,

    calibrate(options) {
      // A fresh baseline shouldn't be pulled toward whatever was smoothed before.
      smoother.reset()
      return attach('calibration', createCalibrationTask(options))
    },
    calibrateSide(options) {
      return attach('calibration', createSideCalibrationTask(options))
    },
    startWorkMode(baseline, options) {
      return attach('workMode', createWorkModeTask(baseline, events.emit, options))
    },
    runStretch(options) {
      return attach('stretch', createStretchTask(options, events.emit))
    },
    active: {
      get calibration() {
        return handle<CalibrationHandle | SideCalibrationHandle>('calibration')
      },
      get workMode() {
        return handle<WorkModeHandle>('workMode')
      },
      get stretch() {
        return handle<StretchHandle>('stretch')
      },
    },

    get view() {
      if (!source.video) throw new Error('This frame source has no video to display.')
      view ??= createVisionView(source.video, viewOptions)
      return view.element
    },
    setViewOptions(options) {
      viewOptions = { ...viewOptions, ...options }
      view?.setOptions(options)
    },
    refresh: () => source.restart(),
    ingest,
  }
}
