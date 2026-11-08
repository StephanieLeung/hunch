/**
 * The signed-in user's own Hunch data (profile, plan) as React hooks over the
 * DeepSpace collections in src/schemas/. Use them under the (app) layout (it
 * mounts RecordProvider + RecordScope) and only when signed in: signed-out
 * visitors can't read these collections.
 *
 * Each user has at most one profile and one plan (uniqueOn userId). Saving
 * updates the existing record, or creates it the first time.
 */

import { useCallback, useState } from 'react'
import { useMutations, useQuery, type RecordData } from 'deepspace'
import type { PlanData } from '@/schemas/plan-schema'
import type { ProfileData } from '@/schemas/profile-schema'
import type { SessionData } from '@/schemas/sessions-schema'

export type { PlanData, ProfileData, SessionData }

export interface OwnRecord<T> {
  status: 'loading' | 'ready' | 'error'
  /** The user's record; null while loading or when there isn't one yet. */
  record: RecordData<T> | null
}

type Status = OwnRecord<unknown>['status']

/**
 * A dropped socket (Wi-Fi blip, laptop sleep, redeploy) sets every live query back to 'loading'
 * until it reconnects, keeping its records. Once the first load is done, report that as still
 * 'ready': pages that wait out 'loading' must not unmount a running session or work mode.
 */
function useSettledStatus(status: Status): Status {
  const [loaded, setLoaded] = useState(status === 'ready')
  if (status === 'ready' && !loaded) setLoaded(true)
  return status === 'loading' && loaded ? 'ready' : status
}

function useOwnRecord<T>(collection: string): OwnRecord<T> {
  // No client-side userId filter: read: 'own' makes the server add `userId = <caller>` to the
  // query itself (for admins too, see owner-only.ts), so this only ever returns the caller's row.
  const { records, status } = useQuery<T>(collection, { limit: 1 })
  return { status: useSettledStatus(status), record: records[0] ?? null }
}

export const useProfile = () => useOwnRecord<ProfileData>('profile')
export const usePlan = () => useOwnRecord<PlanData>('plan')

/** Counted up to this many (only used for "session number N" in the intro). */
const SESSION_COUNT_LIMIT = 100

/** How many stretch sessions the user has saved. */
export function useSessionCount(): { status: OwnRecord<SessionData>['status']; count: number } {
  const { records, status } = useQuery<SessionData>('sessions', { limit: SESSION_COUNT_LIMIT })
  return { status: useSettledStatus(status), count: records.length }
}

export interface SaveSession {
  ready: boolean
  /** Saves one finished session (numbers only). Rejects if the server refuses. */
  save(session: SessionData): Promise<string>
}

export function useSaveSession(): SaveSession {
  const sessions = useMutations<SessionData>('sessions')
  return { ready: sessions.ready, save: sessions.createConfirmed }
}

interface ConfirmedWrites<T> {
  createConfirmed: (data: T) => Promise<string>
  putConfirmed: (recordId: string, data: Partial<T>) => Promise<void>
}

/** Update the user's record if they have one, else create it. Waits for the server; rejects if it refuses. */
async function upsert<T>(writes: ConfirmedWrites<T>, existing: RecordData<T> | null, data: T): Promise<void> {
  if (existing) await writes.putConfirmed(existing.recordId, data)
  else await writes.createConfirmed(data)
}

export interface SaveScan {
  /** False until both collections are loaded and writable. */
  ready: boolean
  /**
   * Saves the plan, then the profile. Rejects with the server's error if either write fails.
   * Plan first: a profile with driftFrom 'work' then always means its plan is already saved
   * (/session waits on that flag after a work-mode rebuild).
   */
  save(profile: ProfileData, plan: PlanData): Promise<void>
}

export function useSaveScan(): SaveScan {
  const profile = useProfile()
  const plan = usePlan()
  const profiles = useMutations<ProfileData>('profile')
  const plans = useMutations<PlanData>('plan')

  const ready = profiles.ready && plans.ready && profile.status === 'ready' && plan.status === 'ready'

  const save = useCallback(
    async (p: ProfileData, pl: PlanData) => {
      await upsert(plans, plan.record, pl)
      await upsert(profiles, profile.record, p)
    },
    [profiles, plans, profile.record, plan.record],
  )

  return { ready, save }
}
