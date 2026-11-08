/**
 * profile: one per user. What the posture scan measured, so work mode and
 * stretch sessions can judge against the user's own baseline (CLAUDE.md rule 4).
 * Numbers only: never a frame or an image (rule 1).
 */

import type { CollectionSchema } from 'deepspace/schema'
import type { SideChange } from '../server/coach-schemas'
import type { DiscomfortArea } from '../server/stretch-library'
import type { DriftSummary } from '../vision/calibration'
import type { Baseline } from '../vision/slouch'
import { jsonColumn, OWNER_ONLY_PERMISSIONS, USER_ID_COLUMN } from './owner-only'

export interface ProfileData {
  /** Stamped by the server. Never send it. */
  userId?: string
  /** Front-view upright baseline (smoothed metrics). Work mode and stretches compare against it. */
  baseline: Baseline
  /** Front-view drift while sitting naturally: the numbers the plan was built from. */
  drift: DriftSummary | null
  /** Side-view change (upright → natural), or null when the side scan was skipped. */
  side: SideChange | null
  discomfortAreas: DiscomfortArea[]
}

export const profileSchema: CollectionSchema = {
  name: 'profile',
  columns: [
    USER_ID_COLUMN,
    jsonColumn('baseline'),
    jsonColumn('drift'),
    jsonColumn('side'),
    jsonColumn('discomfortAreas'),
  ],
  ownerField: 'userId',
  uniqueOn: ['userId'],
  permissions: OWNER_ONLY_PERMISSIONS,
}
