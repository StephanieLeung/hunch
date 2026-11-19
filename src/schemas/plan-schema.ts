/** plan: one per user. The current stretch plan from /api/coach/plan (Gemini or the fallback). */

import type { CollectionSchema } from 'deepspace/schema'
import type { CoachSource, Plan } from '../server/coach-schemas'
import { jsonColumn, OWNER_ONLY_PERMISSIONS, USER_ID_COLUMN } from './owner-only'

export interface PlanData extends Plan {
  /** Stamped by the server. Never send it. */
  userId?: string
  /** 'fallback' when Gemini wasn't used (no key, failed, invalid output, a rate limit, or a protection flag). */
  source: CoachSource
}

export const planSchema: CollectionSchema = {
  name: 'plan',
  columns: [
    USER_ID_COLUMN,
    jsonColumn('stretches'),
    { name: 'summary', storage: 'text', interpretation: 'plain' },
    { name: 'source', storage: 'text', interpretation: 'plain' },
  ],
  ownerField: 'userId',
  uniqueOn: ['userId'],
  permissions: OWNER_ONLY_PERMISSIONS,
}
