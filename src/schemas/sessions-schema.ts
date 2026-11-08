/**
 * sessions: one record per guided stretch session (many per user). The date is
 * the record's own createdAt. Query newest first with a limit (the server already
 * limits it to the caller's own rows):
 *   useQuery('sessions', { orderBy: 'createdAt', orderDir: 'desc', limit: 30 })
 */

import type { CollectionSchema } from 'deepspace/schema'
import type { StretchResult } from '../server/coach-schemas'
import { jsonColumn, OWNER_ONLY_PERMISSIONS, USER_ID_COLUMN } from './owner-only'

export interface SessionData {
  /** Stamped by the server. Never send it. */
  userId?: string
  /** Per stretch, in session order (the same shape /api/coach/summary takes). */
  stretches: StretchResult[]
  durationSeconds: number
  /** Share of hold time spent in the correct position, across hold stretches (0–1). */
  inPositionFraction: number
  /** Posture nudges during the work-mode stretch before this break. */
  nudges: number
}

export const sessionsSchema: CollectionSchema = {
  name: 'sessions',
  columns: [
    USER_ID_COLUMN,
    jsonColumn('stretches'),
    { name: 'durationSeconds', storage: 'number', interpretation: 'plain' },
    { name: 'inPositionFraction', storage: 'number', interpretation: 'plain' },
    { name: 'nudges', storage: 'number', interpretation: 'plain' },
  ],
  ownerField: 'userId',
  permissions: OWNER_ONLY_PERMISSIONS,
}
