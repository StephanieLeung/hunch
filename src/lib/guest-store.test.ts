import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlanData } from '@/schemas/plan-schema'
import type { ProfileData } from '@/schemas/profile-schema'
import type { SessionData } from '@/schemas/sessions-schema'
import { GUEST_SESSIONS_MAX, GUEST_STORAGE_KEY, parseGuest, shouldImport, type GuestData } from './guest-store'

const PROFILE: ProfileData = {
  baseline: { neckRatio: 1 } as unknown as ProfileData['baseline'],
  drift: null,
  driftFrom: null,
  side: null,
  discomfortAreas: ['neck'],
}
const PLAN: PlanData = {
  stretches: [{ id: 'neck_tilt', reason: 'Loosens the neck.', holdSeconds: 20, sides: 'both' }],
  summary: 'A starter plan.',
  source: 'gemini',
}
const session = (durationSeconds: number): SessionData => ({
  stretches: [],
  durationSeconds,
  inPositionFraction: 0.5,
  nudges: 0,
})

function fakeStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

/** A browser-ish window (localStorage + storage events) for code that checks `typeof window`. */
function stubWindow(localStorage: unknown) {
  const win = Object.assign(new EventTarget(), { localStorage })
  vi.stubGlobal('window', win)
  return win
}

/** A fresh copy of the module (its cache and listeners are module state). */
async function load() {
  vi.resetModules()
  return import('./guest-store')
}

const stored = (value: unknown) => JSON.stringify(value)

afterEach(() => vi.unstubAllGlobals())

describe('guest store', () => {
  it('starts empty', async () => {
    stubWindow(fakeStorage())
    const store = await load()
    const g = store.readGuest()
    expect(g).toMatchObject({ profile: null, plan: null, scanSavedAt: null, sessions: [] })
    expect(store.hasGuestData(g)).toBe(false)
  })

  it('saves the scan to localStorage and reads it back after a reload', async () => {
    const storage = fakeStorage()
    stubWindow(storage)
    let store = await load()
    store.saveGuestScan(PROFILE, PLAN, 1_000)
    expect(store.readGuest()).toMatchObject({ profile: PROFILE, plan: PLAN, scanSavedAt: 1_000 })
    expect(storage.data.has(GUEST_STORAGE_KEY)).toBe(true)

    store = await load()
    const g = store.readGuest()
    expect(g).toMatchObject({ profile: PROFILE, plan: PLAN, scanSavedAt: 1_000 })
    expect(store.hasGuestData(g)).toBe(true)
  })

  it('keeps the newest sessions, up to the cap', async () => {
    stubWindow(fakeStorage())
    const store = await load()
    for (let i = 0; i < GUEST_SESSIONS_MAX + 5; i++) store.addGuestSession(session(i))
    const { sessions } = store.readGuest()
    expect(sessions).toHaveLength(GUEST_SESSIONS_MAX)
    expect(sessions[0].durationSeconds).toBe(5)
    expect(store.hasGuestData(store.readGuest())).toBe(true)
  })

  it('works in memory when localStorage throws', async () => {
    const boom = () => {
      throw new Error('SecurityError')
    }
    stubWindow({ getItem: boom, setItem: boom, removeItem: boom })
    const store = await load()
    expect(store.readGuest().profile).toBeNull()
    store.saveGuestScan(PROFILE, PLAN)
    expect(store.readGuest().profile).toEqual(PROFILE)
  })

  it('works in memory without a window', async () => {
    const store = await load()
    store.saveGuestScan(PROFILE, PLAN)
    expect(store.readGuest().plan).toEqual(PLAN)
  })

  it('notifies subscribers on writes, with a snapshot that is stable in between', async () => {
    stubWindow(fakeStorage())
    const store = await load()
    const listener = vi.fn()
    const unsubscribe = store.subscribeGuest(listener)
    const before = store.readGuest()
    expect(store.readGuest()).toBe(before)

    store.saveGuestScan(PROFILE, PLAN)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.readGuest()).not.toBe(before)

    unsubscribe()
    store.addGuestSession(session(1))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("picks up another tab's write from the storage event", async () => {
    const storage = fakeStorage()
    const win = stubWindow(storage)
    const store = await load()
    const listener = vi.fn()
    store.subscribeGuest(listener)
    expect(store.readGuest().profile).toBeNull()

    storage.data.set(GUEST_STORAGE_KEY, stored({ v: 1, profile: PROFILE, plan: PLAN, scanSavedAt: 5, sessions: [], rev: 1 }))
    win.dispatchEvent(Object.assign(new Event('storage'), { key: GUEST_STORAGE_KEY }))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.readGuest().profile).toEqual(PROFILE)
  })

  it('clearGuest only clears what the import read', async () => {
    const storage = fakeStorage()
    stubWindow(storage)
    const store = await load()
    store.saveGuestScan(PROFILE, PLAN)
    const { rev } = store.readGuest()
    store.addGuestSession(session(1)) // written during the import

    expect(store.clearGuest(rev)).toBe(false)
    expect(store.readGuest().sessions).toHaveLength(1)

    expect(store.clearGuest(store.readGuest().rev)).toBe(true)
    expect(store.hasGuestData(store.readGuest())).toBe(false)
    expect(storage.data.has(GUEST_STORAGE_KEY)).toBe(false)
  })
})

describe('parseGuest', () => {
  it.each([
    ['nothing', null],
    ['corrupt JSON', '{not json'],
    ['another version', stored({ v: 2, profile: PROFILE, plan: PLAN })],
    ['an array', stored([1, 2])],
  ])('reads %s as empty', (_, raw) => {
    expect(parseGuest(raw)).toMatchObject({ profile: null, plan: null, sessions: [] })
  })

  it('drops a scan whose plan has a stretch we no longer know', () => {
    const plan = { ...PLAN, stretches: [{ ...PLAN.stretches[0], id: 'wrist_roll' }] }
    expect(parseGuest(stored({ v: 1, profile: PROFILE, plan, scanSavedAt: 1 }))).toMatchObject({
      profile: null,
      plan: null,
      scanSavedAt: null,
    })
  })

  it('never keeps a profile without its plan', () => {
    expect(parseGuest(stored({ v: 1, profile: PROFILE, plan: null }))).toMatchObject({ profile: null, plan: null })
  })

  it('drops sessions that are not sessions', () => {
    const g = parseGuest(stored({ v: 1, sessions: [session(1), { hello: 'world' }, 'x'] }))
    expect(g.sessions).toEqual([session(1)])
  })
})

describe('shouldImport', () => {
  const guest = (scanSavedAt: number | null): GuestData => ({ profile: PROFILE, plan: PLAN, scanSavedAt, sessions: [], rev: 1 })
  const at = (iso: string) => ({ updatedAt: iso })

  it('imports when the account has no scan', () => {
    expect(shouldImport(guest(1), null)).toBe(true)
    expect(shouldImport(guest(null), null)).toBe(true)
  })

  it("imports a guest scan newer than the account's, and keeps a newer account scan", () => {
    const t = Date.parse('2026-11-08T12:00:00.000Z')
    expect(shouldImport(guest(t + 1), at('2026-11-08T12:00:00.000Z'))).toBe(true)
    expect(shouldImport(guest(t - 1), at('2026-11-08T12:00:00.000Z'))).toBe(false)
  })

  it("keeps the account's when it can't tell which is newer", () => {
    expect(shouldImport(guest(Date.now()), at('not a date'))).toBe(false)
    expect(shouldImport(guest(null), at('2026-11-08T12:00:00.000Z'))).toBe(false)
  })

  it('has nothing to import without a guest scan', () => {
    const empty: GuestData = { profile: null, plan: null, scanSavedAt: null, sessions: [session(1)], rev: 1 }
    expect(shouldImport(empty, null)).toBe(false)
  })
})
