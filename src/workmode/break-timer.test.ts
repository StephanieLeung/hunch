import { describe, expect, it } from 'vitest'
import { createBreakTimer } from './break-timer'

const MIN = 60_000

describe('createBreakTimer', () => {
  it('counts down to due and never goes negative', () => {
    const t = createBreakTimer(50 * MIN, 0)
    expect(t.remainingMs(0)).toBe(50 * MIN)
    expect(t.remainingMs(20 * MIN)).toBe(30 * MIN)
    expect(t.due(49 * MIN)).toBe(false)
    expect(t.due(50 * MIN)).toBe(true)
    expect(t.remainingMs(60 * MIN)).toBe(0)
  })

  it('freezes while paused and continues from there', () => {
    const t = createBreakTimer(50 * MIN, 0)
    t.pause(10 * MIN)
    expect(t.paused).toBe(true)
    expect(t.remainingMs(30 * MIN)).toBe(40 * MIN)
    expect(t.due(999 * MIN)).toBe(false)
    t.resume(30 * MIN)
    expect(t.paused).toBe(false)
    expect(t.remainingMs(30 * MIN)).toBe(40 * MIN)
    expect(t.due(70 * MIN)).toBe(true)
  })

  it('ignores a double pause or a resume without a pause', () => {
    const t = createBreakTimer(50 * MIN, 0)
    t.resume(5 * MIN)
    expect(t.remainingMs(5 * MIN)).toBe(45 * MIN)
    t.pause(10 * MIN)
    t.pause(20 * MIN)
    t.resume(20 * MIN)
    expect(t.remainingMs(20 * MIN)).toBe(40 * MIN)
  })

  it('snoozes a due break and resets to a full interval', () => {
    const t = createBreakTimer(50 * MIN, 0)
    t.snooze(55 * MIN, 10 * MIN)
    expect(t.remainingMs(55 * MIN)).toBe(10 * MIN)
    t.reset(70 * MIN)
    expect(t.remainingMs(70 * MIN)).toBe(50 * MIN)
  })

  it('snooze and reset while paused set the frozen time', () => {
    const t = createBreakTimer(50 * MIN, 0)
    t.pause(10 * MIN)
    t.snooze(10 * MIN, 5 * MIN)
    expect(t.remainingMs(99 * MIN)).toBe(5 * MIN)
    t.reset(10 * MIN)
    expect(t.remainingMs(99 * MIN)).toBe(50 * MIN)
  })
})
