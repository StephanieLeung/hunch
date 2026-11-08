import { describe, expect, it } from 'vitest'
import { PlanRequestSchema } from '@/server/coach-schemas'
import { FRONT } from '@/server/test-fixtures'
import { scanInsight, toSideChange } from './scan-insight'

describe('toSideChange', () => {
  it('maps the side summary onto the plan request fields', () => {
    expect(toSideChange({ cvaDrop: 12.4, headPitchChange: 8 })).toEqual({ cvaDropDeg: 12.4, headPitchRiseDeg: 8 })
  })

  it('drops NaN instead of sending null (which the server rejects)', () => {
    const side = toSideChange({ cvaDrop: 10, headPitchChange: NaN })
    expect(side).toEqual({ cvaDropDeg: 10 })
    expect(PlanRequestSchema.safeParse(JSON.parse(JSON.stringify({ side, discomfortAreas: [] }))).success).toBe(true)
  })

  it('clamps to the schema bounds and returns undefined when nothing is usable', () => {
    expect(toSideChange({ cvaDrop: 400, headPitchChange: -400 })).toEqual({ cvaDropDeg: 90, headPitchRiseDeg: -90 })
    expect(toSideChange({ cvaDrop: NaN, headPitchChange: Infinity })).toBeUndefined()
    expect(toSideChange(null)).toBeUndefined()
  })
})

describe('scanInsight', () => {
  it('leads with the forward-head angle from the side scan', () => {
    expect(scanInsight(FRONT, { cvaDropDeg: 12.4 })).toBe('Your head sits about 12° further forward when you relax.')
  })

  it('uses the front view when the side change is small or missing', () => {
    const text = 'You drifted out of your upright posture 42% of the time you sat naturally.'
    expect(scanInsight(FRONT, { cvaDropDeg: 1 })).toBe(text)
    expect(scanInsight(FRONT, null)).toBe(text)
  })

  it('is kind when they barely slouched, and silent with no data', () => {
    expect(scanInsight({ ...FRONT, slouchFraction: 0.01 })).toContain('stayed close')
    expect(scanInsight(null)).toBeUndefined()
    expect(scanInsight({ ...FRONT, samples: 0 })).toBeUndefined()
  })
})
