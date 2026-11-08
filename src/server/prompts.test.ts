import { describe, expect, it } from 'vitest'
import { buildIntroPrompt, buildPlanPrompt, buildSummaryPrompt, formatDuration } from './prompts'
import { DISABLED_STRETCH_IDS, PLAN_STRETCH_IDS, STRETCHES } from './stretch-library'
import { PLAN_REQUEST, SUMMARY_REQUEST } from './test-fixtures'

describe('buildPlanPrompt', () => {
  const { system, user } = buildPlanPrompt(PLAN_REQUEST)

  it('lists every plan stretch and leaves out disabled ones', () => {
    for (const id of PLAN_STRETCH_IDS) expect(system).toContain(`- ${id}:`)
    for (const id of DISABLED_STRETCH_IDS) expect(system).not.toContain(`- ${id}:`)
  })

  it('asks for the plan size the schema allows', () => {
    expect(system).toContain('choose 3 or 4 stretches')
  })

  it('describes the front-view numbers in words', () => {
    expect(user).toContain('Slouched 42% of the time')
    expect(user).toContain('Neck looked shorter')
    expect(user).toContain('15% on average, 30% at worst, past the slouch threshold 40% of the time')
    expect(user).toContain('2.4° on average')
    expect(user).toContain('Shoulders sank lower (slumping into the chair or hunching over the keyboard): 4% on average')
    expect(user).toContain('Shoulders crept up toward the ears (tension): 2% on average')
  })

  it('shows a better-than-baseline average as zero, not negative', () => {
    // Sitting closer than baseline makes the shoulders look WIDER: a negative "leaned back" deviation.
    const front = PLAN_REQUEST.front!
    const closer = {
      ...PLAN_REQUEST,
      front: { ...front, metrics: { ...front.metrics, shoulderWidth: { meanDeviation: -0.04, maxDeviation: 0, fractionPast: 0 } } },
    }
    expect(buildPlanPrompt(closer).user).toContain('Leaned back, away from the screen (shoulders looked narrower): 0% on average')
  })

  it('includes the side view and discomfort areas', () => {
    expect(user).toContain('Head sits 12° further forward')
    expect(user).toContain('Looks down 8° more')
    expect(user).toContain('Discomfort reported: neck, shoulders.')
  })

  it('leaves out the side view when there is none, and says when the front scan is missing', () => {
    const p = buildPlanPrompt({ discomfortAreas: ['upper_back', 'wrists'] })
    expect(p.user).not.toContain('Side view')
    expect(p.user).toContain('Front view: no posture numbers yet')
    expect(p.user).toContain('starter plan')
    expect(p.user).toContain('Discomfort reported: upper back, wrists.')
  })

  it('only lets a stretch claim the areas it helps, and flags areas no plan stretch covers', () => {
    expect(system).toContain('Only say a stretch helps an area listed under "Helps"')
    // Follows the library: a wrist warning only while no plan stretch helps the wrists.
    const wristsCovered = PLAN_STRETCH_IDS.some((id) => STRETCHES[id].areas.includes('wrists'))
    expect(system.includes('No stretch in the library helps the wrists')).toBe(!wristsCovered)
  })
})

describe('buildIntroPrompt', () => {
  it('names the stretches in order and the session number', () => {
    const { system, user } = buildIntroPrompt({
      stretches: ['chest_opener', 'neck_tilt'],
      discomfortAreas: ['neck'],
      sessionNumber: 1,
    })
    expect(system).toContain('Name the first stretch')
    expect(user).toContain('Stretches in order: Chest opener, Neck side tilt.')
    expect(user).toContain('first session')
  })
})

describe('buildSummaryPrompt', () => {
  const { user } = buildSummaryPrompt(SUMMARY_REQUEST)

  it('includes completion and form numbers', () => {
    expect(user).toContain('2 of 3 stretches completed in 4 minutes')
    expect(user).toContain('Neck side tilt: completed; in the correct position 85% of the hold; 2 form corrections.')
    expect(user).toContain('Overhead side reach: not completed; in the correct position 30% of the hold')
  })

  it('reports reps for rep stretches, without the library target (demo sessions stop sooner)', () => {
    expect(user).toContain('Shoulder shrugs: completed; 10 reps; 0 form corrections.')
    expect(user).not.toContain('of 10 reps')
  })

  it('includes work mode', () => {
    expect(user).toContain('Work mode before this break: 52 minutes, 3 posture nudges.')
  })
})

describe('formatDuration', () => {
  it('uses seconds under a minute, then minutes', () => {
    expect(formatDuration(45)).toBe('45 seconds')
    expect(formatDuration(70)).toBe('1 minute')
    expect(formatDuration(250)).toBe('4 minutes')
  })
})
