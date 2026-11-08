import { describe, expect, it } from 'vitest'
import { PlanSchema } from '@/server/coach-schemas'
import { MOCK_PLAN } from './mock'

describe('MOCK_PLAN', () => {
  it('is a plan /api/coach/plan could actually return', () => {
    const result = PlanSchema.safeParse(MOCK_PLAN)
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true)
  })
})
