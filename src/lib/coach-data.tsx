/**
 * The user's own Hunch data (profile, plan, sessions) for the pages, signed in
 * or not. Sign-in is optional:
 *
 * - Signed out (a guest): the data lives in this browser (lib/guest-store.ts).
 * - Signed in: the DeepSpace collections in src/schemas/, where each user
 *   reads and writes only their own rows. When a guest signs in, their data is
 *   imported into the account (their scan wins if it's newer than the account's).
 *
 * CoachDataProvider picks the source; the (app) layout mounts it inside
 * RecordScope. Pages use the hooks below the same way in both modes.
 *
 * Each user has at most one profile and one plan (uniqueOn userId). Saving
 * updates the existing record, or creates it the first time.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useAuthStatus, useMutations, useQuery, type RecordData } from 'deepspace'
import { useToast } from '@/components/ui'
import { APP_NAME } from '@/constants'
import { coachApi } from '@/lib/coach-api'
import {
  addGuestSession,
  clearGuest,
  hasGuestData,
  readGuest,
  saveGuestScan,
  shouldImport,
  subscribeGuest,
  type GuestData,
} from '@/lib/guest-store'
import type { PlanData } from '@/schemas/plan-schema'
import type { ProfileData } from '@/schemas/profile-schema'
import type { SessionData } from '@/schemas/sessions-schema'

export type { PlanData, ProfileData, SessionData }

/** Where the data lives: this browser (signed out) or the user's account. */
export type DataMode = 'guest' | 'account'

type Status = 'loading' | 'ready' | 'error'

export interface OwnRecord<T> {
  status: Status
  /** The user's record; null while loading or when there isn't one yet. */
  data: T | null
}

export interface SessionCount {
  status: Status
  count: number
}

export interface SaveSession {
  ready: boolean
  /** Saves one finished session (numbers only). Rejects if it can't be saved. */
  save(session: SessionData): Promise<string>
}

export interface SaveScan {
  /** False until the data is loaded and writable. */
  ready: boolean
  /**
   * Saves the plan, then the profile. Rejects with the server's error if either write fails.
   * Plan first: a profile with driftFrom 'work' then always means its plan is already saved
   * (/session waits on that flag after a work-mode rebuild).
   */
  save(profile: ProfileData, plan: PlanData): Promise<void>
}

export interface CoachData {
  mode: DataMode
  profile: OwnRecord<ProfileData>
  plan: OwnRecord<PlanData>
  sessionCount: SessionCount
  saveScan: SaveScan
  saveSession: SaveSession
}

const CoachDataContext = createContext<CoachData | null>(null)

export function useCoachData(): CoachData {
  const data = useContext(CoachDataContext)
  if (!data) throw new Error('useCoachData needs CoachDataProvider above it (the (app) layout mounts it).')
  return data
}

export const useProfile = () => useCoachData().profile
export const usePlan = () => useCoachData().plan
/** How many stretch sessions the user has saved (only used for "session number N" in the intro). */
export const useSessionCount = () => useCoachData().sessionCount
export const useSaveScan = () => useCoachData().saveScan
export const useSaveSession = () => useCoachData().saveSession
export const useDataMode = () => useCoachData().mode

// ---- Guest: this browser ------------------------------------------------------

const GUEST_SAVE_SCAN: SaveScan = { ready: true, save: async (profile, plan) => saveGuestScan(profile, plan) }
const GUEST_SAVE_SESSION: SaveSession = {
  ready: true,
  save: async (session) => {
    addGuestSession(session)
    return `guest-${Date.now()}`
  },
}

function useGuestData(): CoachData {
  const g = useSyncExternalStore(subscribeGuest, readGuest, readGuest)
  return useMemo(
    () => ({
      mode: 'guest',
      profile: { status: 'ready', data: g.profile },
      plan: { status: 'ready', data: g.plan },
      sessionCount: { status: 'ready', count: g.sessions.length },
      saveScan: GUEST_SAVE_SCAN,
      saveSession: GUEST_SAVE_SESSION,
    }),
    [g],
  )
}

// ---- Account: the DeepSpace collections ---------------------------------------

/** Counted up to this many (only used for "session number N" in the intro). */
const SESSION_COUNT_LIMIT = 100

const notReady = () => Promise.reject(new Error('Still connecting to your account.'))

/** Signed in, account data not loaded yet. Pages wait out 'loading'. */
const LOADING: CoachData = {
  mode: 'account',
  profile: { status: 'loading', data: null },
  plan: { status: 'loading', data: null },
  sessionCount: { status: 'loading', count: 0 },
  saveScan: { ready: false, save: notReady },
  saveSession: { ready: false, save: notReady },
}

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

interface ConfirmedWrites<T> {
  createConfirmed: (data: T) => Promise<string>
  putConfirmed: (recordId: string, data: Partial<T>) => Promise<void>
}

/** Update the user's record if they have one, else create it. Waits for the server; rejects if it refuses. */
async function upsert<T>(writes: ConfirmedWrites<T>, existing: RecordData<T> | null, data: T): Promise<void> {
  if (existing) await writes.putConfirmed(existing.recordId, data)
  else await writes.createConfirmed(data)
}

interface ImportTarget {
  profiles: ConfirmedWrites<ProfileData>
  plans: ConfirmedWrites<PlanData>
  sessions: Pick<ConfirmedWrites<SessionData>, 'createConfirmed'>
  profileRecord: RecordData<ProfileData> | null
  planRecord: RecordData<PlanData> | null
}

/** Moves a guest's data into the account. Resolves true when their scan replaced the account's. */
async function importGuest(guest: GuestData, to: ImportTarget): Promise<boolean> {
  let scanImported = false
  if (guest.profile && guest.plan && shouldImport(guest, to.profileRecord)) {
    const profile = guest.profile
    let plan = guest.plan
    // Built while Gemini was unavailable: try once more for a tailored plan, from the same numbers.
    if (plan.source === 'fallback') {
      try {
        const res = await coachApi.plan({
          front: profile.drift ?? undefined,
          side: profile.side ?? undefined,
          discomfortAreas: profile.discomfortAreas,
        })
        plan = { ...res.plan, source: res.source }
      } catch {
        // Keep the guest's plan.
      }
    }
    // Plan first, like useSaveScan.
    await upsert(to.plans, to.planRecord, plan)
    await upsert(to.profiles, to.profileRecord, profile)
    scanImported = true
  }
  for (const session of guest.sessions) await to.sessions.createConfirmed(session)
  return scanImported
}

interface AccountState {
  data: CoachData
  /** Loaded, and any guest data imported: the pages can switch to it. */
  ready: boolean
  /** A query failed, so it won't become ready. */
  errored: boolean
  /** The guest snapshot (its rev) that was imported. The provider clears it once the pages show the account. */
  importedRev: number | null
}

/**
 * Reads the account's records (only mounted when signed in: signed-out visitors can't read the
 * collections) and reports them up to CoachDataProvider. It renders nothing, so the pages never
 * sit under it and never remount when the user signs in or out.
 */
function AccountData({ onChange }: { onChange: (state: AccountState | null) => void }) {
  // No client-side userId filter: read 'own' makes the server add `userId = <caller>` to the
  // query itself (for admins too, see owner-only.ts), so these only ever return the caller's rows.
  const profileQuery = useQuery<ProfileData>('profile', { limit: 1 })
  const planQuery = useQuery<PlanData>('plan', { limit: 1 })
  const sessionsQuery = useQuery<SessionData>('sessions', { limit: SESSION_COUNT_LIMIT })
  const profileStatus = useSettledStatus(profileQuery.status)
  const planStatus = useSettledStatus(planQuery.status)
  const sessionsStatus = useSettledStatus(sessionsQuery.status)
  const profileRecord = profileQuery.records[0] ?? null
  const planRecord = planQuery.records[0] ?? null
  const sessionCount = sessionsQuery.records.length

  const profiles = useMutations<ProfileData>('profile')
  const plans = useMutations<PlanData>('plan')
  const sessions = useMutations<SessionData>('sessions')

  const scanWritable = profiles.ready && plans.ready && profileStatus === 'ready' && planStatus === 'ready'
  const saveScanFn = useCallback(
    async (p: ProfileData, pl: PlanData) => {
      await upsert(plans, planRecord, pl)
      await upsert(profiles, profileRecord, p)
    },
    [plans, profiles, planRecord, profileRecord],
  )
  const saveScan = useMemo<SaveScan>(() => ({ ready: scanWritable, save: saveScanFn }), [scanWritable, saveScanFn])
  const saveSession = useMemo<SaveSession>(
    () => ({ ready: sessions.ready, save: sessions.createConfirmed }),
    [sessions.ready, sessions.createConfirmed],
  )

  // Guest data left in this browser (just signed in, or signed in after using Hunch as a guest):
  // import it once, as soon as the account is loaded and writable.
  const { success, warning } = useToast()
  const [importing, setImporting] = useState(() => hasGuestData(readGuest()))
  const [importedRev, setImportedRev] = useState<number | null>(null)
  const importStarted = useRef(false)
  const loaded = profileStatus === 'ready' && planStatus === 'ready' && sessionsStatus === 'ready'
  useEffect(() => {
    if (!importing || importStarted.current) return
    if (!loaded || !profiles.ready || !plans.ready || !sessions.ready) return
    importStarted.current = true
    const guest = readGuest()
    importGuest(guest, { profiles, plans, sessions, profileRecord, planRecord })
      .then((scanImported) => {
        setImportedRev(guest.rev)
        if (scanImported) success('Your plan is saved to your account', 'It now follows you to any device.')
      })
      .catch((err: unknown) => {
        console.warn('[coach-data] could not import the guest data; keeping it in this browser', err)
        warning("Couldn't move your plan into your account", `It's still saved in this browser. ${APP_NAME} tries again next time.`)
      })
      .finally(() => setImporting(false))
  }, [importing, loaded, profiles, plans, sessions, profileRecord, planRecord, success, warning])

  const data = useMemo<CoachData>(
    () => ({
      mode: 'account',
      profile: { status: profileStatus, data: profileRecord?.data ?? null },
      plan: { status: planStatus, data: planRecord?.data ?? null },
      sessionCount: { status: sessionsStatus, count: sessionCount },
      saveScan,
      saveSession,
    }),
    [profileStatus, profileRecord, planStatus, planRecord, sessionsStatus, sessionCount, saveScan, saveSession],
  )
  const errored = profileStatus === 'error' || planStatus === 'error' || sessionsStatus === 'error'
  const state = useMemo<AccountState>(
    () => ({ data, ready: loaded && !importing, errored, importedRev }),
    [data, loaded, importing, errored, importedRev],
  )

  // The SDK's query and mutation hooks return memoized values, so `state` only changes when the
  // data does: reporting it up doesn't loop.
  useEffect(() => onChange(state), [state, onChange])
  useEffect(() => () => onChange(null), [onChange])
  return null
}

// ---- The provider -------------------------------------------------------------

export function CoachDataProvider({ children }: { children: ReactNode }) {
  const { isSignedIn } = useAuthStatus()
  const guest = useGuestData()
  const [account, setAccount] = useState<AccountState | null>(null)
  /** Signed out at some point while this page was open (so a sign-in happened here, not at load). */
  const [wasGuest, setWasGuest] = useState(!isSignedIn)
  if (!isSignedIn && !wasGuest) setWasGuest(true)

  let value: CoachData
  if (!isSignedIn) value = guest
  else if (account?.ready) value = account.data
  // Just signed in on this page: keep showing the guest data until the account has loaded and
  // imported it, so an open page (work mode, a session) isn't unmounted by a loading state.
  else if (wasGuest) value = guest
  else if (account?.errored) value = account.data
  else value = LOADING

  // Forget the imported guest copy only once the pages show the account's data. Cleared any
  // earlier, the render in between would hand an open work mode or session an empty profile.
  const clearRev = account?.ready ? account.importedRev : null
  useEffect(() => {
    if (clearRev !== null) clearGuest(clearRev)
  }, [clearRev])

  return (
    <CoachDataContext.Provider value={value}>
      {/* Before the children, always at this position: the children never remount. */}
      {isSignedIn && <AccountData onChange={setAccount} />}
      {children}
    </CoachDataContext.Provider>
  )
}
