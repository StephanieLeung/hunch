import { describe, expect, it } from 'vitest'
import { createFrameStats, type BackgroundTestConfig } from './frame-stats'

const cfg: BackgroundTestConfig = {
  passHiddenMs: 60_000,
  minFps: 10,
  maxGapMs: 1_500,
  bucketMs: 10_000,
  pipWidth: 360,
  pipHeight: 300,
}

function feed(stats: ReturnType<typeof createFrameStats>, from: number, to: number, everyMs: number) {
  for (let t = from; t <= to; t += everyMs) stats.frame(t)
}

describe('createFrameStats', () => {
  it('ignores frames while the tab is visible', () => {
    const s = createFrameStats(cfg)
    feed(s, 0, 1_000, 33)
    expect(s.current(1_000)).toBeNull()
    expect(s.setHidden(false, 1_000)).toBeNull()
  })

  it('passes when detection keeps up for the whole hidden period', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 33, 60_000, 33)
    const run = s.setHidden(false, 60_010)!
    expect(run.complete).toBe(true)
    expect(run.fps).toBeGreaterThan(29)
    expect(run.maxGapMs).toBeLessThan(50)
    expect(run.passed).toBe(true)
  })

  it('fails a throttled loop (about one detection per second)', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 1_000, 60_000, 1_000)
    const run = s.setHidden(false, 61_000)!
    expect(run.complete).toBe(true)
    expect(run.fps).toBeLessThan(cfg.minFps)
    expect(run.passed).toBe(false)
  })

  it('counts a stall that lasts until the tab is shown again', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 33, 10_000, 33) // then the loop stops entirely
    const run = s.setHidden(false, 70_000)!
    expect(run.maxGapMs).toBeGreaterThan(59_000)
    expect(run.passed).toBe(false)
  })

  it('marks a run that was too short as incomplete', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 33, 5_000, 33)
    const run = s.setHidden(false, 5_000)!
    expect(run.complete).toBe(false)
    expect(run.passed).toBe(false)
  })

  it('reports fps per bucket so a falling rate is visible', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 50, 10_000, 50) // 20 fps
    feed(s, 10_100, 20_000, 100) // 10 fps
    feed(s, 20_200, 25_000, 200) // 5 fps, partial bucket
    const run = s.setHidden(false, 25_000)!
    expect(run.bucketFps).toHaveLength(3)
    expect(run.bucketFps[0]).toBeCloseTo(20, 0)
    expect(run.bucketFps[1]).toBeCloseTo(10, 0)
    expect(run.bucketFps[2]).toBeCloseTo(5, 0)
  })

  it('reports the run in progress, and repeated hide events do not restart it', () => {
    const s = createFrameStats(cfg)
    s.setHidden(true, 0)
    feed(s, 100, 2_000, 100)
    s.setHidden(true, 1_000)
    expect(s.current(2_000)).toMatchObject({ durationMs: 2_000, frames: 20 })
  })
})
