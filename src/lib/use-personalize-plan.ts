/**
 * Turns the starter plan from onboarding into a personalized one. Once work mode
 * has tracked WORK_MODE.personalizeAfterMs at the desk, it sends that session's
 * drift summary (numbers only, CLAUDE.md rule 1) to /api/coach/plan and saves
 * the new plan plus the drift to the user's profile (the account's, or this
 * browser's for a guest: lib/coach-data.tsx).
 *
 * It runs until the profile says the plan came from work (driftFrom: 'work'; a
 * fresh scan resets it), so each scan gets one personalized plan. Gemini is a
 * paid call: at most one request per page visit, never from the frame loop
 * (rule 3). Guests can call it too, within the route's per-IP limit (rule 7).
 *
 * Gemini can take a while. The request is not cancelled when the page unmounts
 * (e.g. the user starts the stretch break): the new plan still gets saved, and
 * /session's start screen waits for it (SessionHandoff.planRebuilding).
 */

import { useEffect, useRef, useState } from 'react'
import { coachApi } from '@/lib/coach-api'
import { usePlan, useSaveScan, type ProfileData } from '@/lib/coach-data'
import { scanInsight } from '@/lib/scan-insight'
import type { Plan } from '@/server/coach-schemas'
import type { DriftSummary } from '@/vision/calibration'
import { VISION } from '@/vision/config'
import { WORK_MODE } from '@/workmode/config'
import type { UseWorkMode } from '@/workmode/use-work-mode'

export type PersonalizeStatus = 'idle' | 'building' | 'done' | 'failed'

export interface PersonalizedPlan {
  status: PersonalizeStatus
  /** The new plan, once saved. */
  plan: Plan | null
  /** The starter plan it replaced, for the "how your plan changed" list. */
  before: Plan | null
  /** The drift summary the new plan was built from. */
  drift: DriftSummary | null
  /** One line about how they sat (scanInsight), shown above the new plan. */
  insight?: string
}

const IDLE: PersonalizedPlan = { status: 'idle', plan: null, before: null, drift: null }

export interface UsePersonalizePlanOptions {
  work: Pick<UseWorkMode, 'phase' | 'trackedMs' | 'drift'>
  /** The user's profile. Personalizes only while its drift is null. */
  profile: ProfileData
}

export function usePersonalizePlan({ work, profile }: UsePersonalizePlanOptions): PersonalizedPlan {
  const saver = useSaveScan()
  const current = usePlan()
  const [state, setState] = useState<PersonalizedPlan>(IDLE)
  /** One attempt per page visit, success or not: a failure retries on the next visit. */
  const triedRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const due =
    profile.driftFrom !== 'work' &&
    work.phase === 'running' &&
    work.trackedMs >= WORK_MODE.personalizeAfterMs &&
    saver.ready

  useEffect(() => {
    if (!due || triedRef.current) return
    const drift = work.drift()
    // Too few readable frames to say anything about how they sit.
    if (!drift || drift.samples < VISION.calibration.minSamples) return
    triedRef.current = true
    // Copy the starter plan now: the save below replaces the record.
    const starter = current.data ? { stretches: current.data.stretches, summary: current.data.summary } : null

    setState({ ...IDLE, status: 'building', before: starter, drift })
    void (async () => {
      try {
        const res = await coachApi.plan(
          { front: drift, side: profile.side ?? undefined, discomfortAreas: profile.discomfortAreas },
        )
        const plan: Plan = res.plan
        // Explicit fields: never send userId back (the server stamps it).
        await saver.save(
          { baseline: profile.baseline, drift, driftFrom: 'work', side: profile.side, discomfortAreas: profile.discomfortAreas },
          { ...plan, source: res.source },
        )
        if (mountedRef.current) {
          setState({ status: 'done', plan, before: starter, drift, insight: scanInsight(drift, profile.side) })
        }
      } catch (err) {
        console.warn('[work] could not personalize the plan; keeping the starter plan', err)
        if (mountedRef.current) setState({ ...IDLE, status: 'failed' })
      }
    })()
  }, [due, work, profile, saver, current.data])

  return state
}
