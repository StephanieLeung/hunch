/**
 * Shared pieces for collections where each user reads and writes only their
 * own records (profile, plan, sessions).
 *
 * - `userId` is stamped by the server on create (`userBound`) and can't be
 *   changed after (`immutable`), so a client can't write a row in someone
 *   else's name. Never send it from the client.
 * - `'own'` is enforced server-side against `ownerField`: queries get
 *   `userId = <caller>` added by the server, so clients don't filter. Admin
 *   gets `'own'` too: the app owner is admin, and `read: true` would hand them
 *   every user's rows (and break "the one profile" lookups).
 * - Signed-out visitors (viewer) get nothing.
 */

import type { ColumnDefinition, RolePermissions } from 'deepspace/schema'

export const USER_ID_COLUMN: ColumnDefinition = {
  name: 'userId',
  storage: 'text',
  interpretation: 'plain',
  userBound: true,
  immutable: true,
  required: true,
}

const OWN: RolePermissions = { read: 'own', create: true, update: 'own', delete: 'own' }
const NONE: RolePermissions = { read: false, create: false, update: false, delete: false }

export const OWNER_ONLY_PERMISSIONS: Record<string, RolePermissions> = {
  viewer: NONE,
  member: OWN,
  admin: OWN,
}

/** A text column holding JSON. The SDK stringifies on write and parses on read. */
export function jsonColumn(name: string): ColumnDefinition {
  return { name, storage: 'text', interpretation: { kind: 'json' } }
}
