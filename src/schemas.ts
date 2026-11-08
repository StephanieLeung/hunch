/**
 * Collection Schemas
 *
 * All collections with columns and RBAC permissions.
 * Single source of truth — imported by both worker and frontend.
 *
 * Add schemas by creating a file in src/schemas/ and importing it here.
 */

import type { CollectionSchema } from 'deepspace/schema'
import { usersSchema } from './schemas/users-schema'
import { settingsSchema } from './schemas/admin-schema'
import { planSchema } from './schemas/plan-schema'
import { profileSchema } from './schemas/profile-schema'
import { sessionsSchema } from './schemas/sessions-schema'

export const schemas: CollectionSchema[] = [
  usersSchema,
  settingsSchema,
  // Hunch: each user reads and writes only their own (src/schemas/owner-only.ts).
  profileSchema,
  planSchema,
  sessionsSchema,
]
