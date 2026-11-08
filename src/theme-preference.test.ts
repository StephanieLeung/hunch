import { describe, expect, it } from 'vitest'
import { THEME_PREFERENCES, parsePreference, resolveTheme } from './theme-preference'

describe('parsePreference', () => {
  it('keeps known preferences', () => {
    for (const pref of THEME_PREFERENCES) expect(parsePreference(pref)).toBe(pref)
  })

  it('falls back to system for missing or unknown values', () => {
    expect(parsePreference(null)).toBe('system')
    expect(parsePreference(undefined)).toBe('system')
    expect(parsePreference('')).toBe('system')
    expect(parsePreference('night')).toBe('system')
    expect(parsePreference('DARK')).toBe('system')
  })
})

describe('resolveTheme', () => {
  it('pins light and dark regardless of the system setting', () => {
    expect(resolveTheme('light', false)).toBe('sky')
    expect(resolveTheme('light', true)).toBe('sky')
    expect(resolveTheme('dark', false)).toBe('night')
    expect(resolveTheme('dark', true)).toBe('night')
  })

  it('follows the system setting in system mode', () => {
    expect(resolveTheme('system', false)).toBe('sky')
    expect(resolveTheme('system', true)).toBe('night')
  })
})
