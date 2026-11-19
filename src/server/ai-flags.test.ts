import { describe, expect, it } from 'vitest'
import { envFlag, readAiFlags } from './ai-flags'

describe('envFlag', () => {
  it.each([
    ['1', true],
    ['true', true],
    [' TRUE ', true],
    ['0', false],
    ['false', false],
    ['', false],
    ['yes', false],
    [undefined, false],
  ])('%j → %s', (value, expected) => {
    expect(envFlag(value)).toBe(expected)
  })
})

describe('readAiFlags', () => {
  it('is all off when unset', () => {
    expect(readAiFlags({})).toEqual({ geminiRequiresSignIn: false, disabled: false })
  })

  it('reads both flags', () => {
    expect(readAiFlags({ GEMINI_REQUIRE_SIGN_IN: '1', AI_DISABLED: 'true' })).toEqual({
      geminiRequiresSignIn: true,
      disabled: true,
    })
  })
})
