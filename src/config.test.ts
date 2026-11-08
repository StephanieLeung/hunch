import { describe, expect, it } from 'vitest'
import { resolveDemoMode } from './config'

describe('resolveDemoMode', () => {
  it('lets ?demo in the URL win over the stored Settings choice', () => {
    expect(resolveDemoMode('1', null)).toEqual({ on: true, source: 'url' })
    expect(resolveDemoMode('', null)).toEqual({ on: true, source: 'url' })
    expect(resolveDemoMode('0', '1')).toEqual({ on: false, source: 'url' })
  })

  it('uses the stored choice without a URL flag, and is off by default', () => {
    expect(resolveDemoMode(null, '1')).toEqual({ on: true, source: 'stored' })
    expect(resolveDemoMode(null, 'junk')).toEqual({ on: false, source: 'default' })
    expect(resolveDemoMode(null, null)).toEqual({ on: false, source: 'default' })
  })
})
