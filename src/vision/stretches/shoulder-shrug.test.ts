import { describe, expect, it } from 'vitest'
import { loopStats } from './shoulder-shrug'

describe('loopStats', () => {
  it('is ~0 for a path that goes out and back along a line', () => {
    const line: [number, number][] = [
      [0, 0],
      [0.1, -0.05],
      [0.2, -0.1],
      [0.1, -0.05],
      [0, 0],
    ]
    expect(loopStats(line).loop).toBeCloseTo(0)
  })

  it('is 1 for a square, 0.5 for a triangle, ~0.79 for a circle', () => {
    expect(loopStats([[0, 0], [1, 0], [1, 1], [0, 1]]).loop).toBeCloseTo(1)
    expect(loopStats([[0, 0], [1, 0], [0, 1]]).loop).toBeCloseTo(0.5)
    const circle = Array.from({ length: 64 }, (_, i): [number, number] => [
      Math.cos((i / 64) * 2 * Math.PI),
      Math.sin((i / 64) * 2 * Math.PI),
    ])
    expect(loopStats(circle).loop).toBeCloseTo(Math.PI / 4, 2)
  })

  it('gives opposite directions for opposite rotations', () => {
    const ccw: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
    expect(loopStats(ccw).direction).toBe(-loopStats([...ccw].reverse()).direction)
  })

  it('handles too-short paths', () => {
    expect(loopStats([[0, 0]])).toEqual({ loop: 0, direction: 0, upRange: 0, widthRange: 0 })
  })
})
