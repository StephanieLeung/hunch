/**
 * A signed-out guest's Hunch data (profile, plan, sessions), kept in this
 * browser. Sign-in is optional, and DeepSpace gives signed-out visitors
 * read-only access, so guests keep the same records here instead.
 * lib/coach-data.tsx serves them to the pages and imports them into the
 * account when the guest signs in.
 *
 * Numbers only, like the collections (CLAUDE.md rule 1). One JSON key in
 * localStorage; when that's unavailable (blocked storage, quota) the data lives
 * in memory for this tab. No DeepSpace imports.
 */

import type { PlanData } from '@/schemas/plan-schema'
import type { ProfileData } from '@/schemas/profile-schema'
import type { SessionData } from '@/schemas/sessions-schema'
import { STRETCHES } from '@/server/stretch-library'

export const GUEST_STORAGE_KEY = 'hunch.guest.v1'
/** Sessions kept (oldest dropped first): only counted, and imported on sign-in. */
export const GUEST_SESSIONS_MAX = 50

export interface GuestData {
  /** The scan: a profile and its plan, always saved together. */
  profile: ProfileData | null
  plan: PlanData | null
  /** When the scan or plan was last saved (ms). On sign-in, a newer one replaces the account's. */
  scanSavedAt: number | null
  /** Oldest first, at most GUEST_SESSIONS_MAX. */
  sessions: SessionData[]
  /** Bumped on every write, so an import only clears what it read. */
  rev: number
}

const EMPTY: GuestData = { profile: null, plan: null, scanSavedAt: null, sessions: [], rev: 0 }

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStretchId = (v: unknown) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(STRETCHES, v)

function isProfile(v: unknown): v is ProfileData {
  return isObject(v) && isObject(v.baseline) && Array.isArray(v.discomfortAreas)
}

/** Every stretch must still be one we can coach: an unknown ID would break the session. */
function isPlan(v: unknown): v is PlanData {
  return (
    isObject(v) &&
    typeof v.summary === 'string' &&
    typeof v.source === 'string' &&
    Array.isArray(v.stretches) &&
    v.stretches.length > 0 &&
    v.stretches.every((s) => isObject(s) && isStretchId(s.id))
  )
}

function isSession(v: unknown): v is SessionData {
  return isObject(v) && Array.isArray(v.stretches) && typeof v.durationSeconds === 'number'
}

/** Whatever was stored, as GuestData. Anything corrupt or from another version reads as empty. */
export function parseGuest(raw: string | null): GuestData {
  if (!raw) return EMPTY
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return EMPTY
  }
  if (!isObject(v) || v.v !== 1) return EMPTY
  const scan = isProfile(v.profile) && isPlan(v.plan)
  return {
    profile: scan ? (v.profile as ProfileData) : null,
    plan: scan ? (v.plan as PlanData) : null,
    scanSavedAt: scan && typeof v.scanSavedAt === 'number' ? v.scanSavedAt : null,
    sessions: Array.isArray(v.sessions) ? v.sessions.filter(isSession).slice(-GUEST_SESSIONS_MAX) : [],
    rev: typeof v.rev === 'number' ? v.rev : 0,
  }
}

export function hasGuestData(g: GuestData): boolean {
  return g.profile !== null || g.sessions.length > 0
}

/**
 * On sign-in: should the guest's scan replace the account's? Yes when the account has none,
 * or an older one. When it can't tell which is newer, it keeps the account's.
 */
export function shouldImport(guest: GuestData, accountProfile: { updatedAt: string } | null): boolean {
  if (!guest.profile || !guest.plan) return false
  if (!accountProfile) return true
  const accountAt = Date.parse(accountProfile.updatedAt)
  return guest.scanSavedAt !== null && Number.isFinite(accountAt) && guest.scanSavedAt > accountAt
}

// ---- The store (useSyncExternalStore-shaped) ---------------------------------

/** The current snapshot. Stable between writes, as useSyncExternalStore needs. */
let cache: GuestData | null = null
const listeners = new Set<() => void>()

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function notify(): void {
  for (const listener of listeners) listener()
}

/** Another tab wrote (or cleared) the guest data: read it fresh. */
function onStorage(e: StorageEvent): void {
  if (e.key !== GUEST_STORAGE_KEY && e.key !== null) return
  cache = null
  notify()
}

export function readGuest(): GuestData {
  if (cache) return cache
  let raw: string | null = null
  try {
    raw = storage()?.getItem(GUEST_STORAGE_KEY) ?? null
  } catch {
    // Blocked storage: start empty.
  }
  cache = parseGuest(raw)
  return cache
}

export function subscribeGuest(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

function write(next: GuestData): void {
  cache = next
  try {
    const s = storage()
    if (next.profile === null && next.sessions.length === 0) s?.removeItem(GUEST_STORAGE_KEY)
    else s?.setItem(GUEST_STORAGE_KEY, JSON.stringify({ v: 1, ...next }))
  } catch {
    // Quota or blocked storage: it stays in memory for this tab.
  }
  notify()
}

/** Saves the scan (or a rebuilt plan) as a pair, like useSaveScan does for the account. */
export function saveGuestScan(profile: ProfileData, plan: PlanData, now = Date.now()): void {
  const cur = readGuest()
  write({ ...cur, profile, plan, scanSavedAt: now, rev: cur.rev + 1 })
}

export function addGuestSession(session: SessionData): void {
  const cur = readGuest()
  write({ ...cur, sessions: [...cur.sessions, session].slice(-GUEST_SESSIONS_MAX), rev: cur.rev + 1 })
}

/**
 * Forgets the guest data (after it's imported into the account). With `ifRev`, only when nothing
 * was written since that snapshot, so a save during the import survives for the next one.
 */
export function clearGuest(ifRev?: number): boolean {
  const cur = readGuest()
  if (ifRev !== undefined && cur.rev !== ifRev) return false
  write({ ...EMPTY, rev: cur.rev + 1 })
  return true
}
