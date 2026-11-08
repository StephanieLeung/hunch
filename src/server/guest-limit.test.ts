import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './guest-limit'

describe('createRateLimiter', () => {
  it('allows up to max requests per key, then refuses without counting them', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1_000, maxKeys: 10 })
    expect(limiter.take('a', 0)).toBe(true)
    expect(limiter.take('a', 100)).toBe(true)
    expect(limiter.take('a', 200)).toBe(false)
    expect(limiter.take('a', 300)).toBe(false)
    // The first request leaves the window at 1000: one slot frees up (refusals weren't counted).
    expect(limiter.take('a', 1_001)).toBe(true)
    expect(limiter.take('a', 1_002)).toBe(false)
    expect(limiter.take('a', 1_101)).toBe(true)
  })

  it('counts each key separately', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1_000, maxKeys: 10 })
    expect(limiter.take('a', 0)).toBe(true)
    expect(limiter.take('b', 0)).toBe(true)
    expect(limiter.take('a', 1)).toBe(false)
  })

  it('drops the least recently used keys past maxKeys', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 10_000, maxKeys: 2 })
    expect(limiter.take('a', 0)).toBe(true)
    expect(limiter.take('b', 1)).toBe(true)
    expect(limiter.take('c', 2)).toBe(true) // over maxKeys: 'a' (oldest) is forgotten
    expect(limiter.take('a', 3)).toBe(true)
    expect(limiter.take('c', 4)).toBe(false) // still remembered
  })

  it('prefers dropping keys whose requests have left the window', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 100, maxKeys: 2 })
    expect(limiter.take('a', 0)).toBe(true)
    expect(limiter.take('b', 150)).toBe(true)
    expect(limiter.take('c', 160)).toBe(true) // 'a' is stale and goes first
    expect(limiter.take('b', 170)).toBe(false)
    expect(limiter.take('c', 170)).toBe(false)
  })
})
