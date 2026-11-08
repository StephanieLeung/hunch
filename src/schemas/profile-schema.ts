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
  /** Front-view drift: the numbers the current plan was built from (null for a starter plan). */
  drift: DriftSummary | null
  /**
   * 'work' once work mode has personalized the plan from real work; null after a scan. Missing
   * on profiles saved before this column (their drift came from the old "sit naturally" scan),
   * which counts as not personalized, so they get one rebuild too.
   */
  driftFrom?: 'work' | null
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
    jsonColumn('driftFrom'),
    jsonColumn('side'),
    jsonColumn('discomfortAreas'),
  ],
  ownerField: 'userId',
  uniqueOn: ['userId'],
  permissions: OWNER_ONLY_PERMISSIONS,
}
