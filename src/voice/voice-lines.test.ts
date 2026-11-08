import { describe, expect, it } from 'vitest'
import { PLAN_STRETCH_IDS, STRETCHES } from '@/server/stretch-library'
import { ALL_CORRECTION_IDS } from '@/vision/stretches'
import manifest from '../../public/audio/manifest.json'
import voiceLines from './voice-lines.json'

const ids = Object.keys(voiceLines)

describe('voice lines', () => {
  it('has a generated clip for every line (npm run voice:generate writes the manifest with the mp3)', () => {
    for (const id of ids) expect(Object.keys(manifest), `public/audio/${id}.mp3`).toContain(id)
  })

  it('has a line for every correction vision can emit (CLAUDE.md A↔B convention)', () => {
    for (const id of ALL_CORRECTION_IDS) expect(ids, id).toContain(id)
  })

  it('announces every plan stretch with its library name and instruction, in the coach voice', () => {
    const lines: Record<string, string> = voiceLines
    for (const id of PLAN_STRETCH_IDS) {
      expect(lines[`stretch.${id}`], `stretch.${id}`).toBe(`${STRETCHES[id].name}. ${STRETCHES[id].instruction}`)
    }
    for (const id of ['side.left', 'side.right', 'side.left_first', 'side.right_first']) expect(ids).toContain(id)
  })

  it('has the lines work mode plays', () => {
    for (const id of ['nudge.slouch', 'nudge.slouch_again', 'break.reminder']) expect(ids).toContain(id)
  })
})
