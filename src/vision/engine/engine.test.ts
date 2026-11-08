import { describe, expect, it, vi } from 'vitest'
import { createDriftAccumulator } from '../calibration'
import { VISION } from '../config'
import type { VisionEvent } from '../events'
import { computeMetrics, type Landmark } from '../metrics'
import { makePose } from '../test-helpers'
import { createEmitter } from './emitter'
import { createVisionEngine } from './engine'
import { createManualSource, type ManualSource } from './source'

const upright = makePose()
const slouched = makePose({ earY: 0.5 }) // neck 33% shorter than baseline
const baseline = computeMetrics(upright)!
const tilted = makePose({ earDy: 0.1 * Math.tan((20 * Math.PI) / 180) }) // neck_tilt left: in position

async function setup() {
  const source = createManualSource()
  const engine = createVisionEngine({ source })
  await engine.start()
  const events: VisionEvent[] = []
  engine.onEvent((e) => events.push(e))
  return { source, engine, events }
}

/** Pushes `lms` at 10 Hz over [from, to] ms. */
function feed(source: ManualSource, lms: Landmark[] | null, from: number, to: number) {
  for (let t = from; t <= to; t += 100) source.push({ landmarks: lms, timestampMs: t, aspect: 1, fps: 10 })
}

describe('createEmitter', () => {
  it('keeps notifying other listeners when one throws', () => {
    const e = createEmitter<number>('test')
    const spy = vi.fn()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    e.on(() => {
      throw new Error('boom')
    })
    e.on(spy)
    e.emit(1)
    expect(spy).toHaveBeenCalledWith(1)
    err.mockRestore()
  })
})

describe('engine frames', () => {
  it('adds raw and smoothed metrics to every frame', async () => {
    const { source, engine } = await setup()
    const frames = vi.fn()
    engine.onFrame(frames)
    feed(source, upright, 0, 0)
    feed(source, null, 100, 100)
    expect(frames.mock.calls[0][0].metrics).toEqual(baseline)
    expect(frames.mock.calls[1][0].metrics).toBeNull()
    expect(frames.mock.calls[1][0].smoothed).toEqual(baseline) // holds the last value
  })

  it('goes idle → running → idle', async () => {
    const source = createManualSource()
    const engine = createVisionEngine({ source })
    const statuses: string[] = []
    engine.onStatus((s) => statuses.push(s))
    await engine.start()
    engine.stop()
    expect(statuses).toEqual(['starting', 'running', 'idle'])
  })

  it('stays idle if stopped while still starting (page left during model load)', async () => {
    const source = createManualSource()
    let finishStart!: () => void
    const slowStart = source.start
    source.start = () => new Promise((resolve) => (finishStart = () => void slowStart().then(resolve)))
    const engine = createVisionEngine({ source })
    const starting = engine.start()
    engine.stop()
    finishStart()
    await starting
    expect(engine.status).toBe('idle')
  })
})

describe('calibration', () => {
  const timing = { uprightMs: 1_000, naturalMs: 1_000, settleMs: 0, minSamples: 5 }

  it('produces a baseline, then a drift summary', async () => {
    const { source, engine } = await setup()
    const cal = engine.calibrate({ timing })
    const onBaseline = vi.fn()
    cal.onBaseline(onBaseline)
    feed(source, upright, 0, 1_000)
    expect(onBaseline).toHaveBeenCalledWith(baseline)
    feed(source, slouched, 1_100, 2_100)
    const outcome = await cal.result
    expect(outcome.status).toBe('done')
    if (outcome.status !== 'done') return
    expect(outcome.baseline).toEqual(baseline)
    expect(outcome.drift?.slouchFraction).toBeGreaterThan(0.5)
    expect(engine.active.calibration).toBeNull()
  })

  it('stops after the baseline with uprightOnly', async () => {
    const { source, engine } = await setup()
    const cal = engine.calibrate({ timing, uprightOnly: true })
    feed(source, upright, 0, 1_000)
    await expect(cal.result).resolves.toEqual({ status: 'done', baseline, drift: null })
    expect(cal.state.phase).toBe('done')
    expect(engine.active.calibration).toBeNull()
  })

  it('fails when nobody is in frame', async () => {
    const { source, engine } = await setup()
    const cal = engine.calibrate({ timing })
    feed(source, null, 0, 1_000)
    await expect(cal.result).resolves.toEqual({ status: 'failed', phase: 'upright', samples: 0 })
  })
})

describe('work mode', () => {
  const slouch = { ...VISION.slouch, sustainMs: 1_000, cooldownMs: 10_000, recoverMs: 500 }

  it('nudges after a sustained slouch and ends the slouch on stop', async () => {
    const { source, engine, events } = await setup()
    const work = engine.startWorkMode(baseline, { slouch })
    feed(source, upright, 0, 500)
    feed(source, slouched, 600, 3_000)
    expect(events).toEqual([{ type: 'slouch_start' }])
    expect(work.state.nudges).toBe(1)
    expect(work.state.slouching).toBe(true)
    expect(work.state.slouchedMs).toBeGreaterThan(0)
    work.stop()
    expect(events).toEqual([{ type: 'slouch_start' }, { type: 'slouch_end' }])
    expect(engine.active.workMode).toBeNull()
  })

  it('summarizes the drift while working, across pause and resume', async () => {
    const { source, engine } = await setup()
    const drift = createDriftAccumulator(baseline, slouch)
    const first = engine.startWorkMode(baseline, { slouch, drift })
    feed(source, upright, 0, 900) // 10 frames
    first.stop()
    expect(first.drift()).toMatchObject({ samples: 10, slouchFraction: 0 })
    const second = engine.startWorkMode(baseline, { slouch, drift })
    feed(source, null, 1_000, 1_500) // nobody in frame: not counted
    feed(source, slouched, 1_600, 2_500) // 10 frames
    const d = second.drift()
    expect(d.samples).toBe(20)
    // The EMA eases from upright to slouched, so a little under half are past the threshold.
    expect(d.slouchFraction).toBeGreaterThan(0.3)
    expect(d.slouchFraction).toBeLessThanOrEqual(0.5)
    expect(d.metrics.neckRatio.maxDeviation).toBeGreaterThan(0.2)
  })
})

describe('stretches', () => {
  it('runs a hold and resolves with the session numbers', async () => {
    const { source, engine, events } = await setup()
    const s = engine.runStretch({ stretchId: 'neck_tilt', side: 'left', holdMs: 1_000, baseline })
    feed(source, tilted, 0, 2_000)
    const r = await s.result
    expect(r).toMatchObject({ status: 'done', stretchId: 'neck_tilt', side: 'left', heldMs: 1_000 })
    expect(r.inPositionFraction).toBeGreaterThan(0.6)
    expect(events[0]).toEqual({ type: 'in_position', stretchId: 'neck_tilt', side: 'left' })
    expect(engine.active.stretch).toBeNull()
  })

  it('replaces the running stretch, cancelling the old one', async () => {
    const { engine } = await setup()
    const first = engine.runStretch({ stretchId: 'chest_opener', baseline })
    engine.runStretch({ stretchId: 'neck_tilt', side: 'right', baseline })
    await expect(first.result).resolves.toMatchObject({ status: 'cancelled', stretchId: 'chest_opener' })
    expect(engine.active.stretch?.stretchId).toBe('neck_tilt')
  })
})

describe('frame rate follows the active tasks', () => {
  it('drops to the work-mode rate when only work mode runs', async () => {
    const { source, engine } = await setup()
    expect(source.maxFps).toBe(VISION.maxFps)
    const work = engine.startWorkMode(baseline)
    expect(source.maxFps).toBe(VISION.workModeMaxFps)
    const s = engine.runStretch({ stretchId: 'chest_opener', baseline })
    expect(source.maxFps).toBe(VISION.maxFps)
    s.cancel()
    feed(source, upright, 0, 0) // finished tasks are cleared on the next frame
    expect(source.maxFps).toBe(VISION.workModeMaxFps)
    work.stop()
    feed(source, upright, 100, 100)
    expect(source.maxFps).toBe(VISION.maxFps)
  })
})

describe('stop', () => {
  it('cancels every task', async () => {
    const { engine } = await setup()
    const s = engine.runStretch({ stretchId: 'chest_opener', baseline })
    const cal = engine.calibrate()
    engine.stop()
    await expect(s.result).resolves.toMatchObject({ status: 'cancelled' })
    await expect(cal.result).resolves.toEqual({ status: 'cancelled' })
    expect(engine.status).toBe('idle')
  })
})
